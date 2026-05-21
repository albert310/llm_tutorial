import { z } from "zod";
import { createChatCompletion } from "./chat";
import type { AnswerEvaluateRequest, QuizGenerateRequest } from "./types";

export const quizSchema = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["single_choice", "multiple_choice", "short_answer"]),
      prompt: z.string(),
      options: z.array(z.string()).optional(),
      answer: z.union([z.string(), z.array(z.string())]),
      explanation: z.string(),
      tags: z.array(z.string()).default([])
    })
  )
});

export type Quiz = z.infer<typeof quizSchema>;

export const answerEvaluationSchema = z.object({
  isCorrect: z.boolean(),
  score: z.number().min(0).max(100),
  feedback: z.string(),
  keyPoints: z.array(z.string()).default([]),
  missingPoints: z.array(z.string()).default([]),
  nextStep: z.string()
});

export type AnswerEvaluation = z.infer<typeof answerEvaluationSchema>;

function stripJsonFence(content: string): string {
  const trimmed = content.trim();
  if (!trimmed.startsWith("```")) {
    return trimmed;
  }

  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function parseJsonFromContent<T>(content: string, schema: z.ZodType<T>): T {
  const parsed = JSON.parse(stripJsonFence(content)) as unknown;
  return schema.parse(parsed);
}

export async function generateQuiz(request: QuizGenerateRequest): Promise<Quiz> {
  const languageInstruction =
    request.language === "zh" ? "请使用简体中文输出。" : "Use English for all user-facing text.";

  const response = await createChatCompletion({
    mode: request.mode,
    stream: false,
    reasoningEffort: request.mode === "deep" ? "high" : "low",
    temperature: 0.2,
    maxTokens: 2500,
    system:
      "You generate high-quality study quiz JSON. Return only valid JSON matching the requested schema. Do not wrap it in markdown.",
    messages: [
      {
        role: "user",
        content: [
          languageInstruction,
          `Topic: ${request.topic}`,
          `Learner level: ${request.level}`,
          `Question count: ${request.count}`,
          `Allowed question types: ${request.questionTypes.join(", ")}`,
          "Schema: { title: string, questions: [{ id: string, type: 'single_choice' | 'multiple_choice' | 'short_answer', prompt: string, options?: string[], answer: string | string[], explanation: string, tags: string[] }] }"
        ].join("\n")
      }
    ]
  });

  const content = response.choices[0]?.message?.content ?? "";
  return parseJsonFromContent(content, quizSchema);
}

export async function evaluateAnswer(request: AnswerEvaluateRequest): Promise<AnswerEvaluation> {
  const languageInstruction =
    request.language === "zh" ? "请使用简体中文输出。" : "Use English for all user-facing text.";

  const response = await createChatCompletion({
    mode: request.mode,
    stream: false,
    reasoningEffort: request.mode === "deep" ? "high" : "low",
    temperature: 0.1,
    maxTokens: 1600,
    system:
      "You grade a learner answer. Return only valid JSON. Be strict but helpful, and give the learner a concrete next step.",
    messages: [
      {
        role: "user",
        content: [
          languageInstruction,
          `Question: ${request.question}`,
          request.referenceAnswer ? `Reference answer: ${request.referenceAnswer}` : "",
          request.rubric ? `Rubric: ${request.rubric}` : "",
          `Learner answer: ${request.userAnswer}`,
          "Schema: { isCorrect: boolean, score: number 0-100, feedback: string, keyPoints: string[], missingPoints: string[], nextStep: string }"
        ]
          .filter(Boolean)
          .join("\n")
      }
    ]
  });

  const content = response.choices[0]?.message?.content ?? "";
  return parseJsonFromContent(content, answerEvaluationSchema);
}
