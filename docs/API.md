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

### `POST /api/v1/live/chat` & `GET /api/v1/ollama/status`
Executes multi-turn continuous OCTA Live conversation (`qwen2.5:1.5b` default) over strictly selected webpage context framed as untrusted data, or probes loopback Ollama availability.

### `POST /api/v1/page-context/extract`
Extracts readable page text, heading outlines, and sanitized links using `trafilatura` when available with safe HTML fallback.

### `POST /api/v1/autopilot/plan`
Parses natural-language automation instructions into strictly validated tool steps (`open_tab`, `switch_tab`, `close_tab`, `navigate`, `back`, `forward`, `reload`, `scroll`, `click`, `fill`, `find_in_page`, `extract_context`, `screenshot`), rejecting shell/JS/unsafe URLs and flagging sensitive targets with `requires_confirmation: true`.

### `POST /api/v1/intelligence/route`
Unified multi-tab OCTA Intelligence command router (`summarize_tabs`, `compare_tabs`, `diff_products`, `research_topic`, `save_research`) operating strictly on explicitly authorized tabs or active research sources.

### `GET /api/v1/voice/status`, `POST /api/v1/voice/transcribe`, & `POST /api/v1/voice/synthesize`
Honest local probe for `whisper.cpp` STT, `Piper TTS`, and VAD (`silero-vad` or PCM RMS energy fallback), plus offline 16 kHz mono WAV transcription and WAV speech synthesis.
