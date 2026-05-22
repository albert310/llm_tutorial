"use client";

import {
  ChangeEvent,
  ClipboardEvent,
  FormEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { ChevronLeft, ChevronRight, ImagePlus, Send, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

type ImageAttachment = {
  id: string;
  name: string;
  url: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  images?: ImageAttachment[];
};

type ChatContentPart =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "image_url";
      image_url: {
        url: string;
        detail: "low";
      };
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

function isImageFile(file: File) {
  return file.type.startsWith("image/");
}

function getClipboardImages(event: ClipboardEvent<HTMLTextAreaElement>) {
  const clipboardFiles = Array.from(event.clipboardData.files).filter(isImageFile);
  if (clipboardFiles.length > 0) {
    return clipboardFiles;
  }

  return Array.from(event.clipboardData.items)
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null && isImageFile(file));
}

function readImageFile(file: File) {
  return new Promise<ImageAttachment>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Image file could not be read."));
        return;
      }

      resolve({
        id: createId(),
        name: file.name || "pasted-image",
        url: reader.result
      });
    });
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Image read failed.")));
    reader.readAsDataURL(file);
  });
}

function toApiMessages(messages: ChatMessage[]) {
  return messages.map((message) => {
    const images = message.images ?? [];

    if (message.role !== "user" || images.length === 0) {
      return {
        role: message.role,
        content: message.content
      };
    }

    const content: ChatContentPart[] = [];
    if (message.content) {
      content.push({ type: "text", text: message.content });
    }

    content.push(
      ...images.map((image) => ({
        type: "image_url" as const,
        image_url: {
          url: image.url,
          detail: "low" as const
        }
      }))
    );

    return {
      role: message.role,
      content
    };
  });
}

function MessageContent({ message }: { message: ChatMessage }) {
  const normalizedContent = useMemo(
    () => normalizeMathDelimiters(message.content),
    [message.content]
  );

  if (message.role === "user") {
    return (
      <div className="user-content">
        {message.images?.length ? (
          <div className="message-images">
            {message.images.map((image) => (
              <img alt={image.name} key={image.id} src={image.url} />
            ))}
          </div>
        ) : null}
        {message.content ? <div className="user-text">{message.content}</div> : null}
      </div>
    );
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
  const [pendingImages, setPendingImages] = useState<ImageAttachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isFunctionRailOpen, setIsFunctionRailOpen] = useState(true);
  const [error, setError] = useState("");
  const imageInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canSend = Boolean(input.trim() || pendingImages.length) && !isStreaming;

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  async function queueImages(files: File[]) {
    if (files.length === 0 || isStreaming) {
      return;
    }

    try {
      const images = await Promise.all(files.filter(isImageFile).map(readImageFile));
      if (images.length === 0) {
        return;
      }

      setPendingImages((current) => [...current, ...images]);
      setError("");
    } catch {
      setError("图片读取失败，请重新选择。");
    }
  }

  async function sendMessage(prompt?: string) {
    const content = (prompt ?? input).trim();
    const images = pendingImages;
    if ((!content && images.length === 0) || isStreaming) {
      return;
    }

    const userMessage: ChatMessage = {
      id: createId(),
      role: "user",
      content,
      images
    };
    const assistantId = createId();

    setMessages((current) => [
      ...current,
      userMessage,
      { id: assistantId, role: "assistant", content: "" }
    ]);
    setInput("");
    setPendingImages([]);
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
          messages: toApiMessages([...messages, userMessage])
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

  function handleImageInputChange(event: ChangeEvent<HTMLInputElement>) {
    void queueImages(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const images = getClipboardImages(event);
    if (images.length === 0) {
      return;
    }

    event.preventDefault();
    void queueImages(images);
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
      <div className={`chat-workspace ${isFunctionRailOpen ? "" : "function-rail-closed"}`}>
        <aside className="function-rail" aria-label="功能栏">
          <button
            className="function-rail-toggle"
            type="button"
            onClick={() => setIsFunctionRailOpen((current) => !current)}
            title={isFunctionRailOpen ? "收起功能栏" : "展开功能栏"}
            aria-label={isFunctionRailOpen ? "收起功能栏" : "展开功能栏"}
            aria-expanded={isFunctionRailOpen}
          >
            {isFunctionRailOpen ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
          </button>
          <div className="function-rail-body" />
        </aside>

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
                      {message.content || message.images?.length ? (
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
              {pendingImages.length ? (
                <div className="composer-images" aria-label="待发送图片">
                  {pendingImages.map((image) => (
                    <div className="composer-image" key={image.id}>
                      <img alt={image.name} src={image.url} />
                      <button
                        type="button"
                        onClick={() =>
                          setPendingImages((current) =>
                            current.filter((candidate) => candidate.id !== image.id)
                          )
                        }
                        title="移除图片"
                        aria-label={`移除 ${image.name}`}
                        disabled={isStreaming}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="composer-row">
                <input
                  ref={imageInputRef}
                  className="image-input"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImageInputChange}
                  disabled={isStreaming}
                />
                <button
                  className="image-button"
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={isStreaming}
                  title="添加图片"
                  aria-label="添加图片"
                >
                  <ImagePlus size={20} />
                </button>
                <textarea
                  className="composer-field"
                  value={input}
                  rows={1}
                  placeholder="输入问题，支持粘贴一张或多张图片"
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  disabled={isStreaming}
                />
                <button
                  className="send-button"
                  type="submit"
                  disabled={!canSend}
                  title="发送"
                  aria-label="发送"
                >
                  <Send size={20} />
                </button>
              </div>
            </form>
            {error ? <div className="composer-meta error-text">{error}</div> : null}
          </footer>
        </section>
      </div>
    </main>
  );
}
