import type { ModelMode, ReasoningEffort } from "./types";

export type ModelPreset = {
  model: string;
  reasoningEffort: ReasoningEffort;
  temperature: number;
  maxTokens: number;
};

export type LlmConfig = {
  apiKey: string;
  baseUrl: string;
  defaultModel: string;
  fastModel: string;
  deepModel: string;
  embeddingModel: string;
};

function readEnv(name: string, fallback?: string): string {
  const value = process.env[name]?.trim();
  if (value) {
    return value;
  }
  if (fallback !== undefined) {
    return fallback;
  }
  throw new Error(`Missing required environment variable: ${name}`);
}

export function getLlmConfig(): LlmConfig {
  const defaultModel = readEnv("OPENAI_MODEL", "gpt-5.4-mini-2026-03-17");

  return {
    apiKey: readEnv("OPENAI_API_KEY"),
    baseUrl: readEnv("OPENAI_BASE_URL", "https://xiaohumini.site/v1"),
    defaultModel,
    fastModel: readEnv("OPENAI_FAST_MODEL", "gpt-4.1-nano-2025-04-14"),
    deepModel: readEnv("OPENAI_DEEP_MODEL", defaultModel),
    embeddingModel: readEnv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small")
  };
}

export function getModelPreset(mode: ModelMode, config = getLlmConfig()): ModelPreset {
  switch (mode) {
    case "fast":
      return {
        model: config.fastModel,
        reasoningEffort: "none",
        temperature: 0.2,
        maxTokens: 1024
      };
    case "deep":
      return {
        model: config.deepModel,
        reasoningEffort: "high",
        temperature: 0.2,
        maxTokens: 4096
      };
    case "balanced":
    default:
      return {
        model: config.defaultModel,
        reasoningEffort: "low",
        temperature: 0.3,
        maxTokens: 2048
      };
  }
}
