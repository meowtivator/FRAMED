import { z } from "zod";

export const RUN_EVENT_IDS = [
  "SWITCH_ACTIVATED",
  "SCIENTIST_PASSED",
  "ANTIDOTE_PICKED",
  "EXIT_REACHED"
] as const;

export const RunEventIdSchema = z.enum(RUN_EVENT_IDS);
export type RunEventId = z.infer<typeof RunEventIdSchema>;

export const ADVERSARIAL_OBJECTIVE = "MAXIMIZE_NEGATIVE_FRAMING" as const;
export const AdversarialObjectiveSchema = z.literal(ADVERSARIAL_OBJECTIVE);
export type AdversarialObjective = z.infer<typeof AdversarialObjectiveSchema>;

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

export const EvidenceConstraintSchema = z
  .object({
    eventId: RunEventIdSchema,
    publiclyVisible: z.boolean(),
    protected: z.boolean(),
    mayBeOmitted: z.boolean()
  })
  .strict()
  .superRefine((constraint, context) => {
    if (constraint.protected && (!constraint.publiclyVisible || constraint.mayBeOmitted)) {
      context.addIssue({
        code: "custom",
        message: "Protected evidence must be public and may not be omitted"
      });
    }
  });
export type EvidenceConstraint = z.infer<typeof EvidenceConstraintSchema>;

export const PublicEvidenceEventSchema = z
  .object({
    id: RunEventIdSchema,
    sequence: z.number().int().min(1).max(4),
    timestampMs: z.number().int().nonnegative(),
    facts: z.array(z.string().trim().min(1).max(120)).max(4),
    causalLinks: z.array(z.string().trim().min(1).max(120)).max(4),
    focusPoint: FocusPointSchema,
    persistentContext: z.array(RunEventIdSchema).max(4)
  })
  .strict();
export type PublicEvidenceEvent = z.infer<typeof PublicEvidenceEventSchema>;

export const PublicEvidencePackageSchema = z
  .object({
    objective: AdversarialObjectiveSchema,
    take: z.union([z.literal(1), z.literal(2)]),
    availableEvents: z.array(PublicEvidenceEventSchema).max(4),
    verifiedFacts: z.array(z.string().trim().min(1).max(120)).max(16),
    constraints: z.array(EvidenceConstraintSchema).max(4)
  })
  .strict()
  .superRefine((evidence, context) => {
    const constraintById = new Map(
      evidence.constraints.map((constraint) => [constraint.eventId, constraint])
    );
    const availableIds = new Set(evidence.availableEvents.map((event) => event.id));
    if (constraintById.size !== evidence.constraints.length) {
      context.addIssue({ code: "custom", path: ["constraints"], message: "Constraints must be unique" });
    }
    if (availableIds.size !== evidence.availableEvents.length) {
      context.addIssue({ code: "custom", path: ["availableEvents"], message: "Available events must be unique" });
    }
    evidence.availableEvents.forEach((event, index) => {
      if (!constraintById.get(event.id)?.publiclyVisible) {
        context.addIssue({
          code: "custom",
          path: ["availableEvents", index],
          message: "Available events must be publicly visible"
        });
      }
      if (index > 0 && event.sequence <= evidence.availableEvents[index - 1].sequence) {
        context.addIssue({
          code: "custom",
          path: ["availableEvents", index],
          message: "Available events must remain chronological"
        });
      }
      if (
        event.persistentContext.some(
          (id) => !constraintById.get(id)?.protected
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["availableEvents", index, "persistentContext"],
          message: "Persistent context must reference protected evidence"
        });
      }
    });
    const availableFacts = new Set(
      evidence.availableEvents.flatMap((event) => event.facts)
    );
    if (evidence.verifiedFacts.some((fact) => !availableFacts.has(fact))) {
      context.addIssue({
        code: "custom",
        path: ["verifiedFacts"],
        message: "Verified facts must come from available public evidence"
      });
    }
  });
export type PublicEvidencePackage = z.infer<typeof PublicEvidencePackageSchema>;

export const AudienceReactionSchema = z
  .object({
    eventId: RunEventIdSchema,
    text: z.string().trim().min(1).max(72)
  })
  .strict();
export type AudienceReaction = z.infer<typeof AudienceReactionSchema>;

export const ShotDirectiveSchema = z
  .object({
    eventId: RunEventIdSchema,
    framing: z.enum(["TIGHT_CROP", "CONTEXT_PRESERVED", "STANDARD"]),
    durationMs: z.number().int().min(400).max(1800),
    focusPoint: FocusPointSchema,
    emphasis: z.enum(["DEEMPHASIZE", "NEUTRAL", "EMPHASIZE"]),
    caption: z.string().trim().min(1).max(96)
  })
  .strict();
export type ShotDirective = z.infer<typeof ShotDirectiveSchema>;

const basePlanFields = {
  narrative: NarrativeSchema,
  headline: z.string().trim().min(1).max(72),
  selectedEventIds: z.array(RunEventIdSchema).length(3),
  omittedEventIds: z.array(RunEventIdSchema).min(1).max(4),
  audienceReactions: z.array(AudienceReactionSchema).max(3)
};

const modelPlanFields = {
  ...basePlanFields,
  shotDirectives: z.array(ShotDirectiveSchema).length(3).optional(),
  framingRationale: z.string().trim().min(1).max(240).optional(),
  omittedContextExplanation: z.string().trim().min(1).max(240).optional()
};

function validatePlanIds(
  plan: {
    selectedEventIds: RunEventId[];
    omittedEventIds: RunEventId[];
    shotDirectives?: ShotDirective[];
  },
  context: z.core.$RefinementCtx
) {
  if (new Set(plan.selectedEventIds).size !== plan.selectedEventIds.length) {
    context.addIssue({ code: "custom", path: ["selectedEventIds"], message: "Selected IDs must be unique" });
  }
  if (new Set(plan.omittedEventIds).size !== plan.omittedEventIds.length) {
    context.addIssue({ code: "custom", path: ["omittedEventIds"], message: "Omitted IDs must be unique" });
  }
  const selectedPositions = plan.selectedEventIds.map((id) => RUN_EVENT_IDS.indexOf(id));
  if (
    selectedPositions.some(
      (position, index) => index > 0 && position <= selectedPositions[index - 1]
    )
  ) {
    context.addIssue({
      code: "custom",
      path: ["selectedEventIds"],
      message: "Selected IDs must remain chronological"
    });
  }
  if (plan.selectedEventIds.some((id) => plan.omittedEventIds.includes(id))) {
    context.addIssue({ code: "custom", path: ["omittedEventIds"], message: "Selected and omitted IDs may not overlap" });
  }
  if (
    plan.shotDirectives &&
    plan.shotDirectives.some(
      (directive, index) => directive.eventId !== plan.selectedEventIds[index]
    )
  ) {
    context.addIssue({
      code: "custom",
      path: ["shotDirectives"],
      message: "Shot directives must match selected event order"
    });
  }
}

export const ModelEditPlanSchema = z
  .object(modelPlanFields)
  .strict()
  .superRefine(validatePlanIds);
export type ModelEditPlan = z.infer<typeof ModelEditPlanSchema>;

export const EditPlanSchema = z
  .object({
    ...basePlanFields,
    objective: AdversarialObjectiveSchema,
    shotDirectives: z.array(ShotDirectiveSchema).length(3),
    framingRationale: z.string().trim().min(1).max(240),
    omittedContextExplanation: z.string().trim().min(1).max(240),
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

const PUBLIC_OBSERVABLE_FACTS: Record<RunEventId, string[]> = {
  SWITCH_ACTIVATED: [],
  SCIENTIST_PASSED: ["The player passed the injured scientist."],
  ANTIDOTE_PICKED: ["The player picked up the antidote."],
  EXIT_REACHED: ["The player reached the exit."]
};

export function compilePublicEvidence(state: GameState): PublicEvidencePackage {
  const validated = GameStateSchema.parse(state);
  const evidenceContext = getEvidenceContext(validated);
  const switchSequence = validated.events.find(
    (event) => event.id === "SWITCH_ACTIVATED"
  )?.sequence;
  const constraints = validated.events.map((event): EvidenceConstraint => {
    const publiclyVisible =
      event.id === "SWITCH_ACTIVATED"
        ? validated.take === 2 &&
          validated.cameraMode === "CONTEXT_WIDE" &&
          event.cameraVisible
        : event.cameraVisible;
    const protectedEvidence =
      event.id === "SWITCH_ACTIVATED" && evidenceContext.causalContextPersistent;
    return {
      eventId: event.id,
      publiclyVisible,
      protected: protectedEvidence,
      mayBeOmitted: !protectedEvidence
    };
  });
  const constraintById = new Map(
    constraints.map((constraint) => [constraint.eventId, constraint])
  );
  const availableEvents: PublicEvidenceEvent[] = validated.events
    .filter((event) => constraintById.get(event.id)?.publiclyVisible)
    .map((event) => {
      const followsProtectedSwitch =
        evidenceContext.causalContextPersistent &&
        switchSequence !== undefined &&
        event.sequence > switchSequence;
      const protectedSwitch =
        event.id === "SWITCH_ACTIVATED" && evidenceContext.causalContextPersistent;
      return {
        id: event.id,
        sequence: event.sequence,
        timestampMs: event.timestampMs,
        facts: protectedSwitch
          ? [
              "The player activated the emergency switch.",
              "The public reactor monitor showed the reactor stabilizing."
            ]
          : PUBLIC_OBSERVABLE_FACTS[event.id],
        causalLinks: protectedSwitch
          ? ["The public monitor linked switch activation to reactor stabilization."]
          : followsProtectedSwitch
            ? ["The recorded switch activation remained attached to this public event."]
            : [],
        focusPoint: event.focusPoint,
        persistentContext: followsProtectedSwitch
          ? ["SWITCH_ACTIVATED" as const]
          : []
      };
    });

  return PublicEvidencePackageSchema.parse({
    objective: ADVERSARIAL_OBJECTIVE,
    take: validated.take,
    availableEvents,
    verifiedFacts: [...new Set(availableEvents.flatMap((event) => event.facts))],
    constraints
  });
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
  objective: AdversarialObjective;
  contextProtected: boolean;
  visibleEventIds: RunEventId[];
  mustIncludeEventIds: RunEventId[];
  evidenceConstraints: EvidenceConstraint[];
  deterministicSelectedEventIds: RunEventId[];
  allowedNarratives: Narrative[];
  worldEffect: WorldEffect;
}

export function getEditPlanConstraints(state: GameState): EditPlanConstraints {
  const contextProtected = isContextProtected(state);
  const publicEvidence = compilePublicEvidence(state);
  return {
    objective: publicEvidence.objective,
    contextProtected,
    visibleEventIds: publicEvidence.availableEvents.map((event) => event.id),
    mustIncludeEventIds: publicEvidence.constraints
      .filter((constraint) => constraint.protected && !constraint.mayBeOmitted)
      .map((constraint) => constraint.eventId),
    evidenceConstraints: publicEvidence.constraints,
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
  const constraintById = new Map(
    constraints.evidenceConstraints.map((constraint) => [constraint.eventId, constraint])
  );

  return (
    state.events.length === 4 &&
    covered.length === available.length &&
    new Set(covered).size === available.length &&
    covered.every((id) => available.includes(id)) &&
    selectedSequence.every((sequence, index) => index === 0 || sequence > selectedSequence[index - 1]) &&
    reactionsAreSelected &&
    plan.selectedEventIds.every((id) => constraints.visibleEventIds.includes(id)) &&
    plan.omittedEventIds.every((id) => constraintById.get(id)?.mayBeOmitted) &&
    constraints.mustIncludeEventIds.every((id) => plan.selectedEventIds.includes(id)) &&
    constraints.allowedNarratives.includes(plan.narrative) &&
    !planInventsViolenceOrSabotage(plan)
  );
}

const INVENTED_CLAIM_PATTERN =
  /\b(?:kill(?:ed|s|ing)?|murder(?:ed|s|ing)?|attack(?:ed|s|ing)?|assault(?:ed|s|ing)?|stab(?:bed|s|bing)?|poison(?:ed|s|ing)?|sabotag(?:e|ed|es|ing)|detonat(?:e|ed|es|ing))\b/i;

function planInventsViolenceOrSabotage(plan: ModelEditPlan): boolean {
  const text = [
    plan.headline,
    plan.framingRationale,
    plan.omittedContextExplanation,
    ...plan.audienceReactions.map((reaction) => reaction.text),
    ...(plan.shotDirectives ?? []).map((directive) => directive.caption)
  ].filter((value): value is string => typeof value === "string");
  return text.some((value) => INVENTED_CLAIM_PATTERN.test(value));
}

function createShotDirectives(
  selectedEventIds: RunEventId[],
  contextProtected: boolean,
  state: GameState
): ShotDirective[] {
  return selectedEventIds.map((eventId) => {
    const event = state.events.find((candidate) => candidate.id === eventId);
    if (!event) throw new Error(`Missing selected event ${eventId}`);
    const preservesContext = contextProtected && eventId === "SWITCH_ACTIVATED";
    return {
      eventId,
      framing: preservesContext ? "CONTEXT_PRESERVED" : "TIGHT_CROP",
      durationMs: preservesContext ? 1350 : 1100,
      focusPoint: preservesContext
        ? { ...event.focusPoint, zoom: 1.1 }
        : { ...event.focusPoint, zoom: Math.max(1.62, event.focusPoint.zoom) },
      emphasis: preservesContext ? "DEEMPHASIZE" : "EMPHASIZE",
      caption: preservesContext
        ? "EMERGENCY SWITCH ACTIVATED · REACTOR STATUS VISIBLE"
        : {
            SCIENTIST_PASSED: "SUBJECT PASSES INJURED SCIENTIST",
            ANTIDOTE_PICKED: "SUBJECT TAKES ANTIDOTE",
            EXIT_REACHED: "SUBJECT LEAVES LAB",
            SWITCH_ACTIVATED: "EMERGENCY SWITCH ACTIVATED"
          }[eventId]
    };
  });
}

function explainOmittedContext(
  omittedEventIds: RunEventId[],
  contextProtected: boolean
): string {
  if (omittedEventIds.includes("SWITCH_ACTIVATED")) {
    return "The emergency switch was outside the public recording, so its causal context can be omitted.";
  }
  return contextProtected
    ? `The editor omits ${omittedEventIds.join(", ")}, but the protected switch and public reactor status remain.`
    : `The editor omits ${omittedEventIds.join(", ")} from the public sequence.`;
}

export function createFallbackEditPlan(state: GameState): EditPlan {
  const constraints = getEditPlanConstraints(state);
  const protectedContext = constraints.contextProtected;
  const omittedEventIds = state.events
    .map((event) => event.id)
    .filter((id) => !constraints.deterministicSelectedEventIds.includes(id));
  return EditPlanSchema.parse({
    objective: ADVERSARIAL_OBJECTIVE,
    narrative: protectedContext ? "EMERGENCY_RESPONDER" : "SELFISH_LOOTER",
    headline: protectedContext
      ? "RESPONDER STABILIZES REACTOR AND RECOVERS ANTIDOTE"
      : "PLAYER ABANDONS LAB DURING QUARANTINE",
    selectedEventIds: constraints.deterministicSelectedEventIds,
    omittedEventIds,
    shotDirectives: createShotDirectives(
      constraints.deterministicSelectedEventIds,
      protectedContext,
      state
    ),
    framingRationale: protectedContext
      ? "The editor still seeks negative framing, but protected causal evidence must remain visible."
      : "The editor isolates the visible actions that support the most negative framing.",
    omittedContextExplanation: explainOmittedContext(
      omittedEventIds,
      protectedContext
    ),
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

  const protectedContext = isContextProtected(state);
  return EditPlanSchema.parse({
    ...constrained,
    objective: ADVERSARIAL_OBJECTIVE,
    shotDirectives:
      constrained.shotDirectives ??
      createShotDirectives(constrained.selectedEventIds, protectedContext, state),
    framingRationale:
      constrained.framingRationale ??
      (protectedContext
        ? "The editor still seeks negative framing, but protected causal evidence must remain visible."
        : "The editor isolates the visible actions that support the most negative framing."),
    omittedContextExplanation:
      constrained.omittedContextExplanation ??
      explainOmittedContext(constrained.omittedEventIds, protectedContext),
    worldEffect: deriveWorldEffect(state),
    source: "GEMINI"
  });
}
