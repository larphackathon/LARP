import "server-only";
import type { VoiceConfig } from "@/config/ai";
import { voiceSystemInstruction, type VoiceLanguage } from "../prompts/voice";
import { toolDeclarations } from "../tools";

/**
 * Server side of Saathi's voice conversations: which read-only tools the Live model may call, and
 * the session configuration locked into each ephemeral token. The browser receives only the token;
 * model, voice, instructions and tools cannot be changed by the client (liveConnectConstraints lock
 * every field of the config, see @google/genai Tokens.create).
 */

/** A subset of the text assistant's allowlist: Sachet hazard context plus place lookup and conditions. All read-only. */
export const VOICE_TOOL_NAMES = [
  "find_place",
  "get_current_conditions",
  "sachet_find_area",
  "sachet_assess_place",
  "sachet_list_incidents",
  "sachet_timeline",
  "sachet_feed_health",
] as const;

export type VoiceToolName = (typeof VOICE_TOOL_NAMES)[number];

export function isVoiceTool(name: string): name is VoiceToolName {
  return (VOICE_TOOL_NAMES as readonly string[]).includes(name);
}

export function voiceToolDeclarations() {
  const all = new Map(toolDeclarations().map((d) => [d.name, d]));
  return VOICE_TOOL_NAMES.map((n) => {
    const d = all.get(n);
    if (!d) throw new Error(`voice tool ${n} is not in the assistant allowlist`);
    return { name: d.name, description: d.description, parametersJsonSchema: d.parameters };
  });
}

/** The Live session setup locked into a token. Kept as plain data so tests can inspect it. */
export function liveConstraints(cfg: VoiceConfig, opts: { today: string; language: VoiceLanguage; recap?: { role: "user" | "assistant"; text: string }[] }) {
  return {
    model: cfg.model,
    config: {
      responseModalities: ["AUDIO"],
      systemInstruction: voiceSystemInstruction(opts),
      tools: [{ functionDeclarations: voiceToolDeclarations() }],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voiceName } } },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      sessionResumption: {},
      contextWindowCompression: { slidingWindow: {} },
      realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 700 } },
    },
  };
}
