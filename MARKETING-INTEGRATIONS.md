# Marketing platform connections

This project keeps marketing records in its existing Cloudflare D1 database. Do not add Railway or replace the existing database bindings.

## Platforms shown in the admin control centre

- Google Search Console: search performance, queries, pages, sitemaps and indexing.
- Bing Webmaster Tools: search performance, crawl/indexing information and sitemaps.
- Google Ads: campaign reporting, budgets and conversions.
- Microsoft Advertising: campaign reporting, budgets and conversions.

## Cloudflare Pages secrets and variables

Set secrets separately in **Preview** and **Production** for each Pages project. Never commit credentials or paste them into source code.

| Variable | Type | Purpose |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Variable | Google OAuth web client ID |
| `GOOGLE_CLIENT_SECRET` | Secret | Google OAuth client secret |
| `GOOGLE_REFRESH_TOKEN` | Secret | Offline OAuth grant with both Search Console and Google Ads scopes |
| `GOOGLE_ADS_API_ENABLED` | Variable | Set to `true` after enabling Google Ads API and obtaining API access for the same Google Cloud project |
| `BING_WEBMASTER_API_KEY` | Secret | Bing Webmaster Tools API key |
| `MICROSOFT_ADS_CLIENT_ID` | Variable | Microsoft Entra application client ID |
| `MICROSOFT_ADS_CLIENT_SECRET` | Secret | Microsoft Entra application client secret |
| `MICROSOFT_ADS_REFRESH_TOKEN` | Secret | Microsoft Advertising OAuth refresh token |
| `MICROSOFT_ADS_DEVELOPER_TOKEN` | Secret | Microsoft Advertising developer token |

## OAuth permissions

The Google OAuth grant must include both:
- `https://www.googleapis.com/auth/webmasters.readonly`
- `https://www.googleapis.com/auth/adwords`

Use offline access so the service can refresh access tokens. The Google account must have appropriate access to each Search Console property and Ads customer account. Enable the Search Console API and Google Ads API in the same Google Cloud project.

For Microsoft Advertising, register a web application in Microsoft Entra, configure the exact callback URL used by the eventual OAuth handler, and request user consent for the Microsoft Advertising API. A valid Microsoft Advertising developer token is also required.

For Bing Webmaster Tools, generate the API key from the Bing Webmaster Tools account and verify each site in that account before requesting site data.

## Current implementation boundary

The admin page currently reports whether the required configuration values exist. This is a **configuration-readiness check only**. It does not yet perform OAuth callbacks, token refresh, live account verification, reporting sync, campaign edits or budget changes. Those require the authenticated integration handlers and a successful end-to-end test.

Do not treat a green/configured status as proof of a working connection. Keep all campaign creation, publication, spend changes and audience uploads behind explicit administrator approval. Store tokens only as Cloudflare secrets or encrypted server-side records; never expose them to browser JavaScript.

## Security and compliance

Use least-privilege scopes, rotate any credential that may have been exposed, retain audit logs for account actions, and apply POPIA data minimisation, purpose limitation, retention and opt-out controls. Never upload contact lists or create audiences without a separately reviewed lawful basis and explicit approval.
