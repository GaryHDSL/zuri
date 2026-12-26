from __future__ import annotations

import os
import re
import secrets
from typing import Literal
from urllib.parse import urlparse

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, EmailStr

app = FastAPI(title="Zuri & KIN Marketing Intelligence", version="1.0.0")

class LeadInput(BaseModel):
    company_name: str = Field(min_length=2, max_length=180)
    website: str | None = Field(default=None, max_length=500)
    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=40)
    industry: str | None = Field(default=None, max_length=100)
    city: str | None = Field(default=None, max_length=100)
    source_url: str | None = Field(default=None, max_length=1000)
    brand: Literal["zuri", "kin"]
    evidence: list[str] = Field(default_factory=list, max_length=20)

class AnalyzeResponse(BaseModel):
    normalized_company: str
    domain: str | None
    email_domain: str | None
    suggested_industry: str
    score: int
    confidence: float
    reasons: list[str]
    review_required: bool = True

def normalize_company(value: str) -> str:
    value = value.casefold().strip()
    value = re.sub(r"\b(pty|ltd|limited|inc|llc|cc|group|holdings)\b", " ", value)
    return re.sub(r"[^a-z0-9]+", " ", value).strip()

def safe_domain(value: str | None) -> str | None:
    if not value:
        return None
    candidate = value.strip()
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

def classify(text: str, brand: str) -> tuple[str, int, list[str]]:
    value = text.casefold()
    zuri_terms = {
        "logistics": ["logistics", "freight", "transport", "haulage", "shipping", "container", "warehousing", "mining"],
        "mining": ["mine", "mining", "minerals", "quarry", "chrome", "coal"],
        "fleet": ["fleet", "trucking", "truck", "trailer", "superlink", "tautliner"],
    }
    kin_terms = {
        "property": ["property", "real estate", "estate agency", "estate agent", "realtor", "landlord", "letting"],
        "development": ["developer", "construction", "housing", "development", "building contractor"],
        "land": ["land", "farmland", "agriculture", "farm", "plot"],
    }
    categories = zuri_terms if brand == "zuri" else kin_terms
    hits = [(category, sum(1 for term in terms if term in value)) for category, terms in categories.items()]
    category, count = max(hits, key=lambda item: item[1])
    if count:
        return category, min(35, count * 12), [f"Matched {count} relevant {category} indicator(s)."]
    return ("general", 0, ["No clear industry match; manual review is required."])

def analyse(data: LeadInput) -> AnalyzeResponse:
    website_domain = safe_domain(data.website)
    email_domain = safe_domain(data.email)
    suggested, industry_points, reasons = classify(
        " ".join([data.company_name, data.industry or "", data.website or "", *data.evidence]),
        data.brand,
    )
    score = 20 + industry_points
    if website_domain:
        score += 15
        reasons.append("A business website was supplied.")
    if email_domain and email_domain not in {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com"}:
        score += 15
        reasons.append("A non-free email domain was supplied.")
    if data.phone:
        score += 5
        reasons.append("A public business phone number was supplied.")
    if data.source_url and safe_domain(data.source_url):
        score += 10
        reasons.append("A source URL was supplied for verification.")
    if data.city:
        score += 5
        reasons.append("A business location was supplied.")
    score = max(0, min(100, score))
    confidence = min(0.95, 0.35 + (len(reasons) - 1) * 0.1)
    return AnalyzeResponse(
        normalized_company=normalize_company(data.company_name),
        domain=website_domain,
        email_domain=email_domain,
        suggested_industry=suggested,
        score=score,
        confidence=round(confidence, 2),
        reasons=reasons,
    )

def authorize(token: str | None) -> None:
    expected = os.getenv("MARKETING_INTELLIGENCE_TOKEN", "")
    if not expected or not token or not secrets.compare_digest(token, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")

@app.get("/health")
def health():
    return {"ok": True, "service": "marketing-intelligence", "version": "1.0.0"}

@app.post("/v1/analyze", response_model=AnalyzeResponse)
def analyze_lead(payload: LeadInput, x_internal_token: str | None = Header(default=None)):
    authorize(x_internal_token)
    return analyse(payload)

@app.post("/v1/dedupe-key")
def dedupe_key(payload: LeadInput, x_internal_token: str | None = Header(default=None)):
    authorize(x_internal_token)
    return {"normalized_company": normalize_company(payload.company_name), "domain": safe_domain(payload.website) or safe_domain(payload.email)}
