import { jsonError, jsonOk } from "@/lib/api/json";
import { generateQuiz } from "@/lib/llm/structured";
import { quizGenerateRequestSchema } from "@/lib/llm/types";

export async function POST(request: Request) {
  try {
    const body = quizGenerateRequestSchema.parse(await request.json());
    return jsonOk(await generateQuiz(body));
  } catch (error) {
    return jsonError(error);
  }
}
