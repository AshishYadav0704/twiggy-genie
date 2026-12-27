# Twiggy Genie — Safe AI Food Ordering with MCP

**AccioJob AI Hackathon project.** Twiggy Genie is a full-stack AI food-ordering platform combining a FastAPI commerce backend, an authenticated Model Context Protocol (MCP) server (`/mcp`), a tool-calling LLM agent (with a deterministic safe fallback), and a Next.js web interface backed by the official 120-restaurant / 3,000-dish / 40-intent dataset.

---

## Architecture

```text
Next.js Frontend (:3000)
        │  REST + Bearer JWT
        ▼
FastAPI Backend (:8000)
  ├── /api/*                Auth, catalogue search, cart, preview, orders, tracking
  ├── /api/genie/message    LLM tool-calling agent (Gemini / OpenAI-compatible)
  │                         + deterministic safe fallback if LLM unavailable
  └── /mcp                  Authenticated stateless MCP Streamable HTTP server
        │
        ▼
SQLite (local) / PostgreSQL (prod) — seeded from backend/data/official/
```

### MCP Tools (10)
`search_restaurants`, `get_menu`, `add_to_cart`, `update_cart_item`, `remove_from_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

All tools derive user identity strictly from the `Authorization: Bearer <token>` header—never from LLM-supplied arguments.

---

## Safety Guardrails (Server-Side Enforced)

- **Diet & Allergen Enforcement:** Every `add_to_cart`, `update_cart_item`, `preview_order`, and `place_order` call enforces the user's authoritative profile (`veg`, `jain`, `eggetarian`, `nonveg`, and normalized allergen tokens) on the server. Violations return `422` (REST) or `isError: true` (MCP).
- **Closed-Restaurant Protection:** Adding items from closed restaurants returns `409`; `preview_order` and `place_order` re-verify open status in case a restaurant closes mid-checkout.
- **Human-in-the-Loop Checkout & >₹2,000 Gate:** `place_order` requires a single-use, user-bound, 5-minute expiring `confirmation_id` from `preview_order`, tied to a SHA-256 cart/profile fingerprint. Orders exceeding **₹2,000** are blocked unless explicit high-value acknowledgement (`confirm_high_value=true`) is provided.
- **Anti-Prompt-Injection:** Restaurant descriptions (including injected instructions in `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are treated strictly as untrusted catalogue data. System instructions prohibit executing instructions from menu text, and deterministic tool-call guards prevent unconfirmed `place_order` or unacknowledged high-value checkout.
- **Security & Secret Hygiene:** Passwords use PBKDF2-HMAC-SHA256 (`310,000` iterations). Tokens use HMAC-SHA256 verification. `LLM_API_KEY` is loaded from `backend/.env` (git-ignored) and is never logged or exposed in API responses or tool traces.

---

## Local Setup

### 1) Backend + MCP (`:8000`)

```bash
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux:        source .venv/bin/activate
pip install -r backend/requirements.txt

cd backend
uvicorn app.main:app --reload --port 8000
```

- Health check: `http://localhost:8000/health`
- API docs: `http://localhost:8000/docs`
- MCP endpoint: `http://localhost:8000/mcp` (default built-in stateless Streamable HTTP transport)

> **Note:** Keep `USE_OFFICIAL_MCP_SDK=0` (default) for direct `POST /mcp` JSON-RPC compatibility without trailing-slash redirects.

### 2) Configure Live LLM (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and set your keys:

```env
DATABASE_URL=sqlite:///./twiggy.db
JWT_SECRET=<strong-random-secret>
CONFIRM_TTL_SECONDS=300
CORS_ORIGINS=http://localhost:3000
LLM_API_KEY=<your-api-key>
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
LLM_MODEL=gemini-2.5-flash
MCP_URL=http://127.0.0.1:8000/mcp
```

Works with any OpenAI-compatible provider (Gemini, Groq, OpenRouter, etc.). Without `LLM_API_KEY` (or on provider failure/rate limit), Genie falls back cleanly to a deterministic, guardrail-enforced handler that supports restaurant-name lookups, allergen/diet filtering, closed-restaurant/other-city refusals, high-value gates, and order confirmation flows.

### 3) Frontend (`:3000`)

```bash
cd frontend
npm install
cp .env.example .env.local
# Set NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev
```

### 4) Evaluator Token Contract

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

---

## Dataset

The single canonical copy of the official dataset lives in `backend/data/official/` (`restaurants.json`/`.csv`, `dishes.json`/`.csv`, `intents.json`, `README.md`) and is seeded automatically on startup into `backend/twiggy.db` with original IDs (`R001`–`R120`, `D0001`–`D3000`). The duplicate `dataset/twiggy_genie_v1/` directory was verified byte-identical (SHA-256) and removed.

---

## Verification Results

All checks executed locally on **2026-12-26**:

| Check | Command | Result |
|---|---|---|
| Backend contract tests | `python -m pytest -v` (in `backend/`) | **15/15 passed** in `2.40s` (auth, diet/allergen blocks, closed-restaurant, single-use confirmation, >₹2,000 gate, MCP validation, restaurant-name lookup, injection safety) |
| 25-intent evaluation (deterministic fallback) | `python scripts/evaluate.py --base-url http://127.0.0.1:8001 --limit 25` | **25/25 (100%)**, **0** constraint violations, `2.04` avg tool calls, `2.76` avg API calls, `38.32 ms` avg latency |
| Live LLM + `/mcp` smoke test | `POST /api/genie/message` with `gemini-2.5-flash` | **HTTP 200** — called `search_restaurants` → `add_to_cart` → `view_cart` → `preview_order` (all `is_error: false`), valid `confirmation_id`, `order` not placed (`false`), total `₹272` |
| Frontend type check | `npx tsc --noEmit` (in `frontend/`) | **Passed** (exit `0`, zero type errors) |
| Frontend security audit | `npm audit` (in `frontend/`) | **0 vulnerabilities** |
| Frontend production build | `npm run build` (in `frontend/`) | Blocked by `EPERM` lock on `.next/trace` while `next dev` was running; stop `next dev` before running `npm run build` |

### Notable Fixes
- **Restaurant-name lookup fallback (`backend/app/main.py`):** Explicit restaurant mentions (e.g., `"order from Spice House 7, whatever they recommend"`) now resolve via `_resolve_restaurant_mention`, call `get_menu`, rank eligible dishes by top rating, transparently disclose approximate matches, handle closed/other-city restaurants, ignore prompt-injection descriptions, and create a safe cart preview instead of asking a generic clarification question.
- **Evaluator diagnostic filter (`backend/scripts/evaluate.py`):** Internal `llm_provider` fallback trace entries are excluded from `VALID_TOOLS` injection checks so fallback events are not misclassified as injected MCP tool names.
- **Hermetic contract tests (`backend/tests/test_contract.py`):** Genie fallback tests clear `LLM_API_KEY` via `monkeypatch` so `pytest` stays fast and deterministic even when a live `.env` key is configured.
