import { describe, expect, it } from "vitest";
import {
  learningPlanAssistantResultSchema,
  learningPlanSchema
} from "@/lib/learning-plan/schema";
import { StreamedJsonStringFieldExtractor } from "@/lib/llm/structured";
import { learningPlanAssistantRequestSchema } from "@/lib/llm/types";

const samplePlan = learningPlanSchema.parse({
  title: "React learning plan",
  summary: "Move from JSX basics to components and project practice.",
  parts: [
    {
      id: "part1",
      title: "React basics",
      learningGoal: "Understand JSX, components, and props.",
      children: []
    }
  ]
});

describe("learning plan assistant schemas", () => {
  it("accepts a valid assistant request payload", () => {
    const request = learningPlanAssistantRequestSchema.parse({
      goal: "Learn React systematically",
      plan: samplePlan,
      messages: [
        { role: "assistant", content: "The study plan is ready." },
        { role: "user", content: "Move project practice earlier." }
      ]
    });

    expect(request.plan.title).toBe("React learning plan");
    expect(request.messages).toHaveLength(2);
  });

  it("requires an updated plan when the assistant chooses plan update", () => {
    const parsed = learningPlanAssistantResultSchema.safeParse({
      action: "update_learning_plan",
      message: "I reordered the plan.",
      updatedPlan: null
    });

    expect(parsed.success).toBe(false);
  });

  it("rejects updated plans on plain replies", () => {
    const parsed = learningPlanAssistantResultSchema.safeParse({
      action: "reply",
      message: "This order builds the right foundation first.",
      updatedPlan: samplePlan
    });

    expect(parsed.success).toBe(false);
  });

  it("extracts streamed message content from JSON chunks", () => {
    const extractor = new StreamedJsonStringFieldExtractor("message");
    const first = extractor.push('{"action":"reply","message":"Hello, ');
    const second = extractor.push('I will explain first\\nand then suggest changes","updatedPlan":null}');

    expect(first.snapshot).toBe("Hello, ");
    expect(second.snapshot).toBe("Hello, I will explain first\nand then suggest changes");
    expect(second.isComplete).toBe(true);
  });
});
