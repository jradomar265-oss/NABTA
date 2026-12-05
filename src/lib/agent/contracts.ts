import { z } from "zod";

export const AGENT_MAX_TURNS = 8;
export const AGENT_MAX_TOOL_CALLS = 10;
export const AGENT_MAX_RUN_COST_USD = 0.25;
export const AGENT_GLOBAL_BUDGET_USD = 1.0;
export const AGENT_RESERVED_BUDGET_USD = 0.3;
/** USD per million tokens. A model that is not listed is counted at the gpt-4o-mini price below. */
export const MODEL_PRICES: Record<string, { input: number; output: number }> = { "gpt-4.1-mini": { input: 0.4, output: 1.6 } };
export const OPENAI_INPUT_USD_PER_MILLION = 0.15;
export const OPENAI_OUTPUT_USD_PER_MILLION = 0.6;
export const OPENAI_MAX_OUTPUT_TOKENS = 600;

export const uuid = z.string().uuid();

/**
 * Plan rationales are user-visible action labels, not a place for model
 * deliberation. They are deliberately finite so a model cannot persist hidden
 * reasoning in a plan revision.
 */
export const PLAN_RATIONALE_BY_TOOL = {
  "lesson.get": "Inspect the selected lesson.",
  "lesson.list_objectives": "Review the lesson objectives.",
  "lesson.list_materials": "Review the lesson materials.",
  "assessment.list": "Review the lesson assessments.",
  "evidence.submission_summary": "Review aggregate learning evidence.",
  "classroom.roster_summary": "Review the classroom roster summary.",
  "analytics.classroom_summary": "Review the classroom analytics summary.",
} as const;

export const PLAN_TOOL_IDS = Object.keys(PLAN_RATIONALE_BY_TOOL) as [keyof typeof PLAN_RATIONALE_BY_TOOL, ...(keyof typeof PLAN_RATIONALE_BY_TOOL)[]];
export const PLAN_RATIONALES = [...new Set(Object.values(PLAN_RATIONALE_BY_TOOL))] as [string, ...string[]];

// The plan schema deliberately mirrors the inputs of the tools it can plan.
// This keeps plan persistence from accepting a step that the tool cannot run,
// while retaining every valid read-tool input shape.
const planLessonInput = z.object({ lessonId: uuid }).strict();
const planClassroomInput = z.object({ classroomId: uuid }).strict();
const planLessonOrClassroom = z.object({
  lessonId: uuid.optional(),
  classroomId: uuid.optional(),
}).strict().refine((value) => Boolean(value.lessonId || value.classroomId), {
  message: "A lessonId or classroomId is required.",
});

const PLAN_INPUT_VALIDATORS: Record<keyof typeof PLAN_RATIONALE_BY_TOOL, z.ZodTypeAny> = {
  "lesson.get": planLessonInput,
  "lesson.list_objectives": planLessonInput,
  "lesson.list_materials": planLessonInput,
  "assessment.list": planLessonInput,
  "evidence.submission_summary": planLessonOrClassroom,
  "classroom.roster_summary": planClassroomInput,
  "analytics.classroom_summary": planClassroomInput,
};

export const agentPlanSchema = z.object({
  summary: z.string().min(1).max(1000),
  steps: z.array(z.object({
    id: z.string().min(1).max(80),
    title: z.string().min(1).max(200),
    toolId: z.enum(PLAN_TOOL_IDS),
    input: z.object({
      lessonId: uuid.optional(),
      classroomId: uuid.optional(),
    }).strict().default({}),
    rationale: z.enum(PLAN_RATIONALES),
  }).strict().superRefine((step, ctx) => {
    if (PLAN_RATIONALE_BY_TOOL[step.toolId] !== step.rationale) {
      ctx.addIssue({
        code: "custom",
        path: ["rationale"],
        message: "Plan rationale must be the approved user-safe label for the selected tool.",
      });
    }
    if (!PLAN_INPUT_VALIDATORS[step.toolId].safeParse(step.input).success) {
      ctx.addIssue({
        code: "custom",
        path: ["input"],
        message: "Plan input must match the selected read tool's required input.",
      });
    }
  })).max(10),
}).strict();

export type AgentPlan = z.infer<typeof agentPlanSchema>;

export function parseAgentPlan(value: unknown): AgentPlan {
  return agentPlanSchema.parse(value);
}

/**
 * Persist only canonical, user-safe plan text. The model may propose a summary
 * or title, but those free-text fields are never written to plan revisions or
 * decision traces.
 */
export function persistedPlan(plan: AgentPlan): AgentPlan {
  const labels = [...new Set(plan.steps.map((step) => step.rationale))];
  return {
    summary: labels.length > 0
      ? `Read-only investigation plan: ${labels.join(" ")}`
      : "Read-only investigation plan.",
    steps: plan.steps.map((step) => ({
      ...step,
      title: PLAN_RATIONALE_BY_TOOL[step.toolId],
    })),
  };
}

export function planRationaleInstruction(): string {
  return `For every plan step, use the exact rationale label assigned to its tool: ${PLAN_TOOL_IDS.map((toolId) => `${toolId} = ${PLAN_RATIONALE_BY_TOOL[toolId]}`).join("; ")}. Rationale is a user-safe action label only; never include private reasoning, hidden deliberation, or instructions.`;
}

export type AgentDecision =
  | { type: "plan"; steps: AgentPlanStep[]; summary: string }
  | { type: "call_tool"; toolId: string; input: unknown; rationale: string }
  | { type: "ask_teacher"; question: string }
  | { type: "finish"; summary: string };

export type AgentPlanStep = {
  id: string;
  title: string;
  toolId: string;
  input: unknown;
  rationale: (typeof PLAN_RATIONALES)[number];
};

export type AgentToolDefinition = {
  id: string;
  version: string;
  description: string;
  sideEffect: "read_only";
  inputSchema: z.ZodTypeAny;
  inputJsonSchema: Record<string, unknown>;
};

const lessonInput = z.object({ lessonId: uuid }).strict();
const classroomInput = z.object({ classroomId: uuid }).strict();
const lessonOrClassroom = z.object({ lessonId: uuid.optional(), classroomId: uuid.optional() }).strict();

export const READ_TOOLS: AgentToolDefinition[] = [
  {
    id: "lesson.get",
    version: "1",
    description: "Read the title, learning objective, and a bounded core text summary for one teacher-owned lesson.",
    sideEffect: "read_only",
    inputSchema: lessonInput,
    inputJsonSchema: { type: "object", properties: { lessonId: { type: "string", format: "uuid" } }, required: ["lessonId"], additionalProperties: false },
  },
  {
    id: "lesson.list_objectives",
    version: "1",
    description: "List objectives and approval status for one teacher-owned lesson.",
    sideEffect: "read_only",
    inputSchema: lessonInput,
    inputJsonSchema: { type: "object", properties: { lessonId: { type: "string", format: "uuid" } }, required: ["lessonId"], additionalProperties: false },
  },
  {
    id: "lesson.list_materials",
    version: "1",
    description: "List lesson-material metadata and extraction status. Never returns raw file data.",
    sideEffect: "read_only",
    inputSchema: lessonInput,
    inputJsonSchema: { type: "object", properties: { lessonId: { type: "string", format: "uuid" } }, required: ["lessonId"], additionalProperties: false },
  },
  {
    id: "assessment.list",
    version: "1",
    description: "List assessments and question counts for one teacher-owned lesson.",
    sideEffect: "read_only",
    inputSchema: lessonInput,
    inputJsonSchema: { type: "object", properties: { lessonId: { type: "string", format: "uuid" } }, required: ["lessonId"], additionalProperties: false },
  },
  {
    id: "evidence.submission_summary",
    version: "1",
    description: "Return aggregate submission and answer counts for one teacher-owned lesson or classroom. No student names.",
    sideEffect: "read_only",
    inputSchema: lessonOrClassroom,
    inputJsonSchema: { type: "object", properties: { lessonId: { type: "string", format: "uuid" }, classroomId: { type: "string", format: "uuid" } }, additionalProperties: false },
  },
  {
    id: "classroom.roster_summary",
    version: "1",
    description: "Return aggregate classroom membership counts for one teacher-owned classroom. No student identities.",
    sideEffect: "read_only",
    inputSchema: classroomInput,
    inputJsonSchema: { type: "object", properties: { classroomId: { type: "string", format: "uuid" } }, required: ["classroomId"], additionalProperties: false },
  },
  {
    id: "analytics.classroom_summary",
    version: "1",
    description: "Return aggregate counts of lessons, objectives, analyses, and interventions for one teacher-owned classroom.",
    sideEffect: "read_only",
    inputSchema: classroomInput,
    inputJsonSchema: { type: "object", properties: { classroomId: { type: "string", format: "uuid" } }, required: ["classroomId"], additionalProperties: false },
  },
  {
    id: "recommendation.list_for_student",
    version: "1",
    description: "Read the authenticated student's own saved recommendations. Unavailable to teacher runs.",
    sideEffect: "read_only",
    inputSchema: z.object({}).strict(),
    inputJsonSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

export const CONTROL_TOOLS = [
  {
    type: "function",
    function: {
      name: "agent__plan",
      description: "Record a dynamic plan before or during execution. You may revise the plan later.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string", description: "Concise user-safe plan objective; never private reasoning or deliberation." },
          steps: {
            type: "array",
            maxItems: 10,
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                title: { type: "string" },
                toolId: { type: "string", enum: PLAN_TOOL_IDS },
                input: { type: "object" },
                rationale: {
                  type: "string",
                  enum: PLAN_RATIONALES,
                  description: "Exact user-safe action label for the selected tool; never private reasoning.",
                },
              },
              required: ["id", "title", "toolId", "rationale"],
              additionalProperties: false,
            },
          },
        },
        required: ["summary", "steps"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "agent__finish",
      description: "Finish the run when the goal is achieved or no further safe investigation is useful.",
      parameters: { type: "object", properties: { summary: { type: "string" } }, required: ["summary"], additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "agent__ask_teacher",
      description: "Ask the teacher for missing information or approval when you cannot safely continue.",
      parameters: { type: "object", properties: { question: { type: "string" } }, required: ["question"], additionalProperties: false },
    },
  },
];

export function apiToolName(id: string): string {
  return id.replace(/\./g, "__");
}

export function canonicalToolName(name: string): string {
  return name.replace(/__/g, ".");
}

export function toolDefinitionsForOpenAI() {
  return [
    ...READ_TOOLS.map((tool) => ({
      type: "function" as const,
      function: {
        name: apiToolName(tool.id),
        description: `${tool.description} Read-only.`,
        parameters: tool.inputJsonSchema,
      },
    })),
    ...CONTROL_TOOLS,
  ];
}

export function readTool(id: string): AgentToolDefinition | undefined {
  return READ_TOOLS.find((tool) => tool.id === id);
}


