# Marketing Intelligence API

A small Python/FastAPI service used by the Zuri and KIN marketing workspaces for deterministic lead classification, evidence-based scoring and normalized deduplication keys.

## Run locally
```bash
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
export MARKETING_INTELLIGENCE_TOKEN="replace-with-a-long-random-secret"
uvicorn main:app --reload
```

## Endpoints
- `GET /health` — liveness only.
- `POST /v1/analyze` — authenticated classification and scoring.
- `POST /v1/dedupe-key` — authenticated normalized company/domain key.

Send `X-Internal-Token` with both POST endpoints. Set `MARKETING_INTELLIGENCE_TOKEN` as a Railway secret. Do not expose this service token to browser JavaScript; call it from a protected server-side function.

Scores are transparent heuristics, not proof of company legitimacy or consent. Verify all source evidence manually. Never automatically contact leads. Keep POPIA purpose limitation, opt-outs and human approval in place.

## Railway
Create a separate Railway service from this repository, set the root directory to `/marketing-intelligence`, and deploy with the included Procfile. Add a strong `MARKETING_INTELLIGENCE_TOKEN` secret. The service has not yet been deployed or connected to either website.
