import { describe, expect, it } from "vitest";
import {
  appendRunEvent,
  createFallbackEditPlan,
  createGeminiEditPlan,
  createInitialGameState,
  deriveWorldEffect,
  EditPlanSchema,
  getEvidenceContext,
  getEditPlanConstraints,
  isContextProtected,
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
  });

  it("rejects a model plan that removes protected causal context", () => {
    expect(() =>
      createGeminiEditPlan(
        {
          narrative: "SELFISH_LOOTER",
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
