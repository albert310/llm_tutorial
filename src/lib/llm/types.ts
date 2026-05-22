import { z } from "zod";
import { learningPlanSchema } from "@/lib/learning-plan/schema";

export const reasoningEffortSchema = z.enum([
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh"
]);

export type ReasoningEffort = z.infer<typeof reasoningEffortSchema>;

export const modelModeSchema = z.enum(["fast", "balanced", "deep"]);

export type ModelMode = z.infer<typeof modelModeSchema>;

export const chatRoleSchema = z.enum(["system", "user", "assistant"]);

export const chatTextContentPartSchema = z.object({
  type: z.literal("text"),
  text: z.string().min(1)
});

export const chatImageContentPartSchema = z.object({
  type: z.literal("image_url"),
  image_url: z.object({
    url: z.string().min(1),
    detail: z.enum(["auto", "low", "high"]).optional()
  })
});

export const chatUserContentPartSchema = z.discriminatedUnion("type", [
  chatTextContentPartSchema,
  chatImageContentPartSchema
]);

const userChatMessageSchema = z.object({
  role: z.literal("user"),
  content: z.union([z.string().min(1), z.array(chatUserContentPartSchema).min(1)])
});

const assistantChatMessageSchema = z.object({
  role: z.literal("assistant"),
  content: z.string().min(1)
});

const systemChatMessageSchema = z.object({
  role: z.literal("system"),
  content: z.string().min(1)
});

export const chatMessageSchema = z.discriminatedUnion("role", [
  userChatMessageSchema,
  assistantChatMessageSchema,
  systemChatMessageSchema
]);

export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatRequestSchema = z.object({
  messages: z.array(chatMessageSchema).min(1),
  system: z.string().optional(),
  mode: modelModeSchema.default("balanced"),
  model: z.string().min(1).optional(),
  stream: z.boolean().default(true),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().max(8192).optional(),
  reasoningEffort: reasoningEffortSchema.optional(),
  userId: z.string().max(128).optional()
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const quizQuestionTypeSchema = z.enum([
  "single_choice",
  "multiple_choice",
  "short_answer"
]);

export const quizGenerateRequestSchema = z.object({
  topic: z.string().min(1),
  level: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  count: z.number().int().min(1).max(10).default(5),
  questionTypes: z.array(quizQuestionTypeSchema).min(1).default(["single_choice"]),
  language: z.enum(["zh", "en"]).default("zh"),
  mode: modelModeSchema.default("balanced")
});

export type QuizGenerateRequest = z.infer<typeof quizGenerateRequestSchema>;

export const learningGoalIntakeRequestSchema = z.object({
  goal: z.string().trim().min(1).max(500)
});

export type LearningGoalIntakeRequest = z.infer<typeof learningGoalIntakeRequestSchema>;

export const learningGoalIntakeAnswersRequestSchema = z.object({
  goal: z.string().trim().min(1).max(500),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        answer: z.discriminatedUnion("type", [
          z.object({
            type: z.literal("option"),
            optionId: z.string().min(1),
            label: z.string().min(1)
          }),
          z.object({
            type: z.literal("free_text"),
            text: z.string().trim().min(1).max(500)
          })
        ])
      })
    )
    .default([])
});

export type LearningGoalIntakeAnswersRequest = z.infer<
  typeof learningGoalIntakeAnswersRequestSchema
>;

export const learningPlanAssistantMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000)
});

export const learningPlanAssistantRequestSchema = z.object({
  goal: z.string().trim().min(1).max(500),
  plan: learningPlanSchema,
  messages: z.array(learningPlanAssistantMessageSchema).min(1).max(40)
});

export type LearningPlanAssistantRequest = z.infer<
  typeof learningPlanAssistantRequestSchema
>;

export const answerEvaluateRequestSchema = z.object({
  question: z.string().min(1),
  referenceAnswer: z.string().optional(),
  userAnswer: z.string().min(1),
  rubric: z.string().optional(),
  language: z.enum(["zh", "en"]).default("zh"),
  mode: modelModeSchema.default("balanced")
});

export type AnswerEvaluateRequest = z.infer<typeof answerEvaluateRequestSchema>;

export const embeddingRequestSchema = z.object({
  input: z.union([z.string().min(1), z.array(z.string().min(1)).min(1).max(128)]),
  model: z.string().min(1).optional()
});

export type EmbeddingRequest = z.infer<typeof embeddingRequestSchema>;
