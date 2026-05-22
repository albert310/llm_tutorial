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
import { ArrowRight, ChevronLeft, ChevronRight, ImagePlus, Send, X } from "lucide-react";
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

type LearningIntakeOption = {
  id: string;
  label: string;
};

type LearningIntakeQuestion = {
  id: string;
  label: string;
  question: string;
  options: LearningIntakeOption[];
};

type LearningGoalIntake = {
  canPlanDirectly: boolean;
  prerequisiteChecks: LearningIntakeQuestion[];
  clarificationChecks: LearningIntakeQuestion[];
  learningGoal:
    | {
        topic: string;
        question: string;
        options: LearningIntakeOption[];
      }
    | null;
};

type LearningIntakeAnswer = {
  optionId: string;
  freeAnswer: string;
};

type LoggedLearningIntakeAnswer = {
  questionId: string;
  answer:
    | {
        type: "option";
        optionId: string;
        label: string;
      }
    | {
        type: "free_text";
        text: string;
      };
};

type LearningPlanStatus = "answering" | "planning" | "ready";

type LearningPlanNode = {
  id: string;
  title: string;
  learningGoal: string;
  children: LearningPlanNode[];
};

type LearningPlan = {
  title: string;
  summary: string;
  parts: LearningPlanNode[];
};

const FREE_ANSWER_OPTION_ID = "__free_answer__";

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

function learningPlanNodesToMarkdown(
  nodes: LearningPlanNode[],
  parentNumbers: number[] = []
): string[] {
  return nodes.flatMap((node, index) => {
    const numbers = [...parentNumbers, index + 1];
    const label = `${numbers.join(".")} ${node.title}`;
    const line = parentNumbers.length === 0 ? `**${label}**` : label;

    return [
      `${"&emsp;".repeat(parentNumbers.length)}${line}`,
      ...learningPlanNodesToMarkdown(node.children, numbers)
    ];
  });
}

function learningPlanToMarkdown(plan: LearningPlan): string {
  return [
    `## ${plan.title}`,
    plan.summary,
    learningPlanNodesToMarkdown(plan.parts).join("  \n")
  ].join("\n\n");
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [learningGoal, setLearningGoal] = useState("");
  const [isLearningGoalSubmitting, setIsLearningGoalSubmitting] = useState(false);
  const [learningGoalIntake, setLearningGoalIntake] = useState<LearningGoalIntake | null>(null);
  const [learningIntakeAnswers, setLearningIntakeAnswers] = useState<
    Record<string, LearningIntakeAnswer>
  >({});
  const [missingIntakeQuestionIds, setMissingIntakeQuestionIds] = useState<string[]>([]);
  const [intakeAnswerError, setIntakeAnswerError] = useState("");
  const [isIntakeAnswersSubmitting, setIsIntakeAnswersSubmitting] = useState(false);
  const [learningPlanStatus, setLearningPlanStatus] =
    useState<LearningPlanStatus>("answering");
  const [learningPlan, setLearningPlan] = useState<LearningPlan | null>(null);
  const [pendingImages, setPendingImages] = useState<ImageAttachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isFunctionRailOpen, setIsFunctionRailOpen] = useState(true);
  const [error, setError] = useState("");
  const imageInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canSend = Boolean(input.trim() || pendingImages.length) && !isStreaming;
  const isChatEnabled = false;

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

  async function handleLearningGoalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const goal = learningGoal.trim();
    if (!goal || isLearningGoalSubmitting) {
      return;
    }

    setIsLearningGoalSubmitting(true);
    setLearningGoalIntake(null);
    setLearningIntakeAnswers({});
    setMissingIntakeQuestionIds([]);
    setIntakeAnswerError("");
    setLearningPlanStatus("answering");
    setLearningPlan(null);

    try {
      const response = await fetch("/api/learning-goal/intake", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ goal })
      });

      if (!response.ok) {
        throw new Error(`学习目标分析失败：${response.status}`);
      }

      const payload = (await response.json()) as { data?: LearningGoalIntake };
      if (!payload.data) {
        throw new Error("学习目标分析结果为空。");
      }

      setLearningGoalIntake(payload.data);
      if (
        payload.data.canPlanDirectly ||
        (payload.data.prerequisiteChecks.length === 0 &&
          payload.data.clarificationChecks.length === 0 &&
          !payload.data.learningGoal)
      ) {
        void startLearningPlan(goal, []);
      }
    } catch (caught) {
      console.error(caught);
    } finally {
      setIsLearningGoalSubmitting(false);
    }
  }

  function selectIntakeOption(questionId: string, optionId: string) {
    setLearningIntakeAnswers((current) => ({
      ...current,
      [questionId]: {
        optionId,
        freeAnswer: current[questionId]?.freeAnswer ?? ""
      }
    }));
    setMissingIntakeQuestionIds((current) =>
      current.filter((candidate) => candidate !== questionId)
    );
    setIntakeAnswerError("");
  }

  function updateFreeIntakeAnswer(questionId: string, freeAnswer: string) {
    setLearningIntakeAnswers((current) => ({
      ...current,
      [questionId]: {
        optionId: FREE_ANSWER_OPTION_ID,
        freeAnswer
      }
    }));
    if (freeAnswer.trim()) {
      setMissingIntakeQuestionIds((current) =>
        current.filter((candidate) => candidate !== questionId)
      );
      setIntakeAnswerError("");
    }
  }

  const intakeQuestions = learningGoalIntake
    ? [
        ...learningGoalIntake.prerequisiteChecks,
        ...learningGoalIntake.clarificationChecks,
        ...(learningGoalIntake.learningGoal
          ? [
              {
                id: "learning-goal-depth",
                label: learningGoalIntake.learningGoal.topic,
                question: learningGoalIntake.learningGoal.question,
                options: learningGoalIntake.learningGoal.options
              }
            ]
          : [])
      ]
    : [];

  function buildLoggedIntakeAnswers() {
    return intakeQuestions.map<LoggedLearningIntakeAnswer | null>((question) => {
      const answer = learningIntakeAnswers[question.id];
      if (!answer) {
        return null;
      }

      if (answer.optionId === FREE_ANSWER_OPTION_ID) {
        const text = answer.freeAnswer.trim();
        if (!text) {
          return null;
        }

        return {
          questionId: question.id,
          answer: {
            type: "free_text",
            text
          }
        };
      }

      const option = question.options.find((candidate) => candidate.id === answer.optionId);
      if (!option) {
        return null;
      }

      return {
        questionId: question.id,
        answer: {
          type: "option",
          optionId: option.id,
          label: option.label
        }
      };
    });
  }

  async function confirmIntakeAnswers() {
    if (isIntakeAnswersSubmitting) {
      return;
    }

    const answers = buildLoggedIntakeAnswers();
    const missingQuestionIds = intakeQuestions
      .filter((_, index) => answers[index] === null)
      .map((question) => question.id);

    if (missingQuestionIds.length > 0) {
      setMissingIntakeQuestionIds(missingQuestionIds);
      setIntakeAnswerError("还有题目未回答，请完成后再确认。");
      return;
    }

    await startLearningPlan(
      learningGoal.trim(),
      answers.filter((answer): answer is LoggedLearningIntakeAnswer => answer !== null)
    );
  }

  async function startLearningPlan(goal: string, answers: LoggedLearningIntakeAnswer[]) {
    const body = {
      goal,
      answers
    };
    setIsIntakeAnswersSubmitting(true);
    setIntakeAnswerError("");
    setLearningPlanStatus("planning");
    setLearningPlan(null);

    try {
      const response = await fetch("/api/learning-goal/answers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(payload?.error?.message ?? `学习选择记录失败：${response.status}`);
      }

      const payload = (await response.json()) as { data?: LearningPlan };
      if (!payload.data) {
        throw new Error("学习计划结果为空。");
      }

      setLearningPlan(payload.data);
      setLearningPlanStatus("ready");
    } catch (caught) {
      console.error(caught);
      setLearningPlanStatus("answering");
      setIntakeAnswerError("确认失败，请稍后重试。");
    } finally {
      setIsIntakeAnswersSubmitting(false);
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

        {!isChatEnabled && learningGoalIntake && learningPlanStatus !== "answering" ? (
          <section className="learning-plan-stage" aria-label="学习计划">
            {learningPlanStatus === "planning" ? (
              <div className="learning-plan-research" aria-label="正在规划学习计划" role="status">
                <div className="learning-plan-research-card" aria-hidden="true">
                  <div className="learning-plan-research-label">
                    <span>正在生成学习计划</span>
                    <span className="learning-plan-thinking-dots">
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                  <div className="learning-plan-research-body">
                    <div className="learning-plan-research-lines">
                      {Array.from({ length: 34 }, (_, index) => (
                        <span
                          key={index}
                          style={{ animationDelay: `${index * -0.25}s` }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : learningPlan ? (
              <article className="learning-plan-card">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {learningPlanToMarkdown(learningPlan)}
                </ReactMarkdown>
              </article>
            ) : null}
          </section>
        ) : !isChatEnabled ? (
          <section className="learning-goal-stage" aria-label="学习目标">
            <div className="learning-goal-dialog">
              {!learningGoalIntake ? (
                <>
                  <h1>你想学习什么？</h1>
                  <form className="learning-goal-form" onSubmit={handleLearningGoalSubmit}>
                    <div
                      className={`learning-goal-row ${
                        isLearningGoalSubmitting ? "is-thinking" : ""
                      }`}
                    >
                      <input
                        className="learning-goal-field"
                        value={learningGoal}
                        onChange={(event) => setLearningGoal(event.target.value)}
                        placeholder="描述你的学习目标"
                        aria-label="学习目标"
                        disabled={isLearningGoalSubmitting}
                        autoFocus
                      />
                      <button
                        className="learning-goal-submit"
                        type="submit"
                        title="继续"
                        aria-label="继续"
                        disabled={!learningGoal.trim() || isLearningGoalSubmitting}
                      >
                        {isLearningGoalSubmitting ? (
                          <span className="learning-goal-thinking-dots" aria-hidden="true">
                            <i />
                            <i />
                            <i />
                          </span>
                        ) : (
                          <ArrowRight size={20} />
                        )}
                      </button>
                    </div>
                  </form>
                </>
              ) : learningPlanStatus === "answering" ? (
                <section className="learning-intake-panel" aria-label="学习需求选择题">
                  {intakeQuestions.map((question, index) => {
                    const answer = learningIntakeAnswers[question.id];

                    return (
                      <fieldset
                        className={`learning-intake-question ${
                          missingIntakeQuestionIds.includes(question.id) ? "is-missing" : ""
                        }`}
                        key={question.id}
                      >
                        <legend>
                          <span>{index + 1}</span>
                          {question.question}
                        </legend>
                        <div className="learning-intake-options">
                          {question.options.map((option) => (
                            <label className="learning-intake-option" key={option.id}>
                              <input
                                type="radio"
                                name={question.id}
                                checked={answer?.optionId === option.id}
                                onChange={() => selectIntakeOption(question.id, option.id)}
                              />
                              <span>{option.label}</span>
                            </label>
                          ))}
                          <input
                            className={`learning-intake-free-answer ${
                              answer?.optionId === FREE_ANSWER_OPTION_ID ? "is-selected" : ""
                            }`}
                            value={
                              answer?.optionId === FREE_ANSWER_OPTION_ID
                                ? answer.freeAnswer
                                : ""
                            }
                            onFocus={() =>
                              selectIntakeOption(question.id, FREE_ANSWER_OPTION_ID)
                            }
                            onChange={(event) =>
                              updateFreeIntakeAnswer(question.id, event.target.value)
                            }
                            placeholder="其他"
                            aria-label={`${question.label}其他回答`}
                          />
                        </div>
                      </fieldset>
                    );
                  })}
                  <footer className="learning-intake-actions">
                    {intakeAnswerError ? (
                      <p className="learning-intake-error">{intakeAnswerError}</p>
                    ) : null}
                    <button
                      className="learning-intake-confirm"
                      type="button"
                      onClick={() => void confirmIntakeAnswers()}
                      disabled={isIntakeAnswersSubmitting}
                    >
                      确认
                    </button>
                  </footer>
                </section>
              ) : null}
            </div>
          </section>
        ) : (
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
        )}
      </div>
    </main>
  );
}
