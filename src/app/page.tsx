"use client";

import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Send } from "lucide-react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

function createId() {
  return crypto.randomUUID();
}

function extractDelta(line: string) {
  if (!line.startsWith("data: ")) {
    return "";
  }

  const payload = line.slice(6).trim();
  if (!payload || payload === "[DONE]") {
    return "";
  }

  try {
    const chunk = JSON.parse(payload) as {
      choices?: Array<{ delta?: { content?: string } }>;
    };
    return chunk.choices?.map((choice) => choice.delta?.content ?? "").join("") ?? "";
  } catch {
    return "";
  }
}

function normalizeMathDelimiters(content: string) {
  return content
    .replace(/\\\[((?:.|\n)*?)\\\]/g, (_, math: string) => `\n\n$$\n${math.trim()}\n$$\n\n`)
    .replace(/\\\(((?:.|\n)*?)\\\)/g, (_, math: string) => `$${math.trim()}$`);
}

function MessageContent({ message }: { message: ChatMessage }) {
  const normalizedContent = useMemo(
    () => normalizeMathDelimiters(message.content),
    [message.content]
  );

  if (message.role === "user") {
    return <>{message.content}</>;
  }

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[[rehypeKatex, { output: "html", strict: false, throwOnError: false }]]}
    >
      {normalizedContent}
    </ReactMarkdown>
  );
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  async function sendMessage(prompt?: string) {
    const content = (prompt ?? input).trim();
    if (!content || isStreaming) {
      return;
    }

    const userMessage: ChatMessage = {
      id: createId(),
      role: "user",
      content
    };
    const assistantId = createId();

    setMessages((current) => [
      ...current,
      userMessage,
      { id: assistantId, role: "assistant", content: "" }
    ]);
    setInput("");
    setError("");
    setIsStreaming(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          stream: true,
          mode: "balanced",
          reasoningEffort: "low",
          temperature: 0.3,
          messages: [...messages, userMessage].map((message) => ({
            role: message.role,
            content: message.content
          }))
        })
      });

      if (!response.ok || !response.body) {
        throw new Error(`请求失败：${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const delta = extractDelta(line);
          if (!delta) {
            continue;
          }
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId
                ? { ...message, content: message.content + delta }
                : message
            )
          );
        }
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "请求失败，请稍后重试。";
      setError(message);
      setMessages((current) =>
        current.map((item) =>
          item.id === assistantId && !item.content
            ? { ...item, content: "这次请求没有成功，请稍后再试。" }
            : item
        )
      );
    } finally {
      setIsStreaming(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  return (
    <main className="chat-page">
      <section className="chat-shell" aria-label="LLM 对话">
        <div className="messages" aria-live="polite">
          <div className="message-stack">
            {messages.length === 0 ? (
              <div className="empty-state">
                <div className="empty-copy">
                  <p>开始对话</p>
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <article className={`message ${message.role}`} key={message.id}>
                  <div className="bubble">
                    {message.content ? (
                      <MessageContent message={message} />
                    ) : (
                      <span className="thinking">
                        正在思考
                        <span className="thinking-dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                      </span>
                    )}
                  </div>
                </article>
              ))
            )}
            <div ref={scrollRef} />
          </div>
        </div>

        <footer className="composer-wrap">
          <form className="composer" onSubmit={handleSubmit}>
            <textarea
              className="composer-field"
              value={input}
              rows={1}
              placeholder="输入你的问题，Enter 发送，Shift + Enter 换行"
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isStreaming}
            />
            <button
              className="send-button"
              type="submit"
              disabled={!input.trim() || isStreaming}
              title="发送"
              aria-label="发送"
            >
              <Send size={20} />
            </button>
          </form>
          {error ? <div className="composer-meta error-text">{error}</div> : null}
        </footer>
      </section>
    </main>
  );
}
