import { config as loadEnv } from "dotenv";
import { createChatCompletion, createChatCompletionStream } from "../src/lib/llm/chat";
import { chatRequestSchema } from "../src/lib/llm/types";

loadEnv({ path: ".env.local" });

const baseRequest = chatRequestSchema.parse({
  stream: false,
  mode: "balanced",
  messages: [{ role: "user", content: "Reply exactly API_OK" }],
  reasoningEffort: "low",
  temperature: 0,
  maxTokens: 32
});

const completion = await createChatCompletion(baseRequest);
const text = completion.choices[0]?.message?.content ?? "";

console.log(
  JSON.stringify(
    {
      kind: "chat",
      ok: text.trim() === "API_OK",
      model: completion.model,
      text,
      usage: completion.usage
    },
    null,
    2
  )
);

const streamRequest = chatRequestSchema.parse({
  ...baseRequest,
  stream: true,
  messages: [{ role: "user", content: "Count 1 to 3, one number per line." }],
  maxTokens: 64
});

const stream = await createChatCompletionStream(streamRequest);
let streamedText = "";

for await (const chunk of stream) {
  for (const choice of chunk.choices) {
    streamedText += choice.delta.content ?? "";
  }
  if (streamedText.includes("3")) {
    break;
  }
}

console.log(
  JSON.stringify(
    {
      kind: "stream",
      ok: streamedText.includes("1") && streamedText.includes("2") && streamedText.includes("3"),
      model: streamRequest.model ?? process.env.OPENAI_MODEL,
      text: streamedText
    },
    null,
    2
  )
);
