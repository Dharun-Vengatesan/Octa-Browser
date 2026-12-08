/**
 * Lightweight local Web Audio capture (16kHz Mono PCM WAV) and interruptible WAV playback.
 * Never transmits audio outside localhost (127.0.0.1 ai-core whisper.cpp / Piper TTS).
 */

let activeAudioEl: HTMLAudioElement | null = null;

export interface ActiveWavRecorder {
  stop: () => Promise<string>;
  cancel: () => void;
}

function downsampleTo16k(samples: Float32Array, sourceRate: number): Int16Array {
  const targetRate = 16000;
  if (sourceRate <= targetRate) {
    const out = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / targetRate;
  const newLength = Math.round(samples.length / ratio);
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < out.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < samples.length; i++) {
      accum += samples[i];
      count += 1;
    }
    const avg = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, avg));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

function encodeWavBase64(pcm: Int16Array, sampleRate = 16000): string {
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.length * 2, true);

  let offset = 44;
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(offset, pcm[i], true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function startLocalWavRecording(): Promise<ActiveWavRecorder> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone API unavailable in this environment.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const AudioCtx = window.AudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];

  processor.onaudioprocess = (event) => {
    const channel = event.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(channel));
  };

  source.connect(processor);
  processor.connect(ctx.destination);

  const cleanup = async () => {
    processor.disconnect();
    source.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    if (ctx.state !== 'closed') {
      await ctx.close();
    }
  };

  return {
    stop: async () => {
      await cleanup();
      const total = chunks.reduce((sum, c) => sum + c.length, 0);
      const merged = new Float32Array(total);
      let pos = 0;
      for (const chunk of chunks) {
        merged.set(chunk, pos);
        pos += chunk.length;
      }
      const pcm = downsampleTo16k(merged, ctx.sampleRate);
      return encodeWavBase64(pcm, 16000);
    },
    cancel: () => {
      void cleanup();
    }
  };
}

export function stopActiveAudio(): void {
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.currentTime = 0;
    activeAudioEl.src = '';
    activeAudioEl = null;
  }
}

export async function playBase64Wav(
  audioBase64: string,
  mimeType = 'audio/wav',
  onEnded?: () => void
): Promise<void> {
  stopActiveAudio();
  const el = new Audio(`data:${mimeType};base64,${audioBase64}`);
  activeAudioEl = el;
  el.onended = () => {
    if (activeAudioEl === el) {
      activeAudioEl = null;
    }
    onEnded?.();
  };
  el.onerror = () => {
    if (activeAudioEl === el) {
      activeAudioEl = null;
    }
    onEnded?.();
  };
  await el.play();
}
