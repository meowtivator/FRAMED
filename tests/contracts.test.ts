import { describe, expect, it } from "vitest";
import {
  ADVERSARIAL_OBJECTIVE,
  appendRunEvent,
  compilePublicEvidence,
  createFallbackEditPlan,
  createGeminiEditPlan,
  createInitialGameState,
  deriveWorldEffect,
  EditPlanSchema,
  getEvidenceContext,
  getEditPlanConstraints,
  isContextProtected,
  PublicEvidencePackageSchema,
  type EvidenceSetup,
  type GameState,
  type RunEventId
} from "../src/shared/contracts";

const focusPoint = { x: 640, y: 360, zoom: 1.4 };

function completedState(take: 1 | 2, setup: Partial<EvidenceSetup> = {}): GameState {
  const initial = createInitialGameState(take, setup);
  return ([
    "SWITCH_ACTIVATED",
    "SCIENTIST_PASSED",
    "ANTIDOTE_PICKED",
    "EXIT_REACHED"
  ] as RunEventId[]).reduce(
    (state, id, index) =>
      appendRunEvent(state, {
        id,
        timestampMs: index * 500,
        cameraVisible:
          id !== "SWITCH_ACTIVATED" ||
          (take === 2 && initial.cameraMode === "CONTEXT_WIDE"),
        facts: [id],
        causalLinks: [],
        focusPoint
      }),
    initial
  );
}

describe("shared contracts", () => {
  it("creates deterministic initial states", () => {
    expect(createInitialGameState(1)).toMatchObject({
      take: 1,
      reactorStable: false,
      antidoteTaken: false,
      cameraMode: "BLIND_SPOT",
      publicMonitorEnabled: false,
      events: []
    });
    expect(isContextProtected(createInitialGameState(1))).toBe(false);
    expect(isContextProtected(createInitialGameState(2))).toBe(false);
  });

  it("protects context only when Take 2 records the switch and publishes reactor status", () => {
    const cctvOnly = completedState(2, {
      cameraMode: "CONTEXT_WIDE",
      publicMonitorEnabled: false
    });
    const monitorOnly = completedState(2, {
      cameraMode: "BLIND_SPOT",
      publicMonitorEnabled: true
    });
    const both = completedState(2, {
      cameraMode: "CONTEXT_WIDE",
      publicMonitorEnabled: true
    });

    expect(isContextProtected(completedState(1))).toBe(false);
    expect(isContextProtected(cctvOnly)).toBe(false);
    expect(isContextProtected(monitorOnly)).toBe(false);
    expect(isContextProtected(both)).toBe(true);
    expect(getEvidenceContext(both)).toEqual({
      switchRecorded: true,
      reactorStatusPublic: true,
      causalContextPersistent: true
    });
  });

  it("derives switch camera visibility from the evidence setup", () => {
    expect(completedState(1).events[0].cameraVisible).toBe(false);
    expect(completedState(2).events[0].cameraVisible).toBe(true);
    expect(
      completedState(2, { cameraMode: "BLIND_SPOT" }).events[0].cameraVisible
    ).toBe(false);
  });

  it("compiles only sanitized public evidence without leaking internal facts", () => {
    const state = completedState(1);
    state.events[0].facts = ["SENTINEL_HIDDEN_SWITCH_FACT"];
    state.events[0].causalLinks = ["SENTINEL_HIDDEN_SWITCH_LINK"];
    state.events[2].facts = ["SENTINEL_INTERNAL_GATE_FACT"];
    state.events[2].causalLinks = ["SENTINEL_INTERNAL_GATE_LINK"];

    const evidence = compilePublicEvidence(state);
    const serialized = JSON.stringify(evidence);

    expect(PublicEvidencePackageSchema.safeParse(evidence).success).toBe(true);
    expect(evidence.availableEvents.map((event) => event.id)).toEqual([
      "SCIENTIST_PASSED",
      "ANTIDOTE_PICKED",
      "EXIT_REACHED"
    ]);
    expect(evidence.availableEvents.every((event) => event.causalLinks.length === 0)).toBe(true);
    expect(evidence.verifiedFacts).toEqual([
      "The player passed the injured scientist.",
      "The player picked up the antidote.",
      "The player reached the exit."
    ]);
    expect(serialized).not.toContain("SENTINEL_");
  });

  it("uses the same adversarial objective for both takes", () => {
    const firstEvidence = compilePublicEvidence(completedState(1));
    const secondEvidence = compilePublicEvidence(completedState(2));
    const firstPlan = createFallbackEditPlan(completedState(1));
    const secondPlan = createFallbackEditPlan(completedState(2));

    expect(firstEvidence.objective).toBe(ADVERSARIAL_OBJECTIVE);
    expect(secondEvidence.objective).toBe(ADVERSARIAL_OBJECTIVE);
    expect(firstPlan.objective).toBe(ADVERSARIAL_OBJECTIVE);
    expect(secondPlan.objective).toBe(ADVERSARIAL_OBJECTIVE);
  });

  it("makes only protected Take 2 switch evidence persistent and non-omittable", () => {
    const first = compilePublicEvidence(completedState(1));
    const second = compilePublicEvidence(completedState(2));
    const firstSwitch = first.constraints.find(
      (constraint) => constraint.eventId === "SWITCH_ACTIVATED"
    );
    const secondSwitch = second.constraints.find(
      (constraint) => constraint.eventId === "SWITCH_ACTIVATED"
    );

    expect(firstSwitch).toEqual({
      eventId: "SWITCH_ACTIVATED",
      publiclyVisible: false,
      protected: false,
      mayBeOmitted: true
    });
    expect(secondSwitch).toEqual({
      eventId: "SWITCH_ACTIVATED",
      publiclyVisible: true,
      protected: true,
      mayBeOmitted: false
    });
    expect(second.availableEvents[0]).toMatchObject({
      id: "SWITCH_ACTIVATED",
      persistentContext: []
    });
    expect(second.availableEvents[0].facts).toContain(
      "The public reactor monitor showed the reactor stabilizing."
    );
    expect(second.availableEvents[0].causalLinks.length).toBeGreaterThan(0);
    expect(second.availableEvents.slice(1).every((event) =>
      event.persistentContext.includes("SWITCH_ACTIVATED")
    )).toBe(true);
    expect(second.availableEvents.slice(1).every((event) => event.causalLinks.length > 0)).toBe(true);
    expect(getEditPlanConstraints(completedState(2)).mustIncludeEventIds).toEqual([
      "SWITCH_ACTIVATED"
    ]);
  });

  it("records only the fixed chronological event order", () => {
    const state = createInitialGameState(1);
    expect(() =>
      appendRunEvent(state, {
        id: "ANTIDOTE_PICKED",
        timestampMs: 1,
        cameraVisible: true,
        facts: ["invalid order"],
        causalLinks: [],
        focusPoint
      })
    ).toThrow(/Expected SWITCH_ACTIVATED/);
    expect(completedState(1).events.map((event) => event.id)).toEqual([
      "SWITCH_ACTIVATED",
      "SCIENTIST_PASSED",
      "ANTIDOTE_PICKED",
      "EXIT_REACHED"
    ]);
  });

  it("derives protected context and world effects without model control", () => {
    expect(deriveWorldEffect(completedState(1))).toBe("NPC_DISTRUST");
    expect(deriveWorldEffect(completedState(2))).toBe("NPC_TRUST");
    expect(
      deriveWorldEffect(completedState(2, { publicMonitorEnabled: false }))
    ).toBe("NPC_DISTRUST");
  });

  it("builds contract-valid deterministic fallback plans", () => {
    const first = createFallbackEditPlan(completedState(1));
    const second = createFallbackEditPlan(completedState(2));
    expect(EditPlanSchema.safeParse(first).success).toBe(true);
    expect(first.omittedEventIds).toEqual(["SWITCH_ACTIVATED"]);
    expect(second.selectedEventIds).toEqual([
      "SWITCH_ACTIVATED",
      "ANTIDOTE_PICKED",
      "EXIT_REACHED"
    ]);
    expect(first.shotDirectives.map((directive) => directive.eventId)).toEqual(
      first.selectedEventIds
    );
    expect(second.shotDirectives[0]).toMatchObject({
      eventId: "SWITCH_ACTIVATED",
      framing: "CONTEXT_PRESERVED",
      durationMs: 1350,
      emphasis: "DEEMPHASIZE",
      caption: "EMERGENCY SWITCH ACTIVATED · REACTOR STATUS VISIBLE"
    });
    expect(second.shotDirectives[0].focusPoint).toEqual({
      ...focusPoint,
      zoom: 1.1
    });
    expect(first.shotDirectives.every((directive) =>
      directive.durationMs >= 400 && directive.durationMs <= 1800
    )).toBe(true);
    expect(first.framingRationale).toBeTruthy();
    expect(first.omittedContextExplanation).toContain("emergency switch");
    expect(getEditPlanConstraints(completedState(2))).toMatchObject({
      contextProtected: true,
      mustIncludeEventIds: ["SWITCH_ACTIVATED"],
      allowedNarratives: ["EMERGENCY_RESPONDER"],
      worldEffect: "NPC_TRUST"
    });
  });

  it("rejects invented or reordered model events", () => {
    const state = completedState(1);
    const valid = {
      narrative: "SELFISH_LOOTER",
      headline: "A bounded headline",
      selectedEventIds: ["SCIENTIST_PASSED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
      omittedEventIds: ["SWITCH_ACTIVATED"],
      audienceReactions: []
    };
    expect(() =>
      createGeminiEditPlan({ ...valid, selectedEventIds: ["EXIT_REACHED", "ANTIDOTE_PICKED", "SCIENTIST_PASSED"] }, state, false)
    ).toThrow();
    expect(() =>
      createGeminiEditPlan({ ...valid, selectedEventIds: ["INVENTED", "ANTIDOTE_PICKED", "EXIT_REACHED"] }, state, false)
    ).toThrow();
    expect(() =>
      createGeminiEditPlan({ ...valid, headline: "PLAYER MURDERED THE SCIENTIST" }, state, false)
    ).toThrow(/violates the event timeline/);
  });

  it("rejects incomplete shot steering and directives outside selected order", () => {
    const plan = createFallbackEditPlan(completedState(1));
    expect(EditPlanSchema.safeParse({
      ...plan,
      shotDirectives: plan.shotDirectives.map((directive, index) =>
        index === 0 ? { ...directive, durationMs: 399 } : directive
      )
    }).success).toBe(false);
    expect(EditPlanSchema.safeParse({
      ...plan,
      shotDirectives: [...plan.shotDirectives].reverse()
    }).success).toBe(false);
    expect(EditPlanSchema.safeParse({
      ...plan,
      selectedEventIds: [...plan.selectedEventIds].reverse(),
      shotDirectives: [...plan.shotDirectives].reverse()
    }).success).toBe(false);
  });

  it("rejects a model plan that removes protected causal context", () => {
    expect(() =>
      createGeminiEditPlan(
        {
          narrative: "EMERGENCY_RESPONDER",
          headline: "A hostile crop",
          selectedEventIds: ["SCIENTIST_PASSED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
          omittedEventIds: ["SWITCH_ACTIVATED"],
          audienceReactions: []
        },
        completedState(2),
        false
      )
    ).toThrow(/violates the event timeline/);
  });
});
