import type OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { getModelPreset } from "./config";
import { getOpenAIClient } from "./client";
import type { ChatRequest } from "./types";

function buildMessages(request: ChatRequest): ChatCompletionMessageParam[] {
  const messages: ChatCompletionMessageParam[] = [];

  if (request.system) {
    messages.push({ role: "system", content: request.system });
  }

  for (const message of request.messages) {
    switch (message.role) {
      case "user":
        messages.push({ role: "user", content: message.content });
        break;
      case "assistant":
        messages.push({ role: "assistant", content: message.content });
        break;
      case "system":
        messages.push({ role: "system", content: message.content });
        break;
    }
  }

  return messages;
}

export function buildChatParams(request: ChatRequest) {
  const preset = getModelPreset(request.mode);

  return {
    model: request.model ?? preset.model,
    messages: buildMessages(request),
    temperature: request.temperature ?? preset.temperature,
    max_tokens: request.maxTokens ?? preset.maxTokens,
    reasoning_effort: request.reasoningEffort ?? preset.reasoningEffort,
    user: request.userId
  };
}

export async function createChatCompletion(request: ChatRequest, client: OpenAI = getOpenAIClient()) {
  return client.chat.completions.create({
    ...buildChatParams(request),
    stream: false
  });
}

export async function createChatCompletionStream(
  request: ChatRequest,
  client: OpenAI = getOpenAIClient()
) {
  return client.chat.completions.create({
    ...buildChatParams(request),
    stream: true
  });
}

export function openAIStreamToSse(stream: AsyncIterable<unknown>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of stream) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
        }
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (error) {
        controller.enqueue(
          encoder.encode(
            `event: error\ndata: ${JSON.stringify({
              message: error instanceof Error ? error.message : "Stream failed."
            })}\n\n`
          )
        );
        controller.close();
      }
    }
  });
}
