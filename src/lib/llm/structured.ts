import { z } from "zod";
import {
  learningPlanAssistantResultSchema,
  learningPlanSchema,
  type LearningPlan,
  type LearningPlanAssistantResult
} from "@/lib/learning-plan/schema";
import { createChatCompletion } from "./chat";
import { getOpenAIClient } from "./client";
import type {
  AnswerEvaluateRequest,
  LearningPlanAssistantRequest,
  LearningGoalIntakeAnswersRequest,
  LearningGoalIntakeRequest,
  QuizGenerateRequest
} from "./types";

type StreamedJsonStringFieldUpdate = {
  delta: string;
  isComplete: boolean;
  snapshot: string;
};

export class StreamedJsonStringFieldExtractor {
  private readonly fieldName: string;
  private readonly fieldPattern: RegExp;
  private hasStarted = false;
  private isComplete = false;
  private isEscaped = false;
  private pendingUnicodeDigits = 0;
  private pendingUnicodeValue = "";
  private searchBuffer = "";
  private snapshot = "";

  constructor(fieldName: string) {
    this.fieldName = fieldName;
    this.fieldPattern = new RegExp(`"${fieldName}"\\s*:\\s*"`);
  }

  push(chunk: string): StreamedJsonStringFieldUpdate {
    if (this.isComplete || !chunk) {
      return {
        delta: "",
        isComplete: this.isComplete,
        snapshot: this.snapshot
      };
    }

    let nextChunk = chunk;
    if (!this.hasStarted) {
      this.searchBuffer += chunk;
      const match = this.fieldPattern.exec(this.searchBuffer);

      if (!match) {
        this.searchBuffer = this.searchBuffer.slice(Math.max(0, this.searchBuffer.length - 64));
        return {
          delta: "",
          isComplete: false,
          snapshot: this.snapshot
        };
      }

      this.hasStarted = true;
      nextChunk = this.searchBuffer.slice(match.index + match[0].length);
      this.searchBuffer = "";
    }

    let delta = "";

    for (const character of nextChunk) {
      if (this.pendingUnicodeDigits > 0) {
        this.pendingUnicodeValue += character;
        this.pendingUnicodeDigits -= 1;

        if (this.pendingUnicodeDigits === 0) {
          const decoded = String.fromCharCode(parseInt(this.pendingUnicodeValue, 16));
          delta += decoded;
          this.snapshot += decoded;
          this.pendingUnicodeValue = "";
        }
        continue;
      }

      if (this.isEscaped) {
        this.isEscaped = false;

        switch (character) {
          case '"':
          case "\\":
          case "/":
            delta += character;
            this.snapshot += character;
            break;
          case "b":
            delta += "\b";
            this.snapshot += "\b";
            break;
          case "f":
            delta += "\f";
            this.snapshot += "\f";
            break;
          case "n":
            delta += "\n";
            this.snapshot += "\n";
            break;
          case "r":
            delta += "\r";
            this.snapshot += "\r";
            break;
          case "t":
            delta += "\t";
            this.snapshot += "\t";
            break;
          case "u":
            this.pendingUnicodeDigits = 4;
            this.pendingUnicodeValue = "";
            break;
          default:
            throw new Error(
              `Invalid JSON escape sequence in streamed field "${this.fieldName}".`
            );
        }
        continue;
      }

      if (character === "\\") {
        this.isEscaped = true;
        continue;
      }

      if (character === '"') {
        this.isComplete = true;
        break;
      }

      delta += character;
      this.snapshot += character;
    }

    return {
      delta,
      isComplete: this.isComplete,
      snapshot: this.snapshot
    };
  }
}

function createSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function chunkAssistantMessage(message: string): string[] {
  const chunks: string[] = [];
  let current = "";

  for (const character of message) {
    current += character;

    const shouldFlushForPunctuation = /[，。！？；：,.!?;:\n]/.test(character);
    const shouldFlushForLength = current.length >= 22;

    if (shouldFlushForPunctuation || shouldFlushForLength) {
      chunks.push(current);
      current = "";
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks.length > 0 ? chunks : [message];
}

export const quizSchema = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["single_choice", "multiple_choice", "short_answer"]),
      prompt: z.string(),
      options: z.array(z.string()).optional(),
      answer: z.union([z.string(), z.array(z.string())]),
      explanation: z.string(),
      tags: z.array(z.string()).default([])
    })
  )
});

export type Quiz = z.infer<typeof quizSchema>;

export const answerEvaluationSchema = z.object({
  isCorrect: z.boolean(),
  score: z.number().min(0).max(100),
  feedback: z.string(),
  keyPoints: z.array(z.string()).default([]),
  missingPoints: z.array(z.string()).default([]),
  nextStep: z.string()
});

export type AnswerEvaluation = z.infer<typeof answerEvaluationSchema>;

const intakeOptionSchema = z.object({
  id: z.string(),
  label: z.string()
});

export const learningGoalIntakeSchema = z.object({
  canPlanDirectly: z.boolean(),
  prerequisiteChecks: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      question: z.string(),
      options: z.array(intakeOptionSchema).min(2)
    })
  ),
  clarificationChecks: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      question: z.string(),
      options: z.array(intakeOptionSchema).min(2)
    })
  ),
  learningGoal: z.object({
    topic: z.string(),
    question: z.string(),
    options: z.array(intakeOptionSchema).min(2)
  }).nullable()
});

export type LearningGoalIntake = z.infer<typeof learningGoalIntakeSchema>;

const learningGoalIntakeResponseFormat = {
  type: "json_schema",
  json_schema: {
    name: "learning_goal_intake",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        canPlanDirectly: { type: "boolean" },
        prerequisiteChecks: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string" },
              label: { type: "string" },
              question: { type: "string" },
              options: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    id: { type: "string" },
                    label: { type: "string" }
                  },
                  required: ["id", "label"]
                }
              }
            },
            required: ["id", "label", "question", "options"]
          }
        },
        clarificationChecks: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string" },
              label: { type: "string" },
              question: { type: "string" },
              options: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    id: { type: "string" },
                    label: { type: "string" }
                  },
                  required: ["id", "label"]
                }
              }
            },
            required: ["id", "label", "question", "options"]
          }
        },
        learningGoal: {
          anyOf: [
            {
              type: "object",
              additionalProperties: false,
              properties: {
                topic: { type: "string" },
                question: { type: "string" },
                options: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      id: { type: "string" },
                      label: { type: "string" }
                    },
                    required: ["id", "label"]
                  }
                }
              },
              required: ["topic", "question", "options"]
            },
            {
              type: "null"
            }
          ]
        }
      },
      required: ["canPlanDirectly", "prerequisiteChecks", "clarificationChecks", "learningGoal"]
    }
  }
} as const;

const learningPlanResponseFormat = {
  type: "json_schema",
  json_schema: {
    name: "learning_plan",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: { type: "string" },
        summary: { type: "string" },
        parts: {
          type: "array",
          items: { $ref: "#/$defs/learningPlanNode" }
        }
      },
      required: ["title", "summary", "parts"],
      $defs: {
        learningPlanNode: {
          type: "object",
          additionalProperties: false,
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            learningGoal: { type: "string" },
            children: {
              type: "array",
              items: { $ref: "#/$defs/learningPlanNode" }
            }
          },
          required: ["id", "title", "learningGoal", "children"]
        }
      }
    }
  }
} as const;

const learningPlanAssistantResponseFormat = {
  type: "json_schema",
  json_schema: {
    name: "learning_plan_assistant",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: {
          type: "string",
          enum: ["reply", "update_learning_plan"]
        },
        message: { type: "string" },
        updatedPlan: {
          anyOf: [
            {
              type: "object",
              additionalProperties: false,
              properties: {
                title: { type: "string" },
                summary: { type: "string" },
                parts: {
                  type: "array",
                  items: { $ref: "#/$defs/learningPlanNode" }
                }
              },
              required: ["title", "summary", "parts"]
            },
            {
              type: "null"
            }
          ]
        }
      },
      required: ["action", "message", "updatedPlan"],
      $defs: {
        learningPlanNode: {
          type: "object",
          additionalProperties: false,
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            learningGoal: { type: "string" },
            children: {
              type: "array",
              items: { $ref: "#/$defs/learningPlanNode" }
            }
          },
          required: ["id", "title", "learningGoal", "children"]
        }
      }
    }
  }
} as const;

function stripJsonFence(content: string): string {
  const trimmed = content.trim();
  if (!trimmed.startsWith("```")) {
    return trimmed;
  }

  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function parseJsonFromContent<T>(content: string, schema: z.ZodType<T>): T {
  const json = stripJsonFence(content);
  if (!json) {
    throw new Error("The model returned empty JSON content.");
  }

  const parsed = JSON.parse(json) as unknown;
  return schema.parse(parsed);
}

export async function generateQuiz(request: QuizGenerateRequest): Promise<Quiz> {
  const languageInstruction =
    request.language === "zh" ? "请使用简体中文输出。" : "Use English for all user-facing text.";

  const response = await createChatCompletion({
    mode: request.mode,
    stream: false,
    reasoningEffort: request.mode === "deep" ? "high" : "low",
    temperature: 0.2,
    maxTokens: 2500,
    system:
      "You generate high-quality study quiz JSON. Return only valid JSON matching the requested schema. Do not wrap it in markdown.",
    messages: [
      {
        role: "user",
        content: [
          languageInstruction,
          `Topic: ${request.topic}`,
          `Learner level: ${request.level}`,
          `Question count: ${request.count}`,
          `Allowed question types: ${request.questionTypes.join(", ")}`,
          "Schema: { title: string, questions: [{ id: string, type: 'single_choice' | 'multiple_choice' | 'short_answer', prompt: string, options?: string[], answer: string | string[], explanation: string, tags: string[] }] }"
        ].join("\n")
      }
    ]
  });

  const content = response.choices[0]?.message?.content ?? "";
  return parseJsonFromContent(content, quizSchema);
}

export async function analyzeLearningGoal(
  request: LearningGoalIntakeRequest
): Promise<LearningGoalIntake> {
  const response = await getOpenAIClient().chat.completions.create({
    model: "gpt-5.4",
    reasoning_effort: "high",
    response_format: learningGoalIntakeResponseFormat,
    messages: [
      {
        role: "system",
        content:
          "你为学习软件设计首轮学习需求澄清。先判断用户给出的学习目标是否已经足够详细，足以直接制定学习计划；不要为了提问而提问。如果目标已经明确给出学习主题、目标深度，且基础情况足以从计划中合理安排，则 canPlanDirectly 为 true，prerequisiteChecks 和 clarificationChecks 返回空数组，learningGoal 返回 null。只有当缺少的信息会明显改变学习路径时才生成选择题。每一道选择题只能询问一个清晰维度，不要把多个方向的问题杂糅在一起；例如微积分掌握程度和线性代数掌握程度必须拆成两道题，不能合并成一道题。前置知识检查放入 prerequisiteChecks，可生成零个或多个，应分别询问用户当前掌握程度，并给出简短、互斥、可选择的掌握程度选项；如果用户已经说明了相关基础，就不要重复询问。学习目标深度问题放入 learningGoal，也可以不生成；如果用户已经说明想科普了解、系统学习、应用实践或科研准备等目标深度，则 learningGoal 返回 null。除前置知识和学习目标深度外，如果还有会显著改变学习计划的必要信息，也可以生成选择题并放入 clarificationChecks，例如学习侧重点、应用场景、时间约束或已有实践背景；同样必须单题单维度，不要询问与学习路径弱相关的信息。只要仍有任一选择题需要询问，canPlanDirectly 就为 false。所有用户可见文本使用简体中文。"
      },
      {
        role: "user",
        content: request.goal
      }
    ]
  });

  const content = response.choices[0]?.message?.content ?? "";
  return parseJsonFromContent(content, learningGoalIntakeSchema);
}

export async function generateLearningPlan(
  request: LearningGoalIntakeAnswersRequest
): Promise<LearningPlan> {
  const messages = [
    {
      role: "system" as const,
      content:
        "你为学习软件制定学习计划。根据用户的学习目标和澄清答案，输出一个可以被前端渲染成多级列表的 JSON 学习计划。顶层 parts 是主要阶段；每个节点都必须有独立、可验证的 learningGoal，而不是只写主题名。children 表示更细的子部分，叶子节点的 children 必须为空数组。id 必须按层级编号，例如 part1、part1.1、part1.1.1，并与 children 层级一致。学习计划必须沿着用户真正想学的领域持续推进：不要默认先安排一长段只学前置知识的预备课。前置知识应按需穿插，在即将使用它们的主线内容之前或与之并列安排，并尽快把它们连接到目标领域中的可理解现象、模型或任务。在推进主要知识时，要同时重视基础知识的构建：不要只给用户快速接触主线的表层路径，也不要让关键概念、基本方法、必要工具和后续理解所依赖的基础训练被跳过。基础内容必须围绕主要学习内容，直接支撑该领域的理解、推导、建模、分析或研究能力，并在学习计划中形成可积累、可迁移的支撑；不要把外围工作流、通用工具使用、资料检索平台、写作排版语法或与核心学习路径弱相关的技能当作基础知识节点。例如用户目标是把粒子物理学学到科研程度时，可以纳入必要的量子场论、群论和实验数据分析基础，但不要因为科研目标就加入 arXiv 使用、LaTeX 语法这类外围技能。每个顶层 part 都应让用户在目标领域本身获得清晰进展和正反馈；除非用户基础完全不足以开始，否则第一个 part 就应包含目标领域的入门内容。层级深度必须由学习内容本身决定，而不是套固定模板：如果某个阶段内容很多、内部有清晰的先后依赖或可独立验证的子目标，就继续向下细分，可以使用很多层；如果某个阶段已经足够明确、继续拆分只会制造空泛目录，就不要再分，必要时也可以只有顶层节点。不要为了保持层级整齐而强行让不同分支拥有相同深度，也不要为了压缩输出遗漏完成目标所需的关键节点。title 和 learningGoal 保持简洁，避免重复解释。summary 简短说明这份学习计划如何适配用户基础、目标和前置知识穿插策略。所有用户可见文本使用简体中文。"
    },
    {
      role: "user" as const,
      content: JSON.stringify({
        learningGoal: request.goal,
        intakeAnswers: request.answers
      })
    }
  ];

  const attempts = 2;
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await getOpenAIClient().chat.completions.create({
      model: "gpt-5.4",
      reasoning_effort: "medium",
      response_format: learningPlanResponseFormat,
      messages
    });

    const content = response.choices[0]?.message?.content ?? "";
    if (!content.trim()) {
      console.warn("[learning-plan-empty-response]", {
        attempt: attempt + 1,
        finishReason: response.choices[0]?.finish_reason ?? null,
        usage: response.usage ?? null
      });
      lastError = new Error("The model returned empty JSON content.");
      continue;
    }

    try {
      return parseJsonFromContent(content, learningPlanSchema);
    } catch (error) {
      console.warn("[learning-plan-parse-error]", {
        attempt: attempt + 1,
        finishReason: response.choices[0]?.finish_reason ?? null,
        usage: response.usage ?? null,
        error
      });
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Learning plan generation did not return valid JSON.");
}

export async function chatWithLearningPlan(
  request: LearningPlanAssistantRequest
): Promise<LearningPlanAssistantResult> {
  const history = request.messages
    .map((message) => `${message.role === "assistant" ? "助手" : "用户"}：${message.content}`)
    .join("\n");

  const prompt = [
    `学习目标：${request.goal}`,
    "当前学习计划（JSON）：",
    JSON.stringify(request.plan, null, 2),
    "",
    "对话历史：",
    history
  ].join("\n");

  const attempts = 2;
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await getOpenAIClient().chat.completions.create({
      model: "gpt-5.4",
      reasoning_effort: "medium",
      response_format: learningPlanAssistantResponseFormat,
      messages: [
        {
          role: "system",
          content:
            "你是学习计划工作台里的助手。你需要在两种行为中二选一：1) 如果用户是在提问、讨论、要求解释或征求建议，只返回 action=reply，并给出简洁直接的中文回复，updatedPlan 必须为 null。2) 如果用户明确要求修改、重排、细化、压缩、扩展、替换或重写当前学习计划，就返回 action=update_learning_plan，并在 updatedPlan 中给出一份完整、合法、可直接渲染的新学习计划，同时 message 要简洁说明你做了什么。修改计划时，优先保留未受影响部分的结构和 id；只有在确实需要时才新增、删除或重排节点。不要输出 markdown，不要输出解释性前缀，只返回符合 schema 的 JSON。"
        },
        {
          role: "user",
          content: prompt
        }
      ]
    });

    const content = response.choices[0]?.message?.content ?? "";
    if (!content.trim()) {
      lastError = new Error("The model returned empty JSON content.");
      continue;
    }

    try {
      return parseJsonFromContent(content, learningPlanAssistantResultSchema);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Learning plan assistant did not return valid JSON.");
}

function buildStreamingLearningPlanAssistantMessages(request: LearningPlanAssistantRequest) {
  const history = request.messages
    .map((message) => `${message.role === "assistant" ? "助手" : "用户"}：${message.content}`)
    .join("\n");

  return [
    {
      role: "system" as const,
      content: [
        "你是学习计划工作台里的计划助手。",
        "你必须只返回一个合法 JSON 对象，不要输出 markdown，不要输出解释性前缀，不要输出 JSON 之外的任何文字。",
        '返回结构固定为：{"action":"reply"|"update_learning_plan","message":string,"updatedPlan":LearningPlan|null}。',
        "所有用户可见文本都使用简体中文。",
        "如果用户是在提问、讨论、要求解释、比较方案、征求建议，而不是要求你直接改计划，就返回 action=reply，此时 updatedPlan 必须为 null。",
        "如果用户明确要求修改、重排、细化、压缩、扩展、替换、重写当前学习计划，或者要求你直接把计划改成某种形式，就返回 action=update_learning_plan。",
        "当 action=update_learning_plan 时，updatedPlan 必须是一份完整、合法、可直接渲染的新学习计划，而不是局部 patch。",
        "修改计划时，优先保留未受影响部分的结构和已有 id；只有在确实需要时才新增、删除或重排节点。",
        "LearningPlan 的结构要求是：title: string；summary: string；parts: LearningPlanNode[]。",
        "LearningPlanNode 的结构要求是：id: string；title: string；learningGoal: string；children: LearningPlanNode[]。",
        "parts 和 children 中的每个节点都必须完整包含上述四个字段。",
        "如果你选择 update_learning_plan，message 只需简洁说明你做了什么，真正更新后的完整计划放到 updatedPlan。"
      ].join("\n")
    },
    {
      role: "user" as const,
      content: [
        `学习目标：\n${request.goal}`,
        `当前学习计划（JSON）：\n${JSON.stringify(request.plan, null, 2)}`,
        `对话历史：\n${history}`
      ].join("\n\n")
    }
  ];
}

export async function streamChatWithLearningPlan(
  request: LearningPlanAssistantRequest
): Promise<ReadableStream<Uint8Array>> {
  const result = await chatWithLearningPlan(request);
  const encoder = new TextEncoder();
  const messageChunks = chunkAssistantMessage(result.message);

  return new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(createSseEvent(event, data)));
      };

      try {
        if (result.updatedPlan) {
          sendEvent("plan.update", {
            plan: result.updatedPlan
          });
          await delay(120);
        }

        let snapshot = "";

        for (const [index, delta] of messageChunks.entries()) {
          snapshot += delta;
          sendEvent("message.delta", {
            delta,
            snapshot
          });

          if (index < messageChunks.length - 1) {
            await delay(delta.length > 12 ? 80 : 110);
          }
        }

        sendEvent("result", result);
        controller.close();
      } catch (error) {
        sendEvent("error", {
          message:
            error instanceof Error ? error.message : "Learning plan assistant stream failed."
        });
        controller.close();
      }
    }
  });
}

export async function evaluateAnswer(request: AnswerEvaluateRequest): Promise<AnswerEvaluation> {
  const languageInstruction =
    request.language === "zh" ? "请使用简体中文输出。" : "Use English for all user-facing text.";

  const response = await createChatCompletion({
    mode: request.mode,
    stream: false,
    reasoningEffort: request.mode === "deep" ? "high" : "low",
    temperature: 0.1,
    maxTokens: 1600,
    system:
      "You grade a learner answer. Return only valid JSON. Be strict but helpful, and give the learner a concrete next step.",
    messages: [
      {
        role: "user",
        content: [
          languageInstruction,
          `Question: ${request.question}`,
          request.referenceAnswer ? `Reference answer: ${request.referenceAnswer}` : "",
          request.rubric ? `Rubric: ${request.rubric}` : "",
          `Learner answer: ${request.userAnswer}`,
          "Schema: { isCorrect: boolean, score: number 0-100, feedback: string, keyPoints: string[], missingPoints: string[], nextStep: string }"
        ]
          .filter(Boolean)
          .join("\n")
      }
    ]
  });

  const content = response.choices[0]?.message?.content ?? "";
  return parseJsonFromContent(content, answerEvaluationSchema);
}
