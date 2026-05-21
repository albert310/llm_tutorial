import OpenAI from "openai";
import { getLlmConfig } from "./config";

let cachedClient: OpenAI | undefined;

export function getOpenAIClient(): OpenAI {
  if (!cachedClient) {
    const config = getLlmConfig();
    cachedClient = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseUrl
    });
  }

  return cachedClient;
}

export function resetOpenAIClientForTests(): void {
  cachedClient = undefined;
}
