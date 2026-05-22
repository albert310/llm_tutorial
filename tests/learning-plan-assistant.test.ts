import { describe, expect, it } from "vitest";
import {
  learningPlanAssistantResultSchema,
  learningPlanSchema
} from "@/lib/learning-plan/schema";
import { learningPlanAssistantRequestSchema } from "@/lib/llm/types";

const samplePlan = learningPlanSchema.parse({
  title: "React 学习计划",
  summary: "从基础语法推进到组件、状态管理和项目实践。",
  parts: [
    {
      id: "part1",
      title: "React 基础",
      learningGoal: "理解 JSX、组件和 props 的基本用法。",
      children: []
    }
  ]
});

describe("learning plan assistant schemas", () => {
  it("accepts a valid assistant request payload", () => {
    const request = learningPlanAssistantRequestSchema.parse({
      goal: "系统学习 React",
      plan: samplePlan,
      messages: [
        { role: "assistant", content: "学习计划已经生成。" },
        { role: "user", content: "把项目实践提前一点。" }
      ]
    });

    expect(request.plan.title).toBe("React 学习计划");
    expect(request.messages).toHaveLength(2);
  });

  it("requires an updated plan when the assistant chooses plan update", () => {
    const parsed = learningPlanAssistantResultSchema.safeParse({
      action: "update_learning_plan",
      message: "我已经调整顺序。",
      updatedPlan: null
    });

    expect(parsed.success).toBe(false);
  });

  it("rejects updated plans on plain replies", () => {
    const parsed = learningPlanAssistantResultSchema.safeParse({
      action: "reply",
      message: "这样安排是因为先打基础再做项目。",
      updatedPlan: samplePlan
    });

    expect(parsed.success).toBe(false);
  });
});
