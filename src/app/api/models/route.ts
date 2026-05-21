import { jsonError, jsonOk } from "@/lib/api/json";
import { getOpenAIClient } from "@/lib/llm/client";

export async function GET() {
  try {
    const models = await getOpenAIClient().models.list();
    return jsonOk(models.data);
  } catch (error) {
    return jsonError(error);
  }
}
