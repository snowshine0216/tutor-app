// One interface for the voice layer, so Doubao Seeduplex and Qwen-Omni stay interchangeable (CLAUDE.md).
import type { ToolSpec, ToolCall, VoiceUsage } from './seeduplex/events';

export type VoiceOpen = {
  instructions: string; voice: string; speed: number; tools?: readonly ToolSpec[];
  muted?: boolean; // read-aloud sessions never send mic audio
};

export type VoiceEvents = {
  audioStarted?: () => void;
  audio: (pcm24k: Buffer) => void;
  userText: (text: string, final: boolean) => void;
  transcript: (text: string, id: string) => void; // identified ASR completion
  asrFailed: () => void;
  botText: (text: string, done: boolean) => void;
  speechStarted: () => void; // the child started talking: stop playback (barge-in)
  audioDone: () => void;
  toolCalls: (calls: ToolCall[]) => void;
  usage: (u: VoiceUsage) => void;
  error: (message: string) => void;
  closed: () => void;
  log: VoiceLog; // R71 (D63): session ids, codes and Doubao log ids for the server log, never what was said
};

export type VoiceLog = (event: string, fields?: Record<string, unknown>) => void;

export type VoiceSession = {
  sendAudio: (pcm16k: Buffer) => void;
  setMuted: (muted: boolean) => void;
  interrupt: () => void;
  say: (text: string) => void;
  updateInstructions?: (instructions: string) => void;
  sendRaw: (ev: object) => void; // tool results etc. (T20)
  sessionId: () => string | undefined;
  close: () => Promise<void>;
};

export type VoiceProvider = {
  id: string; model: string;
  open: (o: VoiceOpen, on: Partial<VoiceEvents>) => Promise<VoiceSession>;
};
