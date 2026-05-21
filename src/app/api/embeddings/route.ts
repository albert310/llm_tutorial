import { jsonError, jsonOk } from "@/lib/api/json";
import { createEmbedding } from "@/lib/llm/embeddings";
import { embeddingRequestSchema } from "@/lib/llm/types";

export async function POST(request: Request) {
  try {
    const body = embeddingRequestSchema.parse(await request.json());
    const embedding = await createEmbedding(body);
    return jsonOk({
      model: embedding.model,
      usage: embedding.usage,
      data: embedding.data.map((item) => ({
        index: item.index,
        embedding: item.embedding
      }))
    });
  } catch (error) {
    return jsonError(error);
  }
}
