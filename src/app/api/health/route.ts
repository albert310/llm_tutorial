import { jsonOk } from "@/lib/api/json";
import { getLlmConfig } from "@/lib/llm/config";

export async function GET() {
  const config = getLlmConfig();

  return jsonOk({
    ok: true,
    provider: "openai-compatible",
    baseUrl: config.baseUrl,
    defaultModel: config.defaultModel,
    fastModel: config.fastModel,
    deepModel: config.deepModel,
    embeddingModel: config.embeddingModel
  });
}
