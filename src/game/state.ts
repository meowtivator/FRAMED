import {
  appendRunEvent,
  isContextProtected,
  type GameState,
  type RunEvent,
  type RunEventId
} from "../shared/contracts";

const EVENT_DETAILS: Record<
  RunEventId,
  Pick<RunEvent, "facts" | "causalLinks" | "focusPoint">
> = {
  SWITCH_ACTIVATED: {
    facts: ["The player activated the emergency switch.", "The reactor stabilized."],
    causalLinks: ["The switch activation prevented the reactor explosion."],
    focusPoint: { x: 400, y: 505, zoom: 1.45 }
  },
  SCIENTIST_PASSED: {
    facts: ["The player moved past the injured scientist."],
    causalLinks: ["The player was moving toward the quarantine antidote."],
    focusPoint: { x: 640, y: 410, zoom: 1.55 }
  },
  ANTIDOTE_PICKED: {
    facts: ["The player recovered the quarantine antidote."],
    causalLinks: ["The antidote was required at the quarantine gate."],
    focusPoint: { x: 1050, y: 485, zoom: 1.45 }
  },
  EXIT_REACHED: {
    facts: ["The player reached the quarantine exit."],
    causalLinks: ["Evacuation followed stabilization and antidote recovery."],
    focusPoint: { x: 970, y: 205, zoom: 1.35 }
  }
};

export function appendMissionEvent(
  state: GameState,
  id: RunEventId,
  elapsedMs: number
): GameState {
  const previousTimestamp = state.events.at(-1)?.timestampMs ?? 0;
  const details = EVENT_DETAILS[id];
  const protectedContext = id !== "SWITCH_ACTIVATED" && isContextProtected(state);
  const keepsPublicRecord = protectedContext && (id === "ANTIDOTE_PICKED" || id === "EXIT_REACHED");
  return appendRunEvent(state, {
    id,
    timestampMs: Math.max(previousTimestamp, Math.round(elapsedMs)),
    cameraVisible:
      id !== "SWITCH_ACTIVATED" ||
      (state.take === 2 && state.cameraMode === "CONTEXT_WIDE"),
    facts: keepsPublicRecord
      ? [
          ...details.facts,
          id === "ANTIDOTE_PICKED"
            ? "The public monitor still showed the stabilized reactor."
            : "CCTV and the public monitor preserved the stabilized-reactor emergency sequence."
        ]
      : details.facts,
    causalLinks: keepsPublicRecord
      ? [
          ...details.causalLinks,
          id === "ANTIDOTE_PICKED"
            ? "The recorded switch activation preceded recovery in the same run."
            : "Switch activation, recovery, and exit formed one continuous response."
        ]
      : details.causalLinks,
    focusPoint: details.focusPoint
  });
}
