# OCTA AI Core API Reference (v0.0.3)

Base URL: `http://127.0.0.1:<port>` (default `47831`, dynamically reassigned if busy).

## Authentication

All `/api/v1/*` endpoints require the per-launch token header:

```http
X-OCTA-Token: <64-char-hex-launch-secret>
```

- Missing or invalid token -> `401 Unauthorized`
- Unconfigured server token -> `503 Service Unavailable`

## Endpoints

### `GET /health`
Minimal unauthenticated liveness check returning no sensitive user or system state.

### `GET /api/v1/health?check_ollama=false`
Authenticated health endpoint consumed by the Electron main process.

### `POST /api/v1/search`
Executes OCTA's 8-step evidence-grounded AI search pipeline (`QueryProcessor -> SearchProvider -> RetrievalEngine -> WebpageExtractor -> AIOrchestrator -> CitationEngine`).

Request Body:
```json
{
  "query": "Ollama local inference privacy",
  "search_provider": "duckduckgo",
  "ai_mode": "local",
  "ollama_endpoint": "http://127.0.0.1:11434",
  "model": "llama3.2:3b",
  "max_sources": 5,
  "cloud_authorized": false,
  "use_demo_fallback": true
}
```

Response `200 OK`:
Returns `query`, `normalized_query`, `intent`, `results` (`SearchResultItem[]`), `extracted_sources` (`ExtractedSource[]`), `claims` (`AnswerClaim[]` with `claim_type` in `source-grounded | synthesis | uncertainty`, validated `citation_indices`, `verified`, and `supporting_quote`), `summary_markdown`, `uncertainty_note`, `disclosure` (`SearchDisclosure`), and `latency_ms`.

### `POST /api/v1/assistant`
Runs AI Assistant analysis (`summarize`, `qa`, `key_points`, `explain`) strictly over `selected_pages` supplied by the user. Enforces explicit `cloud_authorized` checks for cloud routing and never silently falls back from local Ollama to cloud.

### `GET /api/v1/ollama/models?endpoint=http://127.0.0.1:11434`
Probes loopback Ollama `/api/tags` and returns `{ reachable, endpoint, models }` without loading model weights.

### `POST /api/v1/research/analyze`
Executes multi-source research summarization, comparison (`comparison_matrix`), or contextual Q&A across `sources` where `excluded == false`, returning organized `citations` and validated `claims`.
