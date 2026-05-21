import { jsonError, jsonOk } from "@/lib/api/json";
import {
  createChatCompletion,
  createChatCompletionStream,
  openAIStreamToSse
} from "@/lib/llm/chat";
import { chatRequestSchema } from "@/lib/llm/types";

export async function POST(request: Request) {
  try {
    const body = chatRequestSchema.parse(await request.json());

    if (body.stream) {
      const stream = await createChatCompletionStream(body);
      return new Response(openAIStreamToSse(stream), {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive"
        }
      });
    }

    const completion = await createChatCompletion(body);
    return jsonOk({
      id: completion.id,
      model: completion.model,
      message: completion.choices[0]?.message ?? null,
      usage: completion.usage ?? null
    });
  } catch (error) {
    return jsonError(error);
  }
}
