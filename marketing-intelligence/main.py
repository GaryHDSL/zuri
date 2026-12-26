from workers import WorkerEntrypoint, Response
import hmac
import re
from urllib.parse import urlparse

FREE_EMAILS = {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com"}

def normalize_company(value):
    value = str(value or "").casefold().strip()
    value = re.sub(r"\\b(pty|ltd|limited|inc|llc|cc|group|holdings)\\b", " ", value)
    return re.sub(r"[^a-z0-9]+", " ", value).strip()

def safe_domain(value):
    if not value:
        return None
    candidate = str(value).strip()
    if "@" in candidate and "://" not in candidate:
        candidate = candidate.split("@", 1)[1]
    if "://" not in candidate:
        candidate = "https://" + candidate
    try:
        host = (urlparse(candidate).hostname or "").lower().strip(".")
        if not host or "." not in host or len(host) > 253:
            return None
        if any(not part or len(part) > 63 for part in host.split(".")):
            return None
        return host
    except ValueError:
        return None

def classify(text, brand):
    value = text.casefold()
    groups = {
        "zuri": {
            "logistics": ["logistics", "freight", "transport", "haulage", "shipping", "container", "warehousing", "mining"],
            "mining": ["mine", "mining", "minerals", "quarry", "chrome", "coal"],
            "fleet": ["fleet", "trucking", "truck", "trailer", "superlink", "tautliner"],
        },
        "kin": {
            "property": ["property", "real estate", "estate agency", "estate agent", "realtor", "landlord", "letting"],
            "development": ["developer", "construction", "housing", "development", "building contractor"],
            "land": ["land", "farmland", "agriculture", "farm", "plot"],
        },
    }
    categories = groups.get(brand, groups["zuri"])
    hits = [(name, sum(1 for term in terms if term in value)) for name, terms in categories.items()]
    category, count = max(hits, key=lambda item: item[1])
    if count:
        return category, min(35, count * 12), [f"Matched {count} relevant {category} indicator(s)."]
    return "general", 0, ["No clear industry match; manual review is required."]

def analyse(data):
    company = str(data.get("company_name") or "").strip()
    brand = data.get("brand")
    if len(company) < 2 or len(company) > 180 or brand not in ("zuri", "kin"):
        raise ValueError("A valid company_name and brand (zuri or kin) are required.")
    website = str(data.get("website") or "")[:500]
    email = str(data.get("email") or "")[:254]
    phone = str(data.get("phone") or "")[:40]
    industry = str(data.get("industry") or "")[:100]
    city = str(data.get("city") or "")[:100]
    source_url = str(data.get("source_url") or "")[:1000]
    evidence = data.get("evidence") or []
    if not isinstance(evidence, list):
        evidence = []
    evidence = [str(item)[:300] for item in evidence[:20]]
    domain = safe_domain(website)
    email_domain = safe_domain(email)
    suggested, points, reasons = classify(" ".join([company, industry, website, *evidence]), brand)
    score = 20 + points
    if domain:
        score += 15
        reasons.append("A business website was supplied.")
    if email_domain and email_domain not in FREE_EMAILS:
        score += 15
        reasons.append("A non-free email domain was supplied.")
    if phone:
        score += 5
        reasons.append("A public business phone number was supplied.")
    if source_url and safe_domain(source_url):
        score += 10
        reasons.append("A source URL was supplied for verification.")
    if city:
        score += 5
        reasons.append("A business location was supplied.")
    score = max(0, min(100, score))
    confidence = min(0.95, 0.35 + (len(reasons) - 1) * 0.1)
    return {
        "normalized_company": normalize_company(company),
        "domain": domain,
        "email_domain": email_domain,
        "suggested_industry": suggested,
        "score": score,
        "confidence": round(confidence, 2),
        "reasons": reasons,
        "review_required": True,
    }

class Default(WorkerEntrypoint):
    async def fetch(self, request):
        path = request.url.split("?", 1)[0].rstrip("/")
        if request.method == "GET" and path.endswith("/health"):
            return Response.json({"ok": True, "service": "marketing-intelligence", "runtime": "cloudflare-python-workers", "version": "2.0.0"})
        if request.method != "POST" or path.rsplit("/", 1)[-1] not in ("analyze", "dedupe-key"):
            return Response.json({"ok": False, "error": "Not found"}, status=404)
        expected = getattr(self.env, "MARKETING_INTELLIGENCE_TOKEN", "")
        supplied = request.headers.get("x-internal-token", "")
        if not expected or not supplied or not hmac.compare_digest(str(expected), str(supplied)):
            return Response.json({"ok": False, "error": "Unauthorized"}, status=401)
        try:
            data = await request.json()
            if not isinstance(data, dict):
                raise ValueError("A JSON object is required.")
            if path.endswith("/dedupe-key"):
                company = str(data.get("company_name") or "").strip()
                if len(company) < 2 or len(company) > 180:
                    raise ValueError("A valid company_name is required.")
                return Response.json({
                    "normalized_company": normalize_company(company),
                    "domain": safe_domain(data.get("website")) or safe_domain(data.get("email")),
                })
            return Response.json(analyse(data))
        except ValueError as error:
            return Response.json({"ok": False, "error": str(error)}, status=400)
        except Exception:
            return Response.json({"ok": False, "error": "Invalid request."}, status=400)
