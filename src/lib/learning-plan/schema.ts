import { z } from "zod";

export type LearningPlanNode = {
  id: string;
  title: string;
  learningGoal: string;
  children: LearningPlanNode[];
};

export const learningPlanNodeSchema: z.ZodType<LearningPlanNode> = z.lazy(() =>
  z.object({
    id: z.string(),
    title: z.string(),
    learningGoal: z.string(),
    children: z.array(learningPlanNodeSchema)
  })
);

export const learningPlanSchema = z.object({
  title: z.string(),
  summary: z.string(),
  parts: z.array(learningPlanNodeSchema).min(1)
});

export type LearningPlan = z.infer<typeof learningPlanSchema>;

export const savedLearningPlanSchema = z.object({
  goal: z.string().trim().min(1).max(500),
  plan: learningPlanSchema,
  savedAt: z.string().min(1)
});

export type SavedLearningPlan = z.infer<typeof savedLearningPlanSchema>;

export const learningPlanAssistantActionSchema = z.enum([
  "reply",
  "update_learning_plan"
]);

export const learningPlanAssistantResultSchema = z
  .object({
    action: learningPlanAssistantActionSchema,
    message: z.string(),
    updatedPlan: learningPlanSchema.nullable()
  })
  .superRefine((value, context) => {
    if (value.action === "update_learning_plan" && value.updatedPlan === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "updatedPlan is required when action is update_learning_plan.",
        path: ["updatedPlan"]
      });
    }

    if (value.action === "reply" && value.updatedPlan !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "updatedPlan must be null when action is reply.",
        path: ["updatedPlan"]
      });
    }
  });

export type LearningPlanAssistantResult = z.infer<
  typeof learningPlanAssistantResultSchema
>;
