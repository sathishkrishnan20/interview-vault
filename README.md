# PrepVault Backend

Node.js + Express backend for:
- 🐦 Twitter/X post parsing (fetch tweet + top-liked replies)
- 🤖 LLM categorization (topic, difficulty, tags) via OpenRouter or Ollama
- 📊 Google Sheets CRUD (via Service Account)

---

## Architecture

```
POST /api/twitter/preview   ← fetch tweet → LLM → return preview (no save)
POST /api/twitter/import    ← fetch tweet → LLM → save to Sheets
POST /api/questions/categorize  ← LLM categorize raw Q&A
GET/POST/PUT/DELETE /api/questions  ← Sheets CRUD
GET /api/health             ← status + LLM health check
```

---

## Setup

### 1. Install

```bash
npm install
cp .env.example .env
```

### 2. Twitter/X API

1. Go to [developer.twitter.com](https://developer.twitter.com/en/portal/dashboard)
2. Create a project + app
3. Get the **Bearer Token** (read-only is enough)
4. Add to `.env`: `TWITTER_BEARER_TOKEN=...`

> **Note**: The free tier of Twitter API v2 allows fetching tweets by ID but has limits on search (for replies). Upgrade to Basic ($100/mo) for full reply search. The app gracefully returns empty replies if search is unavailable.

### 3. Google Sheets — Service Account

The backend uses a **Service Account** (not user OAuth) so it can run without user interaction:

1. In Google Cloud Console → **IAM & Admin → Service Accounts**
2. Create a service account → **Create Key → JSON**
3. Download the JSON file
4. Either:
   - Set `GOOGLE_SERVICE_ACCOUNT_PATH=./service-account.json`
   - Or stringify the JSON and set `GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}`
5. **Share your spreadsheet** with the service account email (e.g. `prepvault@project.iam.gserviceaccount.com`) with Editor access

### 4. LLM Provider

**Option A — OpenRouter** (recommended, cloud):
```env
LLM_PROVIDER=openrouter
OPENROUTER_API_KEY=sk-or-...
OPENROUTER_MODEL=anthropic/claude-3-haiku   # cheap & fast
```
See all models at https://openrouter.ai/models

**Option B — Ollama** (local, free):
```bash
# Install Ollama: https://ollama.ai
ollama pull llama3.1
ollama serve
```
```env
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.1
```

You can switch providers per-request by passing `llmProvider` in the request body.

### 5. Run

```bash
npm run dev      # development with hot reload
npm run build    # compile TypeScript
npm start        # run compiled JS
```

---

## API Reference

### `POST /api/twitter/preview`
Fetch and categorize a tweet without saving.

```json
{
  "url": "https://x.com/user/status/123456789",
  "llmProvider": "openrouter",
  "topRepliesCount": 5
}
```

### `POST /api/twitter/import`
Fetch, categorize, and save to Google Sheets.

```json
{
  "url": "https://x.com/user/status/123456789",
  "llmProvider": "ollama",
  "saveToSheet": true
}
```

### `POST /api/questions/categorize`
Categorize a manually-entered Q&A pair.

```json
{
  "question": "What is the event loop?",
  "answer": "The event loop is...",
  "llmProvider": "openrouter"
}
```

### `GET /api/health`
Returns server status + LLM connectivity check.

---

## Frontend Integration

Add to your Next.js `.env.local`:
```env
NEXT_PUBLIC_BACKEND_URL=http://localhost:4000
```

The `TwitterImportModal` component in the frontend connects to this backend automatically.
