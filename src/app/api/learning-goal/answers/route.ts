import { jsonError, jsonOk } from "@/lib/api/json";
import { generateLearningPlan } from "@/lib/llm/structured";
import { learningGoalIntakeAnswersRequestSchema } from "@/lib/llm/types";

export async function POST(request: Request) {
  try {
    const body = learningGoalIntakeAnswersRequestSchema.parse(await request.json());

    console.log("[learning-goal-intake-answers]");
    console.log(JSON.stringify(body.answers, null, 2));

    const plan = await generateLearningPlan(body);

    console.log("[learning-plan]");
    console.log(JSON.stringify(plan, null, 2));

    return jsonOk(plan);
  } catch (error) {
    console.error("[learning-plan-error]", error);
    return jsonError(error);
  }
}
