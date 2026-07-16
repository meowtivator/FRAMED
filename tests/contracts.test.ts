import { describe, expect, it } from "vitest";
import {
  appendRunEvent,
  createFallbackEditPlan,
  createGeminiEditPlan,
  createInitialGameState,
  deriveWorldEffect,
  EditPlanSchema,
  isContextProtected,
  type GameState,
  type RunEventId
} from "../src/shared/contracts";

const focusPoint = { x: 640, y: 360, zoom: 1.4 };

function completedState(take: 1 | 2): GameState {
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
        cameraVisible: take === 2 || id !== "SWITCH_ACTIVATED",
        facts: [id],
        causalLinks: [],
        focusPoint
      }),
    createInitialGameState(take)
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
    expect(isContextProtected(createInitialGameState(2))).toBe(true);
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
});
