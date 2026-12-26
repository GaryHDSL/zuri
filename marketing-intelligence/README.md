# Zuri & KIN Marketing Intelligence — Cloudflare Python Worker

This service runs directly on Cloudflare Workers using the Python Workers runtime. It does not use Railway or any external application host.

## Runtime
- Python Worker (Cloudflare Workers / Pyodide)
- Internal endpoints: `GET /health`, `POST /v1/analyze`, and `POST /v1/dedupe-key`
- Authentication: `X-Internal-Token` secret, configured on the Worker and as a protected secret in each Pages project.
- The Zuri and KIN Pages Functions continue to own their respective D1 marketing databases. This Worker returns analysis only; the site APIs store the results in their isolated D1 tables.

## Deploy
This folder is a standalone Wrangler Python Worker project. With Python, uv, and Node installed:
```powershell
cd marketing-intelligence
uvx --from workers-py pywrangler dev
uvx --from workers-py pywrangler deploy
```

Configure the Worker secret named `MARKETING_INTELLIGENCE_TOKEN` in Cloudflare. Set the same secret and the Worker URL as `MARKETING_INTELLIGENCE_TOKEN` and `MARKETING_INTELLIGENCE_URL` in both Zuri and KIN Pages preview and production environments.

Scoring is transparent heuristic prioritisation, not proof of business legitimacy, consent, buying intent, or ad performance. Verify sources and legal basis before contact. All outreach and ad publication remain subject to human approval. Apply POPIA purpose limitation, data minimisation, retention and opt-out controls.
