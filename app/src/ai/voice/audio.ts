/**
 * PCM helpers for the Live API, checked 14 Dec 2026: input is raw 16-bit little-endian PCM at
 * 16 kHz ("audio/pcm;rate=16000"); output is raw 16-bit little-endian PCM at 24 kHz. Browsers
 * capture at 44.1 or 48 kHz, so input is resampled here. Pure functions, no browser APIs.
 */

export const INPUT_RATE = 16_000;
export const OUTPUT_RATE = 24_000;

/** Averages blocks of samples down to 16 kHz (a simple low-pass and decimation) and converts to Int16. */
export function toPcm16(input: Float32Array, inRate: number, outRate = INPUT_RATE): Int16Array {
  if (!input.length) return new Int16Array(0);
  const ratio = inRate / outRate;
  const outLen = Math.floor(input.length / ratio);
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const v = Math.max(-1, Math.min(1, sum / (end - start)));
    out[i] = v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff);
  }
  return out;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + "==";
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + "=";
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2] ?? "A") & 63) << 6) | (B64.indexOf(clean[i + 3] ?? "A") & 63);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/** Int16 little-endian PCM as base64, as the Live API expects. */
export function pcm16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < pcm.length; i++) view.setInt16(i * 2, pcm[i], true);
  return bytesToBase64(bytes);
}

/** Base64 16-bit little-endian PCM from the model, as float samples for Web Audio. */
export function base64PcmToFloat32(b64: string): Float32Array {
  const bytes = base64ToBytes(b64);
  const n = Math.floor(bytes.length / 2);
  const out = new Float32Array(n);
  const view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
  for (let i = 0; i < n; i++) out[i] = view.getInt16(i * 2, true) / 0x8000;
  return out;
}

/** Root-mean-square level 0..1, for the microphone meter. */
export function level(samples: Float32Array): number {
  if (!samples.length) return 0;
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  return Math.min(1, Math.sqrt(s / samples.length) * 4);
}

/** Reads the sample rate from a MIME type such as "audio/pcm;rate=24000". */
export function rateOf(mimeType: string | undefined, fallback = OUTPUT_RATE): number {
  const m = /rate=(\d+)/.exec(mimeType ?? "");
  const r = m ? Number(m[1]) : NaN;
  return Number.isFinite(r) && r >= 8000 && r <= 96000 ? r : fallback;
}
