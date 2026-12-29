# Zuri free Google organic marketing

This integration is organic-search only. It does not enable Google Ads, paid placement, ad budgets, audience uploads or automated direct marketing.

## Admin screens

- `/admin-marketing.html` — existing Zuri Marketing Control Centre.
- `/admin-google-organic.html` — Google Search Console performance and sitemap workspace.
- `/api/admin/marketing/google-search-console` — administrator-only Google API proxy.
- `/api/admin/marketing/integrations` — organic integration readiness.

All endpoints require the existing Zuri administrator session and same-origin requests. Google tokens are only read server-side from Cloudflare Pages secrets.

## Google Search Console setup

1. Verify `https://zurilogisticsgroup.co.za/` in Google Search Console.
2. In Google Cloud Console, create/select a project and enable the Search Console API.
3. Create OAuth 2.0 credentials. Authorise the Google account that has access to the Zuri property.
4. Generate an offline refresh token with `https://www.googleapis.com/auth/webmasters`. This scope supports both read-only search performance reports and sitemap submission. Do not use the Google Ads `adwords` scope.
5. Add these secrets to the Zuri Cloudflare Pages project in Production (and Preview when required):
   - `GOOGLE_SEARCH_CONSOLE_CLIENT_ID`
   - `GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET`
   - `GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN`
6. Add these non-secret variables:
   - `GOOGLE_SEARCH_CONSOLE_SITE_URL` — exact Search Console property URL, e.g. `https://zurilogisticsgroup.co.za/`
   - `GOOGLE_SEARCH_CONSOLE_SITEMAP_URL` — e.g. `https://zurilogisticsgroup.co.za/sitemap.xml`
7. Redeploy Cloudflare Pages, sign in as Zuri administrator, open Google Organic Growth Centre and request a live report.

The Search Console API may return finalised data with a delay. Submitting a sitemap does not guarantee that Google will crawl or index every URL. This application deliberately does not use the Indexing API for ordinary company or marketplace pages.

## Google Business Profile publishing

Automated Business Profile posts are not enabled by this change. Google requires the developer project to request and receive Business Profile API access, an authorised and verified Zuri Business Profile, and OAuth consent with the `business.manage` scope. API access is not public or automatic. Only after Google's approval and a separate tested implementation should publication be enabled. Keep posting behind explicit administrator approval.

Official setup: https://developers.google.com/my-business/content/prereqs
Official posts API: https://developers.google.com/my-business/content/posts-data

## Security

- Never commit OAuth client secrets or refresh tokens.
- Keep secrets in Cloudflare Pages settings, not browser JavaScript.
- Use only an account authorised to manage the Zuri Search Console property and Business Profile.
- Rotate any credential that may have been exposed.
- Keep personal data minimised and respect POPIA and Google's API policies.
