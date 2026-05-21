import type OpenAI from "openai";
import { getLlmConfig } from "./config";
import { getOpenAIClient } from "./client";
import type { EmbeddingRequest } from "./types";

export async function createEmbedding(
  request: EmbeddingRequest,
  client: OpenAI = getOpenAIClient()
) {
  const config = getLlmConfig();

  return client.embeddings.create({
    model: request.model ?? config.embeddingModel,
    input: request.input
  });
}
