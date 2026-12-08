from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

VADModeLiteral = Literal["silero-vad", "energy-rms"]


class VoicePipelineStatusResponse(BaseModel):
    """Honest local availability probe for whisper.cpp, Piper TTS, and VAD."""

    stt_available: bool
    tts_available: bool
    stt_engine: str
    tts_engine: str
    vad_mode: VADModeLiteral
    stt_binary_path: str | None = None
    stt_model_path: str | None = None
    tts_binary_path: str | None = None
    tts_model_path: str | None = None
    warnings: list[str] = Field(default_factory=list)


class VoiceTranscribeRequest(BaseModel):
    """Base64-encoded mono 16kHz PCM WAV audio for local whisper.cpp STT."""

    audio_base64: str = Field(..., min_length=4, max_length=12_000_000)
    silence_ms: int = Field(default=1200, ge=250, le=5000)
    sample_rate: int = Field(default=16000, ge=8000, le=48000)


class VoiceTranscribeResponse(BaseModel):
    """Result of local VAD + whisper.cpp speech recognition."""

    available: bool
    vad_detected_speech: bool
    transcript: str = ""
    stt_engine: str
    vad_mode: VADModeLiteral
    fallback_reason: str | None = None
    latency_ms: int = 0


class VoiceSynthesizeRequest(BaseModel):
    """Request to synthesize speech locally using Piper TTS."""

    text: str = Field(..., min_length=1, max_length=1500)
    tts_voice: str = Field(default="en_US-lessac-medium", min_length=2, max_length=120)


class VoiceSynthesizeResponse(BaseModel):
    """Base64 WAV output from Piper TTS or clear missing-binary status."""

    available: bool
    audio_base64: str | None = None
    mime_type: str = "audio/wav"
    tts_engine: str
    fallback_reason: str | None = None
    latency_ms: int = 0
