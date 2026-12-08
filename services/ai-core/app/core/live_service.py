from __future__ import annotations

import re
import time

from app.core.query_processor import STOPWORDS
from app.core.research_service import sanitize_untrusted_source_text
from app.extraction.webpage_extractor import split_sentences
from app.providers.ai_providers import OllamaAIProvider
from app.providers.ollama_probe import probe_ollama
from app.schemas.live import LiveChatRequest, LiveChatResponse


class LiveChatService:
    """
    Handles continuous multi-turn OCTA Live conversations using local Ollama
    with safe prompt-injection framing and graceful fallback when Ollama is offline.
    """

    async def chat(self, req: LiveChatRequest) -> LiveChatResponse:
        started = time.perf_counter()
        pages_processed = [p.url for p in req.selected_pages]
        sanitized_pages = [
            p.model_copy(update={"text": sanitize_untrusted_source_text(p.text)[0]})
            for p in req.selected_pages
        ]
        safe_req = req.model_copy(update={"selected_pages": sanitized_pages})

        ollama = OllamaAIProvider(endpoint=req.ollama_endpoint, model=req.model)
        reachable, models = await probe_ollama(req.ollama_endpoint)
        model_available = any(
            m == req.model or m.split(":")[0] == req.model.split(":")[0] for m in models
        )

        if reachable and models:
            history_dicts = [{"role": m.role, "content": m.content} for m in req.history]
            chat_result = await ollama.chat_conversation(
                message=req.message,
                history=history_dicts,
                pages=sanitized_pages,
                max_context_chars=req.max_context_chars,
            )
            if chat_result is not None:
                reply, actual_model, _, _ = chat_result
                return LiveChatResponse(
                    conversation_id=req.conversation_id,
                    reply=reply,
                    model_used=actual_model,
                    ollama_reachable=True,
                    model_available=model_available,
                    inference_location="local",
                    pages_processed=pages_processed,
                    fallback_used=False,
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

        # Graceful local fallback when Ollama or configured model is unavailable
        reason = (
            f"Ollama is running at {req.ollama_endpoint}, but model '{req.model}' is not pulled yet (run `ollama pull {req.model}`)."
            if reachable
            else f"Local Ollama service at {req.ollama_endpoint} is not reachable."
        )

        if safe_req.selected_pages:
            reply = self._build_extractive_chat_reply(safe_req, reason)
            location = "extractive-local"
        else:
            prior_user_msgs = [m.content for m in req.history if m.role == "user"]
            context_note = (
                f' (Continuing thread after: "{prior_user_msgs[-1][:80]}")'
                if prior_user_msgs
                else ""
            )
            reply = (
                f"{reason} Browser navigation remains fully operational.{context_note} "
                "Start Ollama or attach a permitted webpage tab for local extractive summary."
            )
            location = "none"

        return LiveChatResponse(
            conversation_id=req.conversation_id,
            reply=reply,
            model_used=f"{req.model} (offline)",
            ollama_reachable=reachable,
            model_available=model_available,
            inference_location=location,  # type: ignore[arg-type]
            pages_processed=pages_processed if req.selected_pages else [],
            fallback_used=True,
            fallback_reason=reason,
            latency_ms=int((time.perf_counter() - started) * 1000),
        )

    def _build_extractive_chat_reply(self, req: LiveChatRequest, reason: str) -> str:
        # Combine follow-up keywords with prior user turn so follow-ups preserve topic context.
        combined_query = req.message
        if req.history:
            last_user = next(
                (m.content for m in reversed(req.history) if m.role == "user"), ""
            )
            if last_user:
                combined_query = f"{last_user} {req.message}"

        query_tokens = {
            t
            for t in re.findall(r"[a-z0-9]+", combined_query.lower())
            if len(t) > 2 and t not in STOPWORDS
        }

        scored: list[tuple[int, str, str]] = []
        for page in req.selected_pages:
            sentences = split_sentences(page.text[: req.max_context_chars], limit=10)
            if not sentences and page.text.strip():
                sentences = [page.text.strip()[:300]]
            for sent in sentences:
                sent_tokens = set(re.findall(r"[a-z0-9]+", sent.lower()))
                overlap = len(query_tokens & sent_tokens)
                scored.append((overlap, page.title or page.url, sent))

        scored.sort(key=lambda item: item[0], reverse=True)
        top = scored[:3]
        if not top:
            return f"{reason} Selected webpage(s) had insufficient readable text."

        bullets = "\n".join(f"- **{title}**: {sent}" for _, title, sent in top)
        return (
            f"Extractive fallback ({reason}):\n\n{bullets}"
        )
