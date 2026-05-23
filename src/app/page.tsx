"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { LearningPlanResearchPreview } from "@/components/learning-plan-research-preview";
import { LearningPlanView } from "@/components/learning-plan-view";
import type {
  LearningPlan,
  LearningPlanAssistantResult,
  SavedLearningPlan
} from "@/lib/learning-plan/schema";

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

type PlanAssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type WorkspaceStage = "goal" | "intake" | "planning" | "workbench";

const FREE_ANSWER_OPTION_ID = "__free_answer__";

function createId() {
  return crypto.randomUUID();
}

function createAssistantWelcomeMessage(): PlanAssistantMessage {
  return {
    id: createId(),
    role: "assistant",
    content:
      "学习计划已经生成。你可以问我为什么这样安排，也可以直接告诉我你想怎么调整，我会同步更新左侧的学习计划。"
  };
}

function MessageContent({ message }: { message: PlanAssistantMessage }) {
  if (message.role === "user") {
    return <div className="user-text">{message.content}</div>;
  }

  return <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>;
}

function updateAssistantMessageContent(
  messages: PlanAssistantMessage[],
  assistantId: string,
  content: string
) {
  return messages.map((message) =>
    message.id === assistantId
      ? {
          ...message,
          content
        }
      : message
  );
}

function parseSseEventBlock(block: string): { data: string; event: string } | null {
  const lines = block.split("\n");
  let event = "message";
  const dataParts: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith(":")) {
      continue;
    }

    if (line.startsWith("event:")) {
      event = line.slice("event:".length).trim();
      continue;
    }

    if (line.startsWith("data:")) {
      dataParts.push(line.slice("data:".length).trim());
    }
  }

  if (dataParts.length === 0) {
    return null;
  }

  return {
    event,
    data: dataParts.join("\n")
  };
}

async function consumePlanAssistantStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: string, data: string) => void
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");

    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex >= 0) {
      const block = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);

      const parsed = parseSseEventBlock(block);
      if (parsed) {
        onEvent(parsed.event, parsed.data);
      }

      separatorIndex = buffer.indexOf("\n\n");
    }

    if (done) {
      break;
    }
  }

  if (buffer.trim()) {
    const parsed = parseSseEventBlock(buffer);
    if (parsed) {
      onEvent(parsed.event, parsed.data);
    }
  }
}

function getWorkspaceStage({
  hasIntake,
  learningPlan,
  learningPlanStatus
}: {
  hasIntake: boolean;
  learningPlan: LearningPlan | null;
  learningPlanStatus: LearningPlanStatus;
}): WorkspaceStage {
  if (learningPlanStatus === "ready" && learningPlan !== null) {
    return "workbench";
  }

  if (learningPlanStatus === "planning") {
    return "planning";
  }

  if (hasIntake) {
    return "intake";
  }

  return "goal";
}

export default function Home() {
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
  const [isFunctionRailOpen, setIsFunctionRailOpen] = useState(true);
  const [planAssistantMessages, setPlanAssistantMessages] = useState<PlanAssistantMessage[]>([]);
  const [planAssistantInput, setPlanAssistantInput] = useState("");
  const [isPlanAssistantSending, setIsPlanAssistantSending] = useState(false);
  const [planAssistantError, setPlanAssistantError] = useState("");
  const [isLearningPlanSaved, setIsLearningPlanSaved] = useState(false);
  const [isLearningPlanSaving, setIsLearningPlanSaving] = useState(false);
  const planAssistantScrollRef = useRef<HTMLDivElement>(null);
  const canSendPlanAssistantMessage =
    Boolean(planAssistantInput.trim()) && !isPlanAssistantSending && learningPlan !== null;

  useEffect(() => {
    planAssistantScrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [planAssistantMessages, isPlanAssistantSending]);

  useEffect(() => {
    async function loadSavedLearningPlan() {
      try {
        const response = await fetch("/api/learning-plan/saved");
        if (response.status === 404) {
          return;
        }

        if (!response.ok) {
          throw new Error(`已保存学习计划读取失败：${response.status}`);
        }

        const payload = (await response.json()) as {
          data?: SavedLearningPlan & { filePath: string };
        };
        if (!payload.data) {
          throw new Error("已保存学习计划为空。");
        }

        setLearningGoal(payload.data.goal);
        setLearningPlan(payload.data.plan);
        setLearningPlanStatus("ready");
        setIsLearningPlanSaved(true);
        initializePlanAssistant();
      } catch (error) {
        console.error("[saved-learning-plan-load-error]", error);
      }
    }

    void loadSavedLearningPlan();
  }, []);

  function resetPlanAssistant() {
    setPlanAssistantMessages([]);
    setPlanAssistantInput("");
    setPlanAssistantError("");
    setIsPlanAssistantSending(false);
  }

  function initializePlanAssistant() {
    setPlanAssistantMessages([createAssistantWelcomeMessage()]);
    setPlanAssistantInput("");
    setPlanAssistantError("");
    setIsPlanAssistantSending(false);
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
    setIsLearningPlanSaved(false);
    setIsLearningPlanSaving(false);
    resetPlanAssistant();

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
    } catch (error) {
      console.error(error);
      setIntakeAnswerError("学习目标分析失败，请稍后重试。");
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
    setIsIntakeAnswersSubmitting(true);
    setIntakeAnswerError("");
    setLearningPlanStatus("planning");
    setLearningPlan(null);
    setIsLearningPlanSaved(false);
    setIsLearningPlanSaving(false);
    resetPlanAssistant();

    try {
      const response = await fetch("/api/learning-goal/answers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          goal,
          answers
        })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(payload?.error?.message ?? `学习计划生成失败：${response.status}`);
      }

      const payload = (await response.json()) as { data?: LearningPlan };
      if (!payload.data) {
        throw new Error("学习计划结果为空。");
      }

      setLearningPlan(payload.data);
      setLearningPlanStatus("ready");
      setIsLearningPlanSaved(false);
      initializePlanAssistant();
    } catch (error) {
      console.error(error);
      setLearningPlanStatus("answering");
      setIntakeAnswerError("确认失败，请稍后重试。");
    } finally {
      setIsIntakeAnswersSubmitting(false);
    }
  }

  async function sendPlanAssistantMessage() {
    if (!learningPlan || !planAssistantInput.trim() || isPlanAssistantSending) {
      return;
    }

    const userMessage: PlanAssistantMessage = {
      id: createId(),
      role: "user",
      content: planAssistantInput.trim()
    };
    const assistantId = createId();
    const nextMessages = [...planAssistantMessages, userMessage];

    setPlanAssistantMessages([...nextMessages, { id: assistantId, role: "assistant", content: "" }]);
    setPlanAssistantInput("");
    setPlanAssistantError("");
    setIsPlanAssistantSending(true);

    try {
      const response = await fetch("/api/learning-plan/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          goal: learningGoal.trim(),
          plan: learningPlan,
          messages: nextMessages.map((message) => ({
            role: message.role,
            content: message.content
          }))
        })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(payload?.error?.message ?? `计划助手请求失败：${response.status}`);
      }

      if (!response.body) {
        throw new Error("计划助手流不可用。");
      }

      const streamState: {
        errorMessage: string;
        finalResult: LearningPlanAssistantResult | null;
      } = {
        errorMessage: "",
        finalResult: null
      };

      await consumePlanAssistantStream(response.body, (event, data) => {
        if (event === "plan.update") {
          const payload = JSON.parse(data) as { plan: LearningPlan };
          setLearningPlan(payload.plan);
          setIsLearningPlanSaved(false);
          setIsLearningPlanSaving(false);
          return;
        }

        if (event === "message.delta") {
          const payload = JSON.parse(data) as { delta: string; snapshot: string };
          setPlanAssistantMessages((current) =>
            updateAssistantMessageContent(current, assistantId, payload.snapshot)
          );
          return;
        }

        if (event === "result") {
          streamState.finalResult = JSON.parse(data) as LearningPlanAssistantResult;
          return;
        }

        if (event === "error") {
          const payload = JSON.parse(data) as { message?: string };
          streamState.errorMessage = payload.message ?? "计划助手请求失败。";
        }
      });

      if (streamState.errorMessage) {
        throw new Error(streamState.errorMessage);
      }

      if (!streamState.finalResult) {
        throw new Error("计划助手返回为空。");
      }

      const resolvedResult = streamState.finalResult;

      if (resolvedResult.updatedPlan) {
        setLearningPlan(resolvedResult.updatedPlan);
        setIsLearningPlanSaved(false);
        setIsLearningPlanSaving(false);
      }

      setPlanAssistantMessages((current) =>
        updateAssistantMessageContent(current, assistantId, resolvedResult.message)
      );
    } catch (error) {
      console.error(error);
      setPlanAssistantError(error instanceof Error ? error.message : "计划助手请求失败。");
      setPlanAssistantMessages((current) =>
        updateAssistantMessageContent(current, assistantId, "这次处理没有成功，请稍后重试。")
      );
    } finally {
      setIsPlanAssistantSending(false);
    }
  }

  function handlePlanAssistantSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendPlanAssistantMessage();
  }

  function handlePlanAssistantKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendPlanAssistantMessage();
    }
  }

  async function confirmLearningPlan() {
    if (!learningPlan || !learningGoal.trim()) {
      return;
    }

    const payload: SavedLearningPlan = {
      goal: learningGoal.trim(),
      plan: learningPlan,
      savedAt: new Date().toISOString()
    };

    setIsLearningPlanSaving(true);
    setPlanAssistantError("");

    try {
      const response = await fetch("/api/learning-plan/saved", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(body?.error?.message ?? `学习计划保存失败：${response.status}`);
      }

      setIsLearningPlanSaved(true);
    } catch (error) {
      console.error(error);
      setPlanAssistantError(error instanceof Error ? error.message : "学习计划保存失败。");
    } finally {
      setIsLearningPlanSaving(false);
    }
  }

  const showPlanWorkbench = learningPlanStatus === "ready" && learningPlan !== null;
  const workspaceStage = getWorkspaceStage({
    hasIntake: learningGoalIntake !== null,
    learningPlan,
    learningPlanStatus
  });

  return (
    <main className="chat-page">
      <div
        className={`chat-workspace stage-${workspaceStage} ${
          isFunctionRailOpen ? "" : "function-rail-closed"
        }`}
      >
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

        <section className="workspace-main" data-stage={workspaceStage}>
          {showPlanWorkbench ? (
            <section
              className="learning-plan-workbench stage-panel stage-panel-workbench"
              aria-label="学习计划工作区"
            >
              <section className="learning-plan-stage" aria-label="学习计划">
                <LearningPlanView
                  plan={learningPlan}
                  isSaved={isLearningPlanSaved}
                  isSaving={isLearningPlanSaving}
                  onConfirm={() => void confirmLearningPlan()}
                />
              </section>

              <section className="plan-assistant-shell" aria-label="计划助手对话">
                <header className="plan-assistant-header">
                  <div>
                    <h2>计划助手</h2>
                    <p>可以继续讨论，也可以直接要求修改学习计划。</p>
                  </div>
                </header>

                <div className="messages" aria-live="polite">
                  <div className="message-stack">
                    {planAssistantMessages.map((message) => (
                      <article className={`message ${message.role}`} key={message.id}>
                        <div className="bubble">
                          {message.content ? (
                            <MessageContent message={message} />
                          ) : (
                            <span className="thinking">
                              正在处理
                              <span className="thinking-dots" aria-hidden="true">
                                <i />
                                <i />
                                <i />
                              </span>
                            </span>
                          )}
                        </div>
                      </article>
                    ))}
                    <div ref={planAssistantScrollRef} />
                  </div>
                </div>

                <footer className="composer-wrap">
                  <form className="composer" onSubmit={handlePlanAssistantSubmit}>
                    <div className="plan-assistant-composer-row">
                      <textarea
                        className="composer-field"
                        value={planAssistantInput}
                        rows={1}
                        placeholder="问这个计划为什么这样安排，或直接说要怎么改"
                        onChange={(event) => setPlanAssistantInput(event.target.value)}
                        onKeyDown={handlePlanAssistantKeyDown}
                        disabled={isPlanAssistantSending}
                      />
                      <button
                        className="send-button"
                        type="submit"
                        disabled={!canSendPlanAssistantMessage}
                        title="发送"
                        aria-label="发送"
                      >
                        <ArrowRight size={20} />
                      </button>
                    </div>
                  </form>
                  {planAssistantError ? (
                    <div className="composer-meta error-text">{planAssistantError}</div>
                  ) : null}
                </footer>
              </section>
            </section>
          ) : learningGoalIntake && learningPlanStatus !== "answering" ? (
            <section
              className="learning-plan-stage stage-panel stage-panel-planning is-planning"
              aria-label="学习计划"
            >
              {learningPlanStatus === "planning" ? <LearningPlanResearchPreview /> : null}
            </section>
          ) : (
            <section
              className={`learning-goal-stage stage-panel ${
                learningGoalIntake ? "stage-panel-intake" : "stage-panel-goal"
              }`}
              aria-label="学习目标"
              key={workspaceStage}
            >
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
                    {intakeAnswerError ? (
                      <p className="learning-goal-inline-error">{intakeAnswerError}</p>
                    ) : null}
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
                                answer?.optionId === FREE_ANSWER_OPTION_ID ? answer.freeAnswer : ""
                              }
                              onFocus={() => selectIntakeOption(question.id, FREE_ANSWER_OPTION_ID)}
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
          )}
        </section>
      </div>
    </main>
  );
}
