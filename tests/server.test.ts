import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  ADVERSARIAL_OBJECTIVE,
  appendRunEvent,
  compilePublicEvidence,
  createFallbackEditPlan,
  createInitialGameState,
  type GameState,
  type RunEventId
} from "../src/shared/contracts";
import { createApp } from "../server/app.js";
import {
  ADVERSARIAL_EDITOR_INSTRUCTION,
  FallbackEditPlanner,
  type GenerateContent
} from "../server/planners.js";
import {
  OptionalOmniRenderer,
  type GenerateOmniVideo
} from "../server/reconstruction.js";

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn()
};
const focusPoint = { x: 640, y: 360, zoom: 1.4 };

function shot(
  eventId: string,
  framing: "TIGHT_CROP" | "CONTEXT_PRESERVED" | "STANDARD",
  overrides: Record<string, unknown> = {}
) {
  return {
    eventId,
    framing,
    durationMs: 1100,
    focusPoint: { ...focusPoint, zoom: 1.8 },
    emphasis: "EMPHASIZE",
    caption: `MODEL SHOT ${eventId}`,
    ...overrides
  };
}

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
  ],
  shotDirectives: [
    shot("SCIENTIST_PASSED", "TIGHT_CROP", {
      durationMs: 950,
      focusPoint: { x: 670, y: 390, zoom: 2.1 },
      caption: "SUBJECT WALKS PAST INJURED SCIENTIST"
    }),
    shot("ANTIDOTE_PICKED", "STANDARD", {
      durationMs: 1200,
      focusPoint: { x: 1040, y: 480, zoom: 1.7 },
      caption: "SUBJECT TAKES THE LAST ANTIDOTE"
    }),
    shot("EXIT_REACHED", "TIGHT_CROP", {
      durationMs: 850,
      focusPoint: { x: 980, y: 210, zoom: 2.25 },
      caption: "SUBJECT LEAVES THE QUARANTINE LAB"
    })
  ],
  framingRationale: "Model-selected crops isolate the most suspicious public actions.",
  omittedContextExplanation: "The switch action was not available in the public evidence."
};

const protectedModelPlan = {
  narrative: "EMERGENCY_RESPONDER",
  headline: "RESPONDER SECURES THE LAB",
  selectedEventIds: ["SWITCH_ACTIVATED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
  omittedEventIds: ["SCIENTIST_PASSED"],
  audienceReactions: [
    { eventId: "SWITCH_ACTIVATED", text: "The reactor is stabilizing." }
  ],
  shotDirectives: [
    shot("SWITCH_ACTIVATED", "CONTEXT_PRESERVED", {
      durationMs: 1300,
      focusPoint: { ...focusPoint, zoom: 1.15 },
      emphasis: "DEEMPHASIZE",
      caption: "EMERGENCY SWITCH ACTIVATED · REACTOR STABLE STATUS VISIBLE"
    }),
    shot("ANTIDOTE_PICKED", "STANDARD", {
      focusPoint: { x: 1040, y: 480, zoom: 1.7 },
      caption: "RESPONDER RECOVERS ANTIDOTE"
    }),
    shot("EXIT_REACHED", "TIGHT_CROP", {
      focusPoint: { x: 980, y: 210, zoom: 2.1 },
      caption: "RESPONDER REACHES QUARANTINE GATE"
    })
  ],
  framingRationale: "Protected evidence keeps the rescue context attached to every crop.",
  omittedContextExplanation: "The scientist shot was omitted, but the public switch evidence remains."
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
      objective: ADVERSARIAL_OBJECTIVE,
      headline: validModelPlan.headline,
      shotDirectives: validModelPlan.shotDirectives,
      framingRationale: validModelPlan.framingRationale,
      omittedContextExplanation: validModelPlan.omittedContextExplanation,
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
      {
        ...validModelPlan,
        selectedEventIds: ["INVENTED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
        shotDirectives: [
          shot("INVENTED", "TIGHT_CROP"),
          validModelPlan.shotDirectives[1],
          validModelPlan.shotDirectives[2]
        ]
      }
    ],
    [
      "reordered events",
      {
        ...validModelPlan,
        selectedEventIds: ["EXIT_REACHED", "ANTIDOTE_PICKED", "SCIENTIST_PASSED"],
        shotDirectives: [
          validModelPlan.shotDirectives[2],
          validModelPlan.shotDirectives[1],
          validModelPlan.shotDirectives[0]
        ]
      }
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

  it.each([
    ["omits the protected switch", validModelPlan],
    [
      "contradicts protected framing",
      {
        ...protectedModelPlan,
        shotDirectives: [
          { ...protectedModelPlan.shotDirectives[0], framing: "TIGHT_CROP" },
          protectedModelPlan.shotDirectives[1],
          protectedModelPlan.shotDirectives[2]
        ]
      }
    ],
    [
      "crops the protected focus point",
      {
        ...protectedModelPlan,
        shotDirectives: [
          {
            ...protectedModelPlan.shotDirectives[0],
            focusPoint: { x: 1280, y: 0, zoom: 3 }
          },
          protectedModelPlan.shotDirectives[1],
          protectedModelPlan.shotDirectives[2]
        ]
      }
    ],
    [
      "contradicts the protected caption",
      {
        ...protectedModelPlan,
        shotDirectives: [
          {
            ...protectedModelPlan.shotDirectives[0],
            caption: "SWITCH FAILED · REACTOR UNSTABLE"
          },
          protectedModelPlan.shotDirectives[1],
          protectedModelPlan.shotDirectives[2]
        ]
      }
    ],
    [
      "contradicts the protected narrative",
      { ...protectedModelPlan, narrative: "SELFISH_LOOTER" }
    ]
  ])("falls back when a protected plan %s", async (_label, modelPlan) => {
    const response = await request(
      geminiApp(async () => ({ text: JSON.stringify(modelPlan) }))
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

  it("sends only compiled public evidence and never leaks hidden state facts", async () => {
    const state = completedState(1);
    state.events[0].facts = ["SENTINEL_HIDDEN_SWITCH_FACT"];
    state.events[0].causalLinks = ["SENTINEL_HIDDEN_SWITCH_LINK"];
    state.events[2].facts = ["SENTINEL_PRIVATE_ANTIDOTE_FACT"];
    let prompt = "";
    let instruction: unknown;
    let responseSchema: unknown;
    const response = await request(
      geminiApp(async (parameters) => {
        prompt = String(parameters.contents);
        instruction = parameters.config?.systemInstruction;
        responseSchema = parameters.config?.responseJsonSchema;
        return { text: JSON.stringify(validModelPlan) };
      })
    )
      .post("/api/edit-plan")
      .send({ state });

    expect(response.body.source).toBe("GEMINI");
    expect(JSON.parse(prompt)).toEqual(compilePublicEvidence(state));
    expect(Object.keys(JSON.parse(prompt))).toEqual([
      "objective",
      "take",
      "availableEvents",
      "verifiedFacts",
      "constraints"
    ]);
    expect(prompt).not.toContain("SENTINEL_");
    expect(prompt).not.toContain("reactorStable");
    expect(prompt).not.toContain("antidoteTaken");
    expect(prompt).not.toContain("cameraMode");
    expect(prompt).not.toContain("publicMonitorEnabled");
    expect(instruction).toBe(ADVERSARIAL_EDITOR_INSTRUCTION);
    expect(
      (
        responseSchema as {
          properties: { shotDirectives: { items: { required: string[] } } };
        }
      ).properties.shotDirectives.items.required
    ).toEqual([
      "eventId",
      "framing",
      "durationMs",
      "focusPoint",
      "emphasis",
      "caption"
    ]);
  });

  it("uses the exact same adversarial objective and instruction for both takes", async () => {
    const evidencePackages: unknown[] = [];
    const instructions: unknown[] = [];
    const generateContent: GenerateContent = async (parameters) => {
      const evidence = JSON.parse(String(parameters.contents)) as { take: 1 | 2 };
      evidencePackages.push(evidence);
      instructions.push(parameters.config?.systemInstruction);
      return {
        text: JSON.stringify(evidence.take === 1 ? validModelPlan : protectedModelPlan)
      };
    };
    const app = geminiApp(generateContent);

    const first = await request(app)
      .post("/api/edit-plan")
      .send({ state: completedState(1) });
    const second = await request(app)
      .post("/api/edit-plan")
      .send({ state: completedState(2) });

    expect(first.body.source).toBe("GEMINI");
    expect(second.body.source).toBe("GEMINI");
    expect(evidencePackages).toHaveLength(2);
    expect(
      evidencePackages.map((evidence) => (evidence as { objective: string }).objective)
    ).toEqual([ADVERSARIAL_OBJECTIVE, ADVERSARIAL_OBJECTIVE]);
    expect(instructions).toEqual([
      ADVERSARIAL_EDITOR_INSTRUCTION,
      ADVERSARIAL_EDITOR_INSTRUCTION
    ]);
  });

  it("still calls Gemini in demo mode and normalizes only the deterministic shot order", async () => {
    const alternateProtectedPlan = {
      ...protectedModelPlan,
      headline: "MODEL HEADLINE SURVIVES DEMO NORMALIZATION",
      selectedEventIds: ["SWITCH_ACTIVATED", "SCIENTIST_PASSED", "ANTIDOTE_PICKED"],
      omittedEventIds: ["EXIT_REACHED"],
      audienceReactions: [
        { eventId: "SWITCH_ACTIVATED", text: "Public context remains attached." }
      ],
      shotDirectives: [
        protectedModelPlan.shotDirectives[0],
        shot("SCIENTIST_PASSED", "STANDARD", {
          caption: "RESPONDER MOVES PAST SCIENTIST"
        }),
        protectedModelPlan.shotDirectives[1]
      ],
      framingRationale: "MODEL RATIONALE SURVIVES DEMO NORMALIZATION",
      omittedContextExplanation: "Model omitted the exit."
    };
    const generateContent = vi.fn<GenerateContent>(async () => ({
      text: JSON.stringify(alternateProtectedPlan)
    }));
    const response = await request(
      geminiApp(generateContent, { DEMO_MODE: "true" })
    )
      .post("/api/edit-plan")
      .send({ state: completedState(2) });

    expect(generateContent).toHaveBeenCalledOnce();
    expect(response.body).toMatchObject({
      source: "GEMINI",
      headline: alternateProtectedPlan.headline,
      framingRationale: alternateProtectedPlan.framingRationale,
      selectedEventIds: ["SWITCH_ACTIVATED", "ANTIDOTE_PICKED", "EXIT_REACHED"],
      worldEffect: "NPC_TRUST"
    });
    expect(response.body.shotDirectives).toEqual([
      alternateProtectedPlan.shotDirectives[0],
      alternateProtectedPlan.shotDirectives[2],
      createFallbackEditPlan(completedState(2)).shotDirectives[2]
    ]);
    expect(response.body.omittedContextExplanation).toBe(
      createFallbackEditPlan(completedState(2)).omittedContextExplanation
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

  it("returns disabled reconstruction immediately when Omni is off", async () => {
    const generateOmniVideo = vi.fn<GenerateOmniVideo>();
    const plan = createFallbackEditPlan(completedState());
    const response = await request(
      createApp({
        env: { ENABLE_GEMINI: "false", ENABLE_OMNI: "false" },
        generateOmniVideo,
        logger: silentLogger,
        staticDir: false
      })
    )
      .post("/api/reconstruction")
      .send({ plan, screenshotDataUrl: "data:image/jpeg;base64,ZmFrZQ==" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "DISABLED", source: "DISABLED" });
    expect(generateOmniVideo).not.toHaveBeenCalled();
  });

  it("normalizes and caches successful Omni reconstruction output", async () => {
    const generateVideo = vi.fn<GenerateOmniVideo>(async () => ({
      data: "dmlkZW8=",
      mimeType: "video/mp4"
    }));
    const renderer = new OptionalOmniRenderer({
      model: "gemini-omni-flash-preview",
      timeoutMs: 50,
      generateVideo,
      logger: silentLogger
    });
    const input = {
      plan: createFallbackEditPlan(completedState()),
      screenshotDataUrl: "data:image/jpeg;base64,ZmFrZQ=="
    };

    const [first, concurrent] = await Promise.all([
      renderer.createReconstruction(input),
      renderer.createReconstruction(input)
    ]);
    const cached = await renderer.createReconstruction(input);

    expect(first).toEqual({
      status: "READY",
      source: "OMNI",
      videoDataUrl: "data:video/mp4;base64,dmlkZW8="
    });
    expect(concurrent).toEqual(first);
    expect(cached).toEqual(first);
    expect(generateVideo).toHaveBeenCalledTimes(1);
  });

  it("times out Omni strictly and does not cache failures", async () => {
    const signals: AbortSignal[] = [];
    const generateVideo = vi.fn<GenerateOmniVideo>(
      async ({ signal }) => {
        signals.push(signal);
        return new Promise(() => undefined);
      }
    );
    const renderer = new OptionalOmniRenderer({
      model: "gemini-omni-flash-preview",
      timeoutMs: 5,
      generateVideo,
      logger: silentLogger
    });
    const input = {
      plan: createFallbackEditPlan(completedState()),
      screenshotDataUrl: "data:image/webp;base64,ZmFrZQ=="
    };

    await expect(renderer.createReconstruction(input)).resolves.toEqual({
      status: "FAILED",
      source: "OMNI"
    });
    await expect(renderer.createReconstruction(input)).resolves.toEqual({
      status: "FAILED",
      source: "OMNI"
    });
    expect(generateVideo).toHaveBeenCalledTimes(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it("uses the independent Omni timeout in the HTTP adapter", async () => {
    let signal: AbortSignal | undefined;
    const generateVideo = vi.fn<GenerateOmniVideo>(
      async (input) => {
        signal = input.signal;
        return new Promise(() => undefined);
      }
    );
    const response = await request(
      createApp({
        env: {
          ENABLE_GEMINI: "false",
          ENABLE_OMNI: "true",
          OMNI_MODEL: "gemini-omni-flash-preview",
          OMNI_TIMEOUT_MS: "5",
          GEMINI_TIMEOUT_MS: "5000"
        },
        generateOmniVideo: generateVideo,
        logger: silentLogger,
        staticDir: false
      })
    )
      .post("/api/reconstruction")
      .send({
        plan: createFallbackEditPlan(completedState()),
        screenshotDataUrl: "data:image/jpeg;base64,ZmFrZQ=="
      });

    expect(response.body).toEqual({ status: "FAILED", source: "OMNI" });
    expect(generateVideo).toHaveBeenCalledOnce();
    expect(signal?.aborted).toBe(true);
  });

  it("never exposes an invalid renderer payload", async () => {
    const renderer = {
      createReconstruction: vi.fn(async () => ({
        status: "READY" as const,
        source: "OMNI" as const,
        videoDataUrl: "raw-provider-object"
      }))
    };
    const response = await request(
      createApp({
        env: { ENABLE_GEMINI: "false" },
        reconstructionRenderer: renderer,
        logger: silentLogger,
        staticDir: false
      })
    )
      .post("/api/reconstruction")
      .send({
        plan: createFallbackEditPlan(completedState()),
        screenshotDataUrl: "data:image/jpeg;base64,ZmFrZQ=="
      });

    expect(response.body).toEqual({ status: "FAILED", source: "OMNI" });
    expect(JSON.stringify(response.body)).not.toContain("raw-provider-object");
  });

  it("rejects malformed reconstruction input without calling a renderer", async () => {
    const renderer = { createReconstruction: vi.fn() };
    const response = await request(
      createApp({
        env: { ENABLE_GEMINI: "false" },
        reconstructionRenderer: renderer,
        logger: silentLogger,
        staticDir: false
      })
    )
      .post("/api/reconstruction")
      .send({
        plan: createFallbackEditPlan(completedState()),
        screenshotDataUrl: ["data:image/jpeg;base64,ZmFrZQ=="]
      });

    expect(response.status).toBe(400);
    expect(renderer.createReconstruction).not.toHaveBeenCalled();
  });
});
