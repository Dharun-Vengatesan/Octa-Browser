from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.core.security import verify_launch_token
from app.core.voice_service import VoiceService
from app.schemas.voice import (
    VoicePipelineStatusResponse,
    VoiceSynthesizeRequest,
    VoiceSynthesizeResponse,
    VoiceTranscribeRequest,
    VoiceTranscribeResponse,
)

router = APIRouter()
_voice_service = VoiceService()


@router.get(
    "/api/v1/voice/status",
    response_model=VoicePipelineStatusResponse,
    tags=["voice"],
)
async def voice_status(
    tts_voice: str = Query(default="en_US-lessac-medium"),
    _: str = Depends(verify_launch_token),
) -> VoicePipelineStatusResponse:
    """Report local whisper.cpp, Piper TTS, and VAD availability."""
    return _voice_service.get_status(tts_voice)


@router.post(
    "/api/v1/voice/transcribe",
    response_model=VoiceTranscribeResponse,
    tags=["voice"],
)
async def voice_transcribe(
    payload: VoiceTranscribeRequest,
    _: str = Depends(verify_launch_token),
) -> VoiceTranscribeResponse:
    """Run local VAD check and whisper.cpp transcription when available."""
    return _voice_service.transcribe(payload)


@router.post(
    "/api/v1/voice/synthesize",
    response_model=VoiceSynthesizeResponse,
    tags=["voice"],
)
async def voice_synthesize(
    payload: VoiceSynthesizeRequest,
    _: str = Depends(verify_launch_token),
) -> VoiceSynthesizeResponse:
    """Synthesize speech locally with Piper TTS when installed."""
    return _voice_service.synthesize(payload)
