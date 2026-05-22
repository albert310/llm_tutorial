import { describe, expect, it } from "vitest";
import {
  answerEvaluateRequestSchema,
  embeddingRequestSchema,
  learningGoalIntakeAnswersRequestSchema,
  learningGoalIntakeRequestSchema,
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

  it("trims learning goals before intake analysis", () => {
    expect(learningGoalIntakeRequestSchema.parse({ goal: "  学习量子力学  " }).goal).toBe(
      "学习量子力学"
    );
  });

  it("accepts selected and free-text intake answers", () => {
    expect(
      learningGoalIntakeAnswersRequestSchema.parse({
        goal: "学习量子力学",
        answers: [
          {
            questionId: "calculus",
            answer: { type: "option", optionId: "comfortable", label: "能熟练使用" }
          },
          {
            questionId: "goal-depth",
            answer: { type: "free_text", text: "想读懂研究论文" }
          }
        ]
      }).answers
    ).toHaveLength(2);
  });

  it("accepts direct learning plan requests without intake answers", () => {
    expect(
      learningGoalIntakeAnswersRequestSchema.parse({
        goal: "我已经说明了主题、基础和目标深度。"
      }).answers
    ).toEqual([]);
  });
});
