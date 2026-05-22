import { jsonError, jsonOk } from "@/lib/api/json";
import { chatWithLearningPlan } from "@/lib/llm/structured";
import { learningPlanAssistantRequestSchema } from "@/lib/llm/types";

export async function POST(request: Request) {
  try {
    const body = learningPlanAssistantRequestSchema.parse(await request.json());
    const result = await chatWithLearningPlan(body);

    return jsonOk(result);
  } catch (error) {
    return jsonError(error);
  }
}
