import { jsonError } from "@/lib/api/json";
import { streamChatWithLearningPlan } from "@/lib/llm/structured";
import { learningPlanAssistantRequestSchema } from "@/lib/llm/types";

export async function POST(request: Request) {
  try {
    const body = learningPlanAssistantRequestSchema.parse(await request.json());
    const stream = await streamChatWithLearningPlan(body);

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive"
      }
    });
  } catch (error) {
    return jsonError(error);
  }
}
