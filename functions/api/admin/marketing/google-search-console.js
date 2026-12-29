import { isAdmin } from "../../_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 500) => String(value ?? "").trim().slice(0, max);

async function guard(request, env) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  return null;
}

function config(env) {
  return {
    clientId: Boolean(env.GOOGLE_SEARCH_CONSOLE_CLIENT_ID || env.GOOGLE_CLIENT_ID),
    clientSecret: Boolean(env.GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET),
    refreshToken: Boolean(env.GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN),
    siteUrl: clean(env.GOOGLE_SEARCH_CONSOLE_SITE_URL || "https://zurilogisticsgroup.co.za/", 1000),
    sitemapUrl: clean(env.GOOGLE_SEARCH_CONSOLE_SITEMAP_URL || "https://zurilogisticsgroup.co.za/sitemap.xml", 1000)
  };
}

async function accessToken(env) {
  const c = config(env);
  if (!c.clientId || !c.clientSecret || !c.refreshToken) {
    throw new Error("Google Search Console is not connected. Add the dedicated Search Console OAuth secrets in Cloudflare Pages.");
  }
  const body = new URLSearchParams({
    client_id: env.GOOGLE_SEARCH_CONSOLE_CLIENT_ID || env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET,
    refresh_token: env.GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN,
    grant_type: "refresh_token"
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Google OAuth token refresh failed. Check the Search Console OAuth credentials and granted scope.");
  }
  return data.access_token;
}

async function googleRequest(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { authorization: `Bearer ${token}`, ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = data.error?.message || data.error_description || `Google API returned HTTP ${response.status}`;
    throw new Error(reason);
  }
  return data;
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  const c = config(env);
  return json({
    ok: true,
    service: "Google Search Console",
    connected: Boolean(c.clientId && c.clientSecret && c.refreshToken),
    siteUrl: c.siteUrl,
    sitemapUrl: c.sitemapUrl,
    capabilities: ["search performance reports", "sitemap submission"],
    setup: {
      clientId: c.clientId,
      clientSecret: c.clientSecret,
      refreshToken: c.refreshToken,
      requiredScope: "https://www.googleapis.com/auth/webmasters",
      sitemapScope: "https://www.googleapis.com/auth/webmasters"
    },
    note: "Organic search only. No Google Ads API, paid campaigns, bids, budgets or ad spend are used."
  });
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const action = clean(body.action, 40);
  try {
    const token = await accessToken(env);
    const c = config(env);

    if (action === "performance") {
      const endDate = clean(body.endDate, 10) || new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
      const startDate = clean(body.startDate, 10) || new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10);
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(startDate) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(endDate) || startDate > endDate) {
        return json({ ok: false, error: "Choose a valid date range." }, 400);
      }
      const site = encodeURIComponent(c.siteUrl);
      const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`;
      const requestOptions = (payload) => ({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      const [totals, data] = await Promise.all([
        googleRequest(endpoint, token, requestOptions({ startDate, endDate, dataState: "final" })),
        googleRequest(endpoint, token, requestOptions({
          startDate, endDate,
          dimensions: ["query", "page"],
          rowLimit: 250,
          dataState: "final"
        }))
      ]);
      return json({
        ok: true, siteUrl: c.siteUrl, startDate, endDate,
        totals: totals.rows?.[0] || { clicks: 0, impressions: 0, ctr: 0, position: 0 },
        rows: data.rows || [],
        responseAggregationType: data.responseAggregationType || null
      });
    }

    if (action === "submit-sitemap") {
      const sitemapUrl = clean(body.sitemapUrl || c.sitemapUrl, 1000);
      let parsedSitemap;
      try { parsedSitemap = new URL(sitemapUrl); } catch { return json({ ok: false, error: "Enter a valid sitemap URL." }, 400); }
      if (parsedSitemap.protocol !== "https:" || parsedSitemap.origin !== new URL(c.siteUrl).origin) {
        return json({ ok: false, error: "Sitemap must be an HTTPS URL on the configured Zuri website." }, 400);
      }
      const site = encodeURIComponent(c.siteUrl);
      const feed = encodeURIComponent(sitemapUrl);
      await googleRequest(`https://www.googleapis.com/webmasters/v3/sites/${site}/sitemaps/${feed}`, token, { method: "PUT" });
      return json({ ok: true, message: "Sitemap submitted to Google Search Console. Google controls when it crawls and indexes the URLs.", sitemapUrl });
    }

    return json({ ok: false, error: "Unsupported Google Search Console action." }, 400);
  } catch (error) {
    return json({ ok: false, error: clean(error.message, 700) || "Google Search Console request failed." }, 502);
  }
}
