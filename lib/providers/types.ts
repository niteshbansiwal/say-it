/** Swap a provider by writing a new file here and registering it below. */

export type TranscriptSegment = { start: number; end: number; text: string };

export type TranscriptionResult = {
  text: string;
  durationSec: number;
  segments: TranscriptSegment[];
};

export interface SttProvider {
  readonly id: string;
  transcribe(audio: Blob, opts?: { language?: string }): Promise<TranscriptionResult>;
}

export interface LlmProvider {
  readonly id: string;
  /** Returns raw assistant text. JSON parsing is the caller's job. */
  complete(opts: {
    model: string;
    system?: string;
    user: string;
    temperature?: number;
    maxTokens?: number;
    json?: boolean;
  }): Promise<string>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly status = 502, readonly retryable = false) {
    super(message);
  }
}
