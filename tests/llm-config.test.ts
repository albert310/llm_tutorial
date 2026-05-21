import { describe, expect, it, vi } from "vitest";
import { getLlmConfig, getModelPreset } from "@/lib/llm/config";

describe("llm config", () => {
  it("builds model presets from environment variables", () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_BASE_URL", "https://example.test/v1");
    vi.stubEnv("OPENAI_MODEL", "balanced-model");
    vi.stubEnv("OPENAI_FAST_MODEL", "fast-model");
    vi.stubEnv("OPENAI_DEEP_MODEL", "deep-model");

    const config = getLlmConfig();

    expect(config).toMatchObject({
      apiKey: "test-key",
      baseUrl: "https://example.test/v1",
      defaultModel: "balanced-model",
      fastModel: "fast-model",
      deepModel: "deep-model"
    });
    expect(getModelPreset("fast", config)).toMatchObject({
      model: "fast-model",
      reasoningEffort: "none"
    });
    expect(getModelPreset("balanced", config)).toMatchObject({
      model: "balanced-model",
      reasoningEffort: "low"
    });
    expect(getModelPreset("deep", config)).toMatchObject({
      model: "deep-model",
      reasoningEffort: "high"
    });
  });

  it("fails fast when the API key is missing", () => {
    vi.stubEnv("OPENAI_API_KEY", "");

    expect(() => getLlmConfig()).toThrow("Missing required environment variable: OPENAI_API_KEY");
  });
});
