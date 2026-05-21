import { describe, expect, it } from "vitest";
import {
  answerEvaluateRequestSchema,
  embeddingRequestSchema,
  quizGenerateRequestSchema
} from "@/lib/llm/types";

describe("api schemas", () => {
  it("applies quiz generation defaults", () => {
    const body = quizGenerateRequestSchema.parse({ topic: "linear algebra" });

    expect(body).toMatchObject({
      topic: "linear algebra",
      level: "beginner",
      count: 5,
      questionTypes: ["single_choice"],
      language: "zh",
      mode: "balanced"
    });
  });

  it("rejects empty learner answers", () => {
    expect(() =>
      answerEvaluateRequestSchema.parse({
        question: "What is a vector?",
        userAnswer: ""
      })
    ).toThrow();
  });

  it("accepts single and batched embedding inputs", () => {
    expect(embeddingRequestSchema.parse({ input: "hello" }).input).toBe("hello");
    expect(embeddingRequestSchema.parse({ input: ["a", "b"] }).input).toEqual(["a", "b"]);
  });
});
