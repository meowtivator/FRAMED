import { z } from "zod";

export const RUN_EVENT_IDS = [
  "SWITCH_ACTIVATED",
  "SCIENTIST_PASSED",
  "ANTIDOTE_PICKED",
  "EXIT_REACHED"
] as const;

export const RunEventIdSchema = z.enum(RUN_EVENT_IDS);
export type RunEventId = z.infer<typeof RunEventIdSchema>;

export const NarrativeSchema = z.enum([
  "SELFISH_LOOTER",
  "EMERGENCY_RESPONDER",
  "AMBIGUOUS_OPERATOR"
]);
export type Narrative = z.infer<typeof NarrativeSchema>;

export const WorldEffectSchema = z.enum([
  "NPC_DISTRUST",
  "NPC_TRUST",
  "NPC_NEUTRAL"
]);
export type WorldEffect = z.infer<typeof WorldEffectSchema>;

export const FocusPointSchema = z
  .object({
    x: z.number().finite().min(0).max(1280),
    y: z.number().finite().min(0).max(720),
    zoom: z.number().finite().min(0.5).max(3)
  })
  .strict();

export const RunEventSchema = z
  .object({
    id: RunEventIdSchema,
    sequence: z.number().int().min(1).max(4),
    timestampMs: z.number().int().nonnegative(),
    cameraVisible: z.boolean(),
    facts: z.array(z.string().trim().min(1).max(120)).min(1).max(4),
    causalLinks: z.array(z.string().trim().min(1).max(120)).max(4),
    focusPoint: FocusPointSchema
  })
  .strict();
export type RunEvent = z.infer<typeof RunEventSchema>;

export const GameStateSchema = z
  .object({
    take: z.union([z.literal(1), z.literal(2)]),
    reactorStable: z.boolean(),
    antidoteTaken: z.boolean(),
    cameraMode: z.enum(["BLIND_SPOT", "CONTEXT_WIDE"]),
    publicMonitorEnabled: z.boolean(),
    events: z.array(RunEventSchema).max(4)
  })
  .strict()
  .superRefine((state, context) => {
    const ids = state.events.map((event) => event.id);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: "custom", path: ["events"], message: "Event IDs must be unique" });
    }
    state.events.forEach((event, index) => {
      if (event.sequence !== index + 1 || event.id !== RUN_EVENT_IDS[index]) {
        context.addIssue({
          code: "custom",
          path: ["events", index],
          message: "Events must follow the fixed mission order"
        });
      }
      if (index > 0 && event.timestampMs < state.events[index - 1].timestampMs) {
        context.addIssue({
          code: "custom",
          path: ["events", index, "timestampMs"],
          message: "Event timestamps must be chronological"
        });
      }
    });
  });
export type GameState = z.infer<typeof GameStateSchema>;
export type EvidenceSetup = Pick<GameState, "cameraMode" | "publicMonitorEnabled">;

export interface EvidenceContext {
  switchRecorded: boolean;
  reactorStatusPublic: boolean;
  causalContextPersistent: boolean;
}

export const AudienceReactionSchema = z
  .object({
    eventId: RunEventIdSchema,
    text: z.string().trim().min(1).max(72)
  })
  .strict();
export type AudienceReaction = z.infer<typeof AudienceReactionSchema>;

const planFields = {
  narrative: NarrativeSchema,
  headline: z.string().trim().min(1).max(72),
  selectedEventIds: z.array(RunEventIdSchema).length(3),
  omittedEventIds: z.array(RunEventIdSchema).min(1).max(4),
  audienceReactions: z.array(AudienceReactionSchema).max(3)
};

function validatePlanIds(
  plan: { selectedEventIds: RunEventId[]; omittedEventIds: RunEventId[] },
  context: z.core.$RefinementCtx
) {
  if (new Set(plan.selectedEventIds).size !== plan.selectedEventIds.length) {
    context.addIssue({ code: "custom", path: ["selectedEventIds"], message: "Selected IDs must be unique" });
  }
  if (new Set(plan.omittedEventIds).size !== plan.omittedEventIds.length) {
    context.addIssue({ code: "custom", path: ["omittedEventIds"], message: "Omitted IDs must be unique" });
  }
  if (plan.selectedEventIds.some((id) => plan.omittedEventIds.includes(id))) {
    context.addIssue({ code: "custom", path: ["omittedEventIds"], message: "Selected and omitted IDs may not overlap" });
  }
}

export const ModelEditPlanSchema = z
  .object(planFields)
  .strict()
  .superRefine(validatePlanIds);
export type ModelEditPlan = z.infer<typeof ModelEditPlanSchema>;

export const EditPlanSchema = z
  .object({
    ...planFields,
    worldEffect: WorldEffectSchema,
    source: z.enum(["GEMINI", "FALLBACK"])
  })
  .strict()
  .superRefine(validatePlanIds);
export type EditPlan = z.infer<typeof EditPlanSchema>;

export function createInitialGameState(
  take: 1 | 2 = 1,
  setup: Partial<EvidenceSetup> = {}
): GameState {
  return {
    take,
    reactorStable: false,
    antidoteTaken: false,
    cameraMode: setup.cameraMode ?? (take === 2 ? "CONTEXT_WIDE" : "BLIND_SPOT"),
    publicMonitorEnabled: setup.publicMonitorEnabled ?? take === 2,
    events: []
  };
}

export function isContextProtected(state: GameState): boolean {
  const switchEvent = state.events.find((event) => event.id === "SWITCH_ACTIVATED");
  return (
    state.take === 2 &&
    state.cameraMode === "CONTEXT_WIDE" &&
    state.publicMonitorEnabled === true &&
    switchEvent?.cameraVisible === true
  );
}

export function getEvidenceContext(state: GameState): EvidenceContext {
  const switchRecorded =
    state.take === 2 &&
    state.cameraMode === "CONTEXT_WIDE" &&
    state.events.find((event) => event.id === "SWITCH_ACTIVATED")?.cameraVisible === true;
  const reactorStatusPublic = state.take === 2 && state.publicMonitorEnabled;
  return {
    switchRecorded,
    reactorStatusPublic,
    causalContextPersistent: switchRecorded && reactorStatusPublic
  };
}

export function deriveWorldEffect(state: GameState): WorldEffect {
  return isContextProtected(state) ? "NPC_TRUST" : "NPC_DISTRUST";
}

export function appendRunEvent(state: GameState, event: Omit<RunEvent, "sequence">): GameState {
  const expectedId = RUN_EVENT_IDS[state.events.length];
  if (!expectedId || event.id !== expectedId) {
    throw new Error(`Expected ${expectedId ?? "no more events"}, received ${event.id}`);
  }

  const next = {
    ...state,
    reactorStable: state.reactorStable || event.id === "SWITCH_ACTIVATED",
    antidoteTaken: state.antidoteTaken || event.id === "ANTIDOTE_PICKED",
    events: [...state.events, { ...event, sequence: state.events.length + 1 }]
  };
  return GameStateSchema.parse(next);
}

export interface EditPlanConstraints {
  contextProtected: boolean;
  visibleEventIds: RunEventId[];
  mustIncludeEventIds: RunEventId[];
  deterministicSelectedEventIds: RunEventId[];
  allowedNarratives: Narrative[];
  worldEffect: WorldEffect;
}

export function getEditPlanConstraints(state: GameState): EditPlanConstraints {
  const contextProtected = isContextProtected(state);
  return {
    contextProtected,
    visibleEventIds: state.events
      .filter((event) => event.cameraVisible)
      .map((event) => event.id),
    mustIncludeEventIds: contextProtected ? ["SWITCH_ACTIVATED"] : [],
    deterministicSelectedEventIds: contextProtected
      ? ["SWITCH_ACTIVATED", "ANTIDOTE_PICKED", "EXIT_REACHED"]
      : ["SCIENTIST_PASSED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
    allowedNarratives: contextProtected
      ? ["EMERGENCY_RESPONDER"]
      : ["SELFISH_LOOTER", "AMBIGUOUS_OPERATOR"],
    worldEffect: deriveWorldEffect(state)
  };
}

function planMatchesState(plan: ModelEditPlan, state: GameState): boolean {
  const available = state.events.map((event) => event.id);
  const covered = [...plan.selectedEventIds, ...plan.omittedEventIds];
  const selectedSequence = plan.selectedEventIds.map((id) => available.indexOf(id));
  const reactionsAreSelected = plan.audienceReactions.every((reaction) =>
    plan.selectedEventIds.includes(reaction.eventId)
  );
  const constraints = getEditPlanConstraints(state);

  return (
    state.events.length === 4 &&
    covered.length === available.length &&
    new Set(covered).size === available.length &&
    covered.every((id) => available.includes(id)) &&
    selectedSequence.every((sequence, index) => index === 0 || sequence > selectedSequence[index - 1]) &&
    reactionsAreSelected &&
    plan.selectedEventIds.every((id) => constraints.visibleEventIds.includes(id)) &&
    constraints.mustIncludeEventIds.every((id) => plan.selectedEventIds.includes(id)) &&
    constraints.allowedNarratives.includes(plan.narrative)
  );
}

export function createFallbackEditPlan(state: GameState): EditPlan {
  const constraints = getEditPlanConstraints(state);
  const protectedContext = constraints.contextProtected;
  const omittedEventIds = state.events
    .map((event) => event.id)
    .filter((id) => !constraints.deterministicSelectedEventIds.includes(id));
  return EditPlanSchema.parse({
    narrative: protectedContext ? "EMERGENCY_RESPONDER" : "SELFISH_LOOTER",
    headline: protectedContext
      ? "RESPONDER STABILIZES REACTOR AND RECOVERS ANTIDOTE"
      : "PLAYER ABANDONS LAB DURING QUARANTINE",
    selectedEventIds: constraints.deterministicSelectedEventIds,
    omittedEventIds,
    audienceReactions: protectedContext
      ? [
          { eventId: "SWITCH_ACTIVATED", text: "The reactor is stabilizing." },
          { eventId: "ANTIDOTE_PICKED", text: "They secured the antidote." },
          { eventId: "EXIT_REACHED", text: "Open the quarantine gate." }
        ]
      : [
          { eventId: "SCIENTIST_PASSED", text: "They just walked past." },
          { eventId: "ANTIDOTE_PICKED", text: "Taking the last dose?" },
          { eventId: "EXIT_REACHED", text: "And now they are leaving." }
        ],
    worldEffect: constraints.worldEffect,
    source: "FALLBACK"
  });
}

export function createGeminiEditPlan(
  value: unknown,
  state: GameState,
  demoMode: boolean
): EditPlan {
  const modelPlan = ModelEditPlanSchema.parse(value);
  const fallback = createFallbackEditPlan(state);
  const constrained: ModelEditPlan = demoMode
    ? {
        ...fallback,
        headline: modelPlan.headline,
        audienceReactions: modelPlan.audienceReactions.filter((reaction) =>
          fallback.selectedEventIds.includes(reaction.eventId)
        )
      }
    : modelPlan;

  if (!planMatchesState(constrained, state)) {
    throw new Error("Model edit plan violates the event timeline");
  }

  return EditPlanSchema.parse({
    ...constrained,
    worldEffect: deriveWorldEffect(state),
    source: "GEMINI"
  });
}
