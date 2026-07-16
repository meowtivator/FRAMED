import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  appendRunEvent,
  createFallbackEditPlan,
  createInitialGameState,
  type GameState,
  type RunEventId
} from "../src/shared/contracts";
import { createApp } from "../server/app.js";
import { FallbackEditPlanner, type GenerateContent } from "../server/planners.js";

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn()
};
const focusPoint = { x: 640, y: 360, zoom: 1.4 };

function completedState(take: 1 | 2 = 1): GameState {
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
        cameraVisible: state.cameraMode === "CONTEXT_WIDE" || id !== "SWITCH_ACTIVATED",
        facts: [id],
        causalLinks: [],
        focusPoint
      }),
    createInitialGameState(take)
  );
}

const validModelPlan = {
  narrative: "SELFISH_LOOTER",
  headline: "LAB WORKER LEAVES DURING QUARANTINE",
  selectedEventIds: ["SCIENTIST_PASSED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
  omittedEventIds: ["SWITCH_ACTIVATED"],
  audienceReactions: [
    { eventId: "SCIENTIST_PASSED", text: "They walked right past." }
  ]
};

function geminiApp(generateContent: GenerateContent, overrides: NodeJS.ProcessEnv = {}) {
  return createApp({
    env: {
      ENABLE_GEMINI: "true",
      GEMINI_API_KEY: "test-only-key",
      GEMINI_MODEL: "test-model",
      GEMINI_TIMEOUT_MS: "50",
      DEMO_MODE: "false",
      ...overrides
    },
    generateContent,
    logger: silentLogger,
    staticDir: false
  });
}

describe("backend", () => {
  it("reports health", async () => {
    const response = await request(createApp({ logger: silentLogger, staticDir: false })).get("/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("returns a validated Gemini plan for a valid request", async () => {
    const response = await request(
      geminiApp(async () => ({ text: JSON.stringify(validModelPlan) }))
    )
      .post("/api/edit-plan")
      .send({ state: completedState() });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      headline: validModelPlan.headline,
      source: "GEMINI",
      worldEffect: "NPC_DISTRUST"
    });
  });

  it("rejects malformed and incomplete game states", async () => {
    const app = createApp({ logger: silentLogger, staticDir: false });
    const malformed = await request(app)
      .post("/api/edit-plan")
      .send({ state: { take: "first" } });
    const incomplete = await request(app)
      .post("/api/edit-plan")
      .send({ state: createInitialGameState() });

    expect(malformed.status).toBe(400);
    expect(incomplete.status).toBe(400);
    expect(incomplete.body.error).toBe("INVALID_GAME_STATE");
  });

  it.each([
    [
      "invented IDs",
      { ...validModelPlan, selectedEventIds: ["INVENTED", "ANTIDOTE_PICKED", "EXIT_REACHED"] }
    ],
    [
      "reordered events",
      { ...validModelPlan, selectedEventIds: ["EXIT_REACHED", "ANTIDOTE_PICKED", "SCIENTIST_PASSED"] }
    ],
    ["invalid JSON", "not-json"]
  ])("falls back for %s", async (_label, modelOutput) => {
    const response = await request(
      geminiApp(async () => ({
        text: typeof modelOutput === "string" ? modelOutput : JSON.stringify(modelOutput)
      }))
    )
      .post("/api/edit-plan")
      .send({ state: completedState() });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      source: "FALLBACK",
      selectedEventIds: ["SCIENTIST_PASSED", "ANTIDOTE_PICKED", "EXIT_REACHED"]
    });
  });

  it("falls back when a model omits protected switch context", async () => {
    const response = await request(
      geminiApp(async () => ({ text: JSON.stringify(validModelPlan) }))
    )
      .post("/api/edit-plan")
      .send({ state: completedState(2) });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      narrative: "EMERGENCY_RESPONDER",
      source: "FALLBACK",
      selectedEventIds: ["SWITCH_ACTIVATED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
      worldEffect: "NPC_TRUST"
    });
  });

  it("sends state-backed evidence constraints before the model call", async () => {
    let prompt = "";
    const protectedModelPlan = {
      narrative: "EMERGENCY_RESPONDER",
      headline: "RESPONDER SECURES THE LAB",
      selectedEventIds: ["SWITCH_ACTIVATED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
      omittedEventIds: ["SCIENTIST_PASSED"],
      audienceReactions: [
        { eventId: "SWITCH_ACTIVATED", text: "The reactor is stabilizing." }
      ]
    };
    const response = await request(
      geminiApp(
        async (parameters) => {
          prompt = String(parameters.contents);
          return { text: JSON.stringify(protectedModelPlan) };
        },
        { DEMO_MODE: "true" }
      )
    )
      .post("/api/edit-plan")
      .send({ state: completedState(2) });

    expect(response.body.source).toBe("GEMINI");
    expect(prompt).toContain(
      '"visibleEventIds":["SWITCH_ACTIVATED","SCIENTIST_PASSED","ANTIDOTE_PICKED","EXIT_REACHED"]'
    );
    expect(prompt).toContain('"mustIncludeEventIds":["SWITCH_ACTIVATED"]');
    expect(prompt).toContain('"allowedNarratives":["EMERGENCY_RESPONDER"]');
    expect(prompt).toContain(
      'Demo mode required selectedEventIds: ["SWITCH_ACTIVATED","ANTIDOTE_PICKED","EXIT_REACHED"]'
    );
  });

  it("enforces timeout and falls back when the generator never resolves", async () => {
    const neverResolves: GenerateContent = () => new Promise(() => undefined);
    const response = await request(
      geminiApp(neverResolves, { GEMINI_TIMEOUT_MS: "5" })
    )
      .post("/api/edit-plan")
      .send({ state: completedState() });

    expect(response.status).toBe(200);
    expect(response.body.source).toBe("FALLBACK");
  });

  it("never calls Gemini when disabled", async () => {
    const generateContent = vi.fn(async () => ({ text: JSON.stringify(validModelPlan) }));
    const app = geminiApp(generateContent, { ENABLE_GEMINI: "false" });
    const firstState = completedState(1);
    const secondState = completedState(2);
    const first = await request(app)
      .post("/api/edit-plan")
      .send({ state: firstState });
    const second = await request(app)
      .post("/api/edit-plan")
      .send({ state: secondState });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body).toEqual(createFallbackEditPlan(firstState));
    expect(second.body).toEqual(createFallbackEditPlan(secondState));
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("provides a contract-valid deterministic fallback planner", async () => {
    await expect(new FallbackEditPlanner().createEditPlan(completedState())).resolves.toMatchObject({
      source: "FALLBACK",
      omittedEventIds: ["SWITCH_ACTIVATED"],
      worldEffect: "NPC_DISTRUST"
    });
  });
});
