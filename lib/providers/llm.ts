import { LlmProvider, ProviderError } from "./types";

/**
 * One implementation covers every OpenAI-compatible endpoint: Groq,
 * OpenRouter, Together, Cerebras, DeepInfra, or a local Ollama. Point
 * LLM_BASE_URL somewhere else and nothing else has to change.
 */
class OpenAICompatibleLlm implements LlmProvider {
  readonly id: string;

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    id: string
  ) {
    this.id = id;
  }

  async complete({
    model,
    system,
    user,
    temperature = 0.2,
    maxTokens = 1200,
    json = false,
  }: Parameters<LlmProvider["complete"]>[0]): Promise<string> {
    const messages = [
      ...(system ? [{ role: "system", content: system }] : []),
      { role: "user", content: user },
    ];

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        ...(json ? { response_format: { type: "json_object" } } : {}),
      }),
    });

    if (res.status === 429) {
      throw new ProviderError(
        "The scoring service is busy. Wait a moment and submit again.",
        429,
        true
      );
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new ProviderError(`LLM request failed (${res.status}). ${detail.slice(0, 300)}`);
    }

    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string") throw new ProviderError("LLM returned no content.");
    return text;
  }
}

let cached: LlmProvider | null = null;

export function getLlm(): LlmProvider {
  if (cached) return cached;

  const baseUrl = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
  const apiKey = process.env.LLM_API_KEY || process.env.GROQ_API_KEY;

  if (!apiKey) {
    throw new ProviderError(
      "No LLM key configured. Set LLM_API_KEY in your environment.",
      500
    );
  }

  cached = new OpenAICompatibleLlm(baseUrl.replace(/\/$/, ""), apiKey, "openai-compatible");
  return cached;
}
