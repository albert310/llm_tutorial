import { describe, expect, it, vi } from "vitest";
import { buildChatParams } from "@/lib/llm/chat";
import { chatRequestSchema } from "@/lib/llm/types";

describe("chat request handling", () => {
  it("normalizes defaults for a balanced chat request", () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_BASE_URL", "https://example.test/v1");
    vi.stubEnv("OPENAI_MODEL", "balanced-model");

    const request = chatRequestSchema.parse({
      messages: [{ role: "user", content: "hello" }]
    });

    expect(request.stream).toBe(true);
    expect(request.mode).toBe("balanced");
    expect(buildChatParams(request)).toMatchObject({
      model: "balanced-model",
      temperature: 0.3,
      max_tokens: 2048,
      reasoning_effort: "low",
      messages: [{ role: "user", content: "hello" }]
    });
  });

  it("places an optional system prompt before user messages", () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_MODEL", "balanced-model");

    const request = chatRequestSchema.parse({
      system: "You are a tutor.",
      messages: [{ role: "user", content: "explain derivatives" }],
      reasoningEffort: "high",
      maxTokens: 256
    });

    const params = buildChatParams(request);

    expect(params.reasoning_effort).toBe("high");
    expect(params.max_tokens).toBe(256);
    expect(params.messages).toEqual([
      { role: "system", content: "You are a tutor." },
      { role: "user", content: "explain derivatives" }
    ]);
  });

  it("preserves OpenAI image content parts for user messages", () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_MODEL", "vision-model");

    const request = chatRequestSchema.parse({
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "What is in the image?" },
            {
              type: "image_url",
              image_url: {
                url: "data:image/png;base64,abc123",
                detail: "low"
              }
            }
          ]
        }
      ]
    });

    expect(buildChatParams(request).messages).toEqual(request.messages);
  });
});
