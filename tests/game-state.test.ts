import { describe, expect, it } from "vitest";
import { appendMissionEvent } from "../src/game/state";
import {
  RUN_EVENT_IDS,
  createInitialGameState,
  isContextProtected,
  type EvidenceSetup,
  type GameState
} from "../src/shared/contracts";

const MATRIX = [
  [1, 1, "BLIND_SPOT", false, false, false],
  [2, 1, "BLIND_SPOT", true, false, false],
  [3, 1, "CONTEXT_WIDE", false, false, false],
  [4, 1, "CONTEXT_WIDE", true, false, false],
  [5, 2, "BLIND_SPOT", false, false, false],
  [6, 2, "BLIND_SPOT", true, false, false],
  [7, 2, "CONTEXT_WIDE", false, true, false],
  [8, 2, "CONTEXT_WIDE", true, true, true]
] as const;

function completeMission(state: GameState): GameState {
  return RUN_EVENT_IDS.reduce(
    (current, id, index) => appendMissionEvent(current, id, (index + 1) * 100),
    state
  );
}

describe("game mission event recording", () => {
  it.each(MATRIX)(
    "matrix %i: take %i, %s, monitor %s",
    (
      _case,
      take,
      cameraMode,
      publicMonitorEnabled,
      expectedSwitchVisible,
      expectedProtected
    ) => {
      const setup: EvidenceSetup = { cameraMode, publicMonitorEnabled };
      const completed = completeMission(createInitialGameState(take, setup));

      expect(completed.events.map((event) => event.id)).toEqual(RUN_EVENT_IDS);
      expect(completed.events[0].cameraVisible).toBe(expectedSwitchVisible);
      expect(isContextProtected(completed)).toBe(expectedProtected);
    }
  );

  it("persists public causal evidence through protected antidote and exit events", () => {
    const protectedRun = completeMission(
      createInitialGameState(2, {
        cameraMode: "CONTEXT_WIDE",
        publicMonitorEnabled: true
      })
    );
    const antidote = protectedRun.events[2];
    const exit = protectedRun.events[3];

    expect(antidote.facts).toContain(
      "The public monitor still showed the stabilized reactor."
    );
    expect(antidote.causalLinks).toContain(
      "The recorded switch activation preceded recovery in the same run."
    );
    expect(exit.facts).toContain(
      "CCTV and the public monitor preserved the stabilized-reactor emergency sequence."
    );
    expect(exit.causalLinks).toContain(
      "Switch activation, recovery, and exit formed one continuous response."
    );
  });
});
