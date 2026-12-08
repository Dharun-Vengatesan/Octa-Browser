from __future__ import annotations

import base64
import io
import math
from pathlib import Path
import struct
import wave

import pytest
from fastapi.testclient import TestClient

from app.core.voice_service import VoiceService, check_wav_speech_activity
from app.main import create_app


def _make_wav_b64(amplitude: int, duration_sec: float = 0.2, sample_rate: int = 16000) -> str:
    num_samples = int(duration_sec * sample_rate)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(num_samples):
            val = int(amplitude * math.sin(2 * math.pi * 440 * i / sample_rate))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))
    return base64.b64encode(buf.getvalue()).decode("ascii")


def test_vad_detects_silence_vs_speech():
    silent_wav = base64.b64decode(_make_wav_b64(0))
    speech_wav = base64.b64decode(_make_wav_b64(6000))

    detected_silent, rms_silent = check_wav_speech_activity(silent_wav)
    detected_speech, rms_speech = check_wav_speech_activity(speech_wav)

    assert detected_silent is False
    assert rms_silent == 0.0
    assert detected_speech is True
    assert rms_speech > 1000.0


def test_voice_status_and_graceful_missing_binaries(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    monkeypatch.setenv("OCTA_CORE_TOKEN", "voice-test-token")
    monkeypatch.setenv("OCTA_WHISPER_BIN", str(tmp_path / "missing-whisper.exe"))
    monkeypatch.setenv("OCTA_PIPER_BIN", str(tmp_path / "missing-piper.exe"))

    client = TestClient(create_app())
    headers = {"X-OCTA-Token": "voice-test-token"}

    status_res = client.get("/api/v1/voice/status", headers=headers)
    assert status_res.status_code == 200
    status_body = status_res.json()
    assert status_body["vad_mode"] in {"silero-vad", "energy-rms"}
    assert "whisper.cpp" in status_body["stt_engine"]
    assert "piper-tts" in status_body["tts_engine"]

    # Silent WAV short-circuits at VAD stage
    silent_res = client.post(
        "/api/v1/voice/transcribe",
        headers=headers,
        json={"audio_base64": _make_wav_b64(0)},
    )
    assert silent_res.status_code == 200
    assert silent_res.json()["vad_detected_speech"] is False


def test_voice_subprocess_success_paths_when_binaries_configured(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
):
    fake_whisper = tmp_path / "whisper-cli.exe"
    fake_whisper_model = tmp_path / "ggml-tiny.en.bin"
    fake_piper = tmp_path / "piper.exe"
    fake_piper_model = tmp_path / "en_US-lessac-medium.onnx"
    for p in (fake_whisper, fake_whisper_model, fake_piper, fake_piper_model):
        p.write_bytes(b"stub")

    monkeypatch.setenv("OCTA_CORE_TOKEN", "voice-test-token")
    monkeypatch.setenv("OCTA_WHISPER_BIN", str(fake_whisper))
    monkeypatch.setenv("OCTA_WHISPER_MODEL", str(fake_whisper_model))
    monkeypatch.setenv("OCTA_PIPER_BIN", str(fake_piper))
    monkeypatch.setenv("OCTA_PIPER_MODEL", str(fake_piper_model))

    class FakeProc:
        def __init__(self, stdout: str = "") -> None:
            self.returncode = 0
            self.stdout = stdout
            self.stderr = ""

    def fake_run(cmd, **kwargs):
        exe = str(cmd[0])
        if "whisper" in exe:
            return FakeProc(stdout="OCTA, explain this webpage.\n")
        if "--output_file" in cmd:
            out_idx = cmd.index("--output_file") + 1
            Path(cmd[out_idx]).write_bytes(base64.b64decode(_make_wav_b64(1500, 0.1)))
        return FakeProc()

    monkeypatch.setattr("app.core.voice_service.subprocess.run", fake_run)

    client = TestClient(create_app())
    headers = {"X-OCTA-Token": "voice-test-token"}

    st = client.get("/api/v1/voice/status", headers=headers).json()
    assert st["stt_available"] is True
    assert st["tts_available"] is True

    tr = client.post(
        "/api/v1/voice/transcribe",
        headers=headers,
        json={"audio_base64": _make_wav_b64(5000)},
    ).json()
    assert tr["available"] is True
    assert tr["vad_detected_speech"] is True
    assert tr["transcript"] == "OCTA, explain this webpage."

    sy = client.post(
        "/api/v1/voice/synthesize",
        headers=headers,
        json={"text": "Hello from local Piper TTS."},
    ).json()
    assert sy["available"] is True
    assert sy["tts_engine"] == "piper-tts"
    assert isinstance(sy["audio_base64"], str) and len(sy["audio_base64"]) > 20
