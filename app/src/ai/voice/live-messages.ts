/**
 * Turns one Live API server message into what the voice session must do. Handles every part of a
 * message (a message can carry several audio parts, transcripts and flags at once). Pure and
 * defensive: unknown or malformed fields are ignored, never thrown.
 */

export interface LiveCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LiveActions {
  setupComplete: boolean;
  /** Base64 PCM chunks in arrival order, with their sample rate */
  audio: { data: string; rate: number }[];
  inputText: string;
  outputText: string;
  interrupted: boolean;
  turnComplete: boolean;
  generationComplete: boolean;
  toolCalls: LiveCall[];
  cancelledCalls: string[];
  /** Seconds until the server closes the connection, when it warned */
  goAwayS: number | null;
  /** A new resumption handle, when the server says the session can be resumed */
  resumeHandle: string | null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function seconds(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const m = /^(\d+(?:\.\d+)?)s$/.exec(str(v));
  return m ? Number(m[1]) : null;
}

function rate(mime: string): number {
  const m = /rate=(\d+)/.exec(mime);
  const r = m ? Number(m[1]) : 24_000;
  return r >= 8000 && r <= 96000 ? r : 24_000;
}

export function readLiveMessage(raw: unknown): LiveActions {
  const a: LiveActions = { setupComplete: false, audio: [], inputText: "", outputText: "", interrupted: false, turnComplete: false, generationComplete: false, toolCalls: [], cancelledCalls: [], goAwayS: null, resumeHandle: null };
  const m = obj(raw);
  if (!m) return a;
  if (m.setupComplete !== undefined) a.setupComplete = true;
  const sc = obj(m.serverContent);
  if (sc) {
    const turn = obj(sc.modelTurn);
    const parts = Array.isArray(turn?.parts) ? (turn!.parts as unknown[]) : [];
    for (const p of parts) {
      const part = obj(p);
      const inline = obj(part?.inlineData);
      const mime = str(inline?.mimeType);
      if (inline && str(inline.data) && (mime === "" || mime.startsWith("audio/"))) a.audio.push({ data: str(inline.data), rate: rate(mime) });
    }
    a.inputText = str(obj(sc.inputTranscription)?.text);
    a.outputText = str(obj(sc.outputTranscription)?.text);
    a.interrupted = sc.interrupted === true;
    a.turnComplete = sc.turnComplete === true;
    a.generationComplete = sc.generationComplete === true;
  }
  const tc = obj(m.toolCall);
  if (tc && Array.isArray(tc.functionCalls)) {
    for (const f of tc.functionCalls as unknown[]) {
      const fc = obj(f);
      if (fc && str(fc.name)) a.toolCalls.push({ id: str(fc.id), name: str(fc.name), args: obj(fc.args) ?? {} });
    }
  }
  const cancel = obj(m.toolCallCancellation);
  if (cancel && Array.isArray(cancel.ids)) a.cancelledCalls = (cancel.ids as unknown[]).map(str).filter(Boolean);
  const ga = obj(m.goAway);
  if (ga) a.goAwayS = seconds(ga.timeLeft) ?? 0;
  const sr = obj(m.sessionResumptionUpdate);
  if (sr && sr.resumable === true && str(sr.newHandle)) a.resumeHandle = str(sr.newHandle);
  return a;
}
