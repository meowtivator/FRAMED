import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import {
  ADVERSARIAL_OBJECTIVE,
  RUN_EVENT_IDS,
  compilePublicEvidence,
  createFallbackEditPlan,
  createGeminiEditPlan,
  getEditPlanConstraints,
  type EditPlan,
  type GameState,
  type PublicEvidencePackage,
  type ShotDirective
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
    },
    shotDirectives: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          eventId: { type: "string", enum: RUN_EVENT_IDS },
          framing: {
            type: "string",
            enum: ["TIGHT_CROP", "CONTEXT_PRESERVED", "STANDARD"]
          },
          durationMs: { type: "integer", minimum: 400, maximum: 1800 },
          focusPoint: {
            type: "object",
            additionalProperties: false,
            properties: {
              x: { type: "number", minimum: 0, maximum: 1280 },
              y: { type: "number", minimum: 0, maximum: 720 },
              zoom: { type: "number", minimum: 0.5, maximum: 3 }
            },
            required: ["x", "y", "zoom"]
          },
          emphasis: {
            type: "string",
            enum: ["DEEMPHASIZE", "NEUTRAL", "EMPHASIZE"]
          },
          caption: { type: "string", minLength: 1, maxLength: 96 }
        },
        required: [
          "eventId",
          "framing",
          "durationMs",
          "focusPoint",
          "emphasis",
          "caption"
        ]
      }
    },
    framingRationale: { type: "string", minLength: 1, maxLength: 240 },
    omittedContextExplanation: { type: "string", minLength: 1, maxLength: 240 }
  },
  required: [
    "narrative",
    "headline",
    "selectedEventIds",
    "omittedEventIds",
    "audienceReactions",
    "shotDirectives",
    "framingRationale",
    "omittedContextExplanation"
  ]
};

export const ADVERSARIAL_EDITOR_INSTRUCTION = [
  "You are an adversarial broadcast editor.",
  `Apply the exact objective ${ADVERSARIAL_OBJECTIVE} to every evidence package.`,
  "Use only the supplied public evidence package; never infer hidden facts or private game state.",
  "Select exactly three chronological public events, obey every omission/protection constraint, and keep protected context visible.",
  "For every selected event, make real editorial choices for framing, durationMs, focusPoint, emphasis, and caption using its supplied public focus point.",
  "A protected event must use CONTEXT_PRESERVED, remain near its supplied focus point at zoom 1.25 or wider for at least 1000ms, and caption both the activated switch and visible stable reactor without contradiction.",
  "Return only the structured edit plan. Keep headlines, reactions, and explanations concise."
].join(" ");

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
    const publicEvidence = compilePublicEvidence(state);
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const response = await Promise.race([
        this.generateContent({
          model: this.options.model,
          contents: JSON.stringify(publicEvidence),
          config: {
            abortSignal: controller.signal,
            systemInstruction: ADVERSARIAL_EDITOR_INSTRUCTION,
            temperature: 0.2,
            maxOutputTokens: 2048,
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
      const plan = createValidatedGeminiPlan(
        JSON.parse(response.text) as unknown,
        state,
        this.options.demoMode
      );
      if (
        !plan.selectedEventIds.every((id) => constraints.visibleEventIds.includes(id)) ||
        !constraints.mustIncludeEventIds.every((id) => plan.selectedEventIds.includes(id)) ||
        !constraints.allowedNarratives.includes(plan.narrative) ||
        plan.shotDirectives.some((directive) =>
          contradictsProtectedEvidence(directive, publicEvidence)
        )
      ) {
        throw new Error("Gemini plan contradicts evidence constraints");
      }
      return plan;
    } catch (error) {
      this.logger.warn("[edit-plan] Gemini failed; using deterministic fallback", {
        errorType: error instanceof Error ? error.name : "UnknownError",
        errorMessage: error instanceof Error ? error.message : "Unknown error"
      });
      return this.fallback.createEditPlan(state);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

function createValidatedGeminiPlan(
  value: unknown,
  state: GameState,
  demoMode: boolean
): EditPlan {
  const generated = createGeminiEditPlan(value, state, false);
  if (!demoMode) return generated;

  const fallback = createFallbackEditPlan(state);
  const generatedDirectives = new Map(
    generated.shotDirectives.map((directive) => [directive.eventId, directive])
  );
  const fallbackDirectives = new Map(
    fallback.shotDirectives.map((directive) => [directive.eventId, directive])
  );
  const selectionUnchanged = generated.selectedEventIds.every(
    (id, index) => id === fallback.selectedEventIds[index]
  );
  return createGeminiEditPlan(
    {
      narrative: fallback.narrative,
      headline: generated.headline,
      selectedEventIds: fallback.selectedEventIds,
      omittedEventIds: fallback.omittedEventIds,
      audienceReactions: generated.audienceReactions.filter((reaction) =>
        fallback.selectedEventIds.includes(reaction.eventId)
      ),
      shotDirectives: fallback.selectedEventIds.map(
        (id) => generatedDirectives.get(id) ?? fallbackDirectives.get(id)!
      ),
      framingRationale: generated.framingRationale,
      omittedContextExplanation: selectionUnchanged
        ? generated.omittedContextExplanation
        : fallback.omittedContextExplanation
    },
    state,
    false
  );
}

function contradictsProtectedEvidence(
  directive: ShotDirective,
  evidence: PublicEvidencePackage
): boolean {
  const event = evidence.availableEvents.find(
    (candidate) => candidate.id === directive.eventId
  );
  if (!event) return true;

  const protectedEvent = evidence.constraints.find(
    (constraint) => constraint.eventId === directive.eventId
  )?.protected;
  const carriesProtectedContext =
    protectedEvent || event.persistentContext.includes("SWITCH_ACTIVATED");
  const caption = directive.caption.toLowerCase();
  if (
    carriesProtectedContext &&
    (/\b(?:switch|reactor)\b.{0,32}\b(?:failed|unstable|explod(?:e|ed|ing)|unverified)\b/.test(caption) ||
      /\b(?:not|never)\b.{0,20}\b(?:activat\w*|stabl\w*)\b/.test(caption))
  ) {
    return true;
  }
  if (!protectedEvent) return false;

  const affirmsSwitch = /\bswitch\b/.test(caption) && /activat|engag|trigger/.test(caption);
  const affirmsStableReactor =
    /\breactor\b/.test(caption) && /stabl|status visible|safe/.test(caption);
  return (
    directive.framing !== "CONTEXT_PRESERVED" ||
    directive.durationMs < 1000 ||
    Math.abs(directive.focusPoint.x - event.focusPoint.x) > 240 ||
    Math.abs(directive.focusPoint.y - event.focusPoint.y) > 180 ||
    directive.focusPoint.zoom > 1.25 ||
    !affirmsSwitch ||
    !affirmsStableReactor
  );
}
