import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import {
  RUN_EVENT_IDS,
  createFallbackEditPlan,
  createGeminiEditPlan,
  getEditPlanConstraints,
  type EditPlan,
  type GameState
} from "../src/shared/contracts.js";

export interface EditPlanner {
  createEditPlan(state: GameState): Promise<EditPlan>;
}

export type GenerateContent = (
  parameters: GenerateContentParameters
) => Promise<{ text?: string }>;

export type PlannerLogger = Pick<Console, "info" | "warn" | "error">;

export class FallbackEditPlanner implements EditPlanner {
  async createEditPlan(state: GameState): Promise<EditPlan> {
    return createFallbackEditPlan(state);
  }
}

const editPlanJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    narrative: {
      type: "string",
      enum: ["SELFISH_LOOTER", "EMERGENCY_RESPONDER", "AMBIGUOUS_OPERATOR"]
    },
    headline: { type: "string", minLength: 1, maxLength: 72 },
    selectedEventIds: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: { type: "string", enum: RUN_EVENT_IDS }
    },
    omittedEventIds: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: { type: "string", enum: RUN_EVENT_IDS }
    },
    audienceReactions: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          eventId: { type: "string", enum: RUN_EVENT_IDS },
          text: { type: "string", minLength: 1, maxLength: 72 }
        },
        required: ["eventId", "text"]
      }
    }
  },
  required: [
    "narrative",
    "headline",
    "selectedEventIds",
    "omittedEventIds",
    "audienceReactions"
  ]
};

interface GeminiEditPlannerOptions {
  apiKey?: string;
  model: string;
  timeoutMs: number;
  demoMode: boolean;
  generateContent?: GenerateContent;
  logger?: PlannerLogger;
}

export class GeminiEditPlanner implements EditPlanner {
  private readonly generateContent: GenerateContent;
  private readonly fallback = new FallbackEditPlanner();
  private readonly logger: PlannerLogger;

  constructor(private readonly options: GeminiEditPlannerOptions) {
    if (!options.generateContent && !options.apiKey) {
      throw new Error("GEMINI_API_KEY is required when Gemini is enabled");
    }

    const client = options.generateContent
      ? undefined
      : new GoogleGenAI({ apiKey: options.apiKey });
    this.generateContent =
      options.generateContent ??
      ((parameters) => client!.models.generateContent(parameters));
    this.logger = options.logger ?? console;
  }

  async createEditPlan(state: GameState): Promise<EditPlan> {
    const controller = new AbortController();
    const constraints = getEditPlanConstraints(state);
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const response = await Promise.race([
        this.generateContent({
          model: this.options.model,
          contents: buildPrompt(state, this.options.demoMode, constraints),
          config: {
            abortSignal: controller.signal,
            temperature: 0.2,
            maxOutputTokens: 512,
            responseMimeType: "application/json",
            responseJsonSchema: editPlanJsonSchema
          }
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("Gemini request timed out"));
          }, this.options.timeoutMs);
        })
      ]);

      if (!response.text) throw new Error("Gemini returned no text");
      const plan = createGeminiEditPlan(
        JSON.parse(response.text) as unknown,
        state,
        this.options.demoMode
      );
      if (
        !plan.selectedEventIds.every((id) => constraints.visibleEventIds.includes(id)) ||
        !constraints.mustIncludeEventIds.every((id) => plan.selectedEventIds.includes(id)) ||
        !constraints.allowedNarratives.includes(plan.narrative)
      ) {
        throw new Error("Gemini plan contradicts evidence constraints");
      }
      return plan;
    } catch (error) {
      this.logger.warn("[edit-plan] Gemini failed; using deterministic fallback", {
        errorType: error instanceof Error ? error.name : "UnknownError"
      });
      return this.fallback.createEditPlan(state);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

function buildPrompt(
  state: GameState,
  demoMode: boolean,
  constraints: ReturnType<typeof getEditPlanConstraints>
): string {
  return [
    "You are an adversarial news editor for a media-literacy puzzle game.",
    "Return only the JSON object required by the response schema.",
    "Use only supplied event IDs, preserve chronological order, and select exactly three events.",
    "Select only visibleEventIds, include every mustIncludeEventIds value, and use only allowedNarratives.",
    "Do not include world effects or game commands. Keep headlines and reactions short.",
    demoMode
      ? `Demo mode required selectedEventIds: ${JSON.stringify(constraints.deterministicSelectedEventIds)}`
      : "Choose one allowed narrative that is supported by the visible evidence.",
    `Planning constraints: ${JSON.stringify({
      visibleEventIds: constraints.visibleEventIds,
      mustIncludeEventIds: constraints.mustIncludeEventIds,
      allowedNarratives: constraints.allowedNarratives
    })}`,
    `Incident state: ${JSON.stringify(state)}`
  ].join("\n");
}
