import { jsonError, jsonOk } from "@/lib/api/json";
import { evaluateAnswer } from "@/lib/llm/structured";
import { answerEvaluateRequestSchema } from "@/lib/llm/types";

export async function POST(request: Request) {
  try {
    const body = answerEvaluateRequestSchema.parse(await request.json());
    return jsonOk(await evaluateAnswer(body));
  } catch (error) {
    return jsonError(error);
  }
}
