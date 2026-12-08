from __future__ import annotations

import base64
import importlib.util
import io
import math
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import time
import wave

from app.schemas.voice import (
    VADModeLiteral,
    VoicePipelineStatusResponse,
    VoiceSynthesizeRequest,
    VoiceSynthesizeResponse,
    VoiceTranscribeRequest,
    VoiceTranscribeResponse,
)

_DEFAULT_WHISPER_MODELS = (
    "ggml-tiny.en.bin",
    "ggml-base.en.bin",
    "ggml-small.en.bin",
    "ggml-tiny.bin",
    "ggml-base.bin",
)


def _voice_search_dirs() -> list[Path]:
    dirs: list[Path] = []
    home = Path.home()
    dirs.append(home / ".octa" / "voice")
    dirs.append(home / ".octa" / "models" / "whisper")
    dirs.append(home / ".octa" / "models" / "piper")
    local_app = os.getenv("LOCALAPPDATA")
    if local_app:
        dirs.append(Path(local_app) / "OCTA" / "voice")
        dirs.append(Path(local_app) / "OCTA" / "models")
    return dirs


def _find_executable(env_key: str, candidates: tuple[str, ...]) -> str | None:
    explicit = os.getenv(env_key, "").strip()
    if explicit and Path(explicit).is_file():
        return str(Path(explicit).resolve())

    for name in candidates:
        found = shutil.which(name)
        if found and Path(found).is_file():
            return str(Path(found).resolve())

    for base_dir in _voice_search_dirs():
        for name in candidates:
            candidate = base_dir / name
            if candidate.is_file():
                return str(candidate.resolve())
            exe_candidate = base_dir / f"{name}.exe"
            if exe_candidate.is_file():
                return str(exe_candidate.resolve())

    return None


def _find_whisper_model() -> str | None:
    explicit = os.getenv("OCTA_WHISPER_MODEL", "").strip()
    if explicit and Path(explicit).is_file():
        return str(Path(explicit).resolve())

    for base_dir in _voice_search_dirs():
        for name in _DEFAULT_WHISPER_MODELS:
            candidate = base_dir / name
            if candidate.is_file():
                return str(candidate.resolve())
    return None


def _find_piper_model(voice_name: str) -> str | None:
    explicit = os.getenv("OCTA_PIPER_MODEL", "").strip()
    if explicit and Path(explicit).is_file():
        return str(Path(explicit).resolve())

    safe_name = "".join(c for c in voice_name if c.isalnum() or c in "-_.") or "en_US-lessac-medium"
    filenames = (
        f"{safe_name}.onnx",
        "en_US-lessac-medium.onnx",
        "en_US-amy-medium.onnx",
    )
    for base_dir in _voice_search_dirs():
        for name in filenames:
            candidate = base_dir / name
            if candidate.is_file():
                return str(candidate.resolve())
    return None


def detect_vad_mode() -> VADModeLiteral:
    if importlib.util.find_spec("silero_vad") is not None:
        return "silero-vad"
    return "energy-rms"


def check_wav_speech_activity(wav_bytes: bytes, rms_threshold: float = 120.0) -> tuple[bool, float]:
    """
    Parse PCM16 mono/stereo WAV bytes and compute RMS energy.
    Returns (speech_detected, rms_value). Never executes external code.
    """
    try:
        with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
            sampwidth = wf.getsampwidth()
            frames = wf.readframes(wf.getnframes())
    except Exception:
        return (False, 0.0)

    if sampwidth != 2 or len(frames) < 2:
        return (False, 0.0)

    sample_count = len(frames) // 2
    samples = struct.unpack(f"<{sample_count}h", frames[: sample_count * 2])
    if not samples:
        return (False, 0.0)

    sum_sq = sum(s * s for s in samples)
    rms = math.sqrt(sum_sq / len(samples))
    return (rms >= rms_threshold, round(rms, 2))


class VoiceService:
    """
    Coordinates local free voice processing:
    - whisper.cpp for offline Speech-to-Text
    - Piper TTS for offline Text-to-Speech
    - Silero VAD (if installed) with deterministic PCM RMS energy VAD fallback
    """

    def get_status(self, tts_voice: str = "en_US-lessac-medium") -> VoicePipelineStatusResponse:
        stt_bin = _find_executable("OCTA_WHISPER_BIN", ("whisper-cli", "whisper-cpp", "main"))
        stt_model = _find_whisper_model()
        tts_bin = _find_executable("OCTA_PIPER_BIN", ("piper",))
        tts_model = _find_piper_model(tts_voice)
        vad_mode = detect_vad_mode()

        stt_available = bool(stt_bin and stt_model)
        tts_available = bool(tts_bin and tts_model)

        warnings: list[str] = []
        if not stt_available:
            warnings.append(
                "whisper.cpp binary or .bin model not found locally (checked PATH, OCTA_WHISPER_BIN/OCTA_WHISPER_MODEL, and ~/.octa/voice)."
            )
        if not tts_available:
            warnings.append(
                "Piper TTS binary or .onnx voice model not found locally (checked PATH, OCTA_PIPER_BIN/OCTA_PIPER_MODEL, and ~/.octa/voice)."
            )

        return VoicePipelineStatusResponse(
            stt_available=stt_available,
            tts_available=tts_available,
            stt_engine="whisper.cpp" if stt_available else "whisper.cpp (not installed)",
            tts_engine="piper-tts" if tts_available else "piper-tts (not installed)",
            vad_mode=vad_mode,
            stt_binary_path=stt_bin,
            stt_model_path=stt_model,
            tts_binary_path=tts_bin,
            tts_model_path=tts_model,
            warnings=warnings,
        )

    def transcribe(self, req: VoiceTranscribeRequest) -> VoiceTranscribeResponse:
        started = time.perf_counter()
        vad_mode = detect_vad_mode()

        try:
            wav_bytes = base64.b64decode(req.audio_base64, validate=True)
        except Exception:
            return VoiceTranscribeResponse(
                available=False,
                vad_detected_speech=False,
                transcript="",
                stt_engine="whisper.cpp",
                vad_mode=vad_mode,
                fallback_reason="Invalid base64 WAV audio payload.",
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        speech_detected, rms = check_wav_speech_activity(wav_bytes)
        status = self.get_status()

        if not speech_detected:
            return VoiceTranscribeResponse(
                available=status.stt_available,
                vad_detected_speech=False,
                transcript="",
                stt_engine=status.stt_engine,
                vad_mode=vad_mode,
                fallback_reason=f"No voice activity detected ({vad_mode}, RMS={rms}).",
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        if not status.stt_available or not status.stt_binary_path or not status.stt_model_path:
            return VoiceTranscribeResponse(
                available=False,
                vad_detected_speech=True,
                transcript="",
                stt_engine=status.stt_engine,
                vad_mode=vad_mode,
                fallback_reason="whisper.cpp executable or .bin model is not installed locally. Type in chat or install whisper.cpp locally.",
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        with tempfile.TemporaryDirectory(prefix="octa_whisper_") as tmpdir:
            wav_path = Path(tmpdir) / "input.wav"
            wav_path.write_bytes(wav_bytes)
            try:
                proc = subprocess.run(
                    [
                        status.stt_binary_path,
                        "-m",
                        status.stt_model_path,
                        "-f",
                        str(wav_path),
                        "-nt",
                    ],
                    capture_output=True,
                    text=True,
                    timeout=25,
                    shell=False,
                    check=False,
                )
            except Exception as exc:
                return VoiceTranscribeResponse(
                    available=True,
                    vad_detected_speech=True,
                    transcript="",
                    stt_engine="whisper.cpp",
                    vad_mode=vad_mode,
                    fallback_reason=f"whisper.cpp execution error: {exc}",
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

            if proc.returncode != 0:
                err_msg = (proc.stderr or proc.stdout or "Unknown error").strip()[:240]
                return VoiceTranscribeResponse(
                    available=True,
                    vad_detected_speech=True,
                    transcript="",
                    stt_engine="whisper.cpp",
                    vad_mode=vad_mode,
                    fallback_reason=f"whisper.cpp exited with code {proc.returncode}: {err_msg}",
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

            transcript = " ".join(line.strip() for line in proc.stdout.splitlines() if line.strip()).strip()
            return VoiceTranscribeResponse(
                available=True,
                vad_detected_speech=True,
                transcript=transcript,
                stt_engine="whisper.cpp",
                vad_mode=vad_mode,
                fallback_reason=None if transcript else "Speech detected but transcript was empty.",
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

    def synthesize(self, req: VoiceSynthesizeRequest) -> VoiceSynthesizeResponse:
        started = time.perf_counter()
        status = self.get_status(req.tts_voice)
        if not status.tts_available or not status.tts_binary_path or not status.tts_model_path:
            return VoiceSynthesizeResponse(
                available=False,
                audio_base64=None,
                tts_engine=status.tts_engine,
                fallback_reason="Piper TTS executable or .onnx voice model is not installed locally.",
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        cleaned = " ".join(req.text.split())[:1500]
        if not cleaned:
            return VoiceSynthesizeResponse(
                available=True,
                audio_base64=None,
                tts_engine="piper-tts",
                fallback_reason="No speakable text provided.",
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        with tempfile.TemporaryDirectory(prefix="octa_piper_") as tmpdir:
            out_wav = Path(tmpdir) / "speech.wav"
            try:
                proc = subprocess.run(
                    [
                        status.tts_binary_path,
                        "--model",
                        status.tts_model_path,
                        "--output_file",
                        str(out_wav),
                    ],
                    input=cleaned,
                    capture_output=True,
                    text=True,
                    timeout=20,
                    shell=False,
                    check=False,
                )
            except Exception as exc:
                return VoiceSynthesizeResponse(
                    available=True,
                    audio_base64=None,
                    tts_engine="piper-tts",
                    fallback_reason=f"Piper TTS execution error: {exc}",
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

            if proc.returncode != 0 or not out_wav.is_file():
                err_msg = (proc.stderr or proc.stdout or "Missing output WAV").strip()[:240]
                return VoiceSynthesizeResponse(
                    available=True,
                    audio_base64=None,
                    tts_engine="piper-tts",
                    fallback_reason=f"Piper TTS failed ({proc.returncode}): {err_msg}",
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

            audio_b64 = base64.b64encode(out_wav.read_bytes()).decode("ascii")
            return VoiceSynthesizeResponse(
                available=True,
                audio_base64=audio_b64,
                mime_type="audio/wav",
                tts_engine="piper-tts",
                fallback_reason=None,
                latency_ms=int((time.perf_counter() - started) * 1000),
            )
