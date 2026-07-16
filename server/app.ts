import { existsSync } from "node:fs";
import path from "node:path";
import express, {
  type ErrorRequestHandler,
  type NextFunction,
  type Request,
  type Response
} from "express";
import { z } from "zod";
import {
  EditPlanSchema,
  GameStateSchema,
  createFallbackEditPlan
} from "../src/shared/contracts.js";
import {
  FallbackEditPlanner,
  GeminiEditPlanner,
  type EditPlanner,
  type GenerateContent,
  type PlannerLogger
} from "./planners.js";
import {
  DisabledReconstructionRenderer,
  OptionalOmniRenderer,
  ReconstructionInputSchema,
  ReconstructionResultSchema,
  createGoogleOmniGenerator,
  type GenerateOmniVideo,
  type ReconstructionRenderer
} from "./reconstruction.js";

const EditPlanRequestSchema = z.object({ state: GameStateSchema }).strict();

export interface AppOptions {
  env?: NodeJS.ProcessEnv;
  planner?: EditPlanner;
  generateContent?: GenerateContent;
  generateOmniVideo?: GenerateOmniVideo;
  reconstructionRenderer?: ReconstructionRenderer;
  logger?: PlannerLogger;
  staticDir?: string | false;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  const env = options.env ?? process.env;
  const logger = options.logger ?? console;
  const planner =
    options.planner ?? createPlannerFromEnv(env, options.generateContent, logger);
  const reconstructionRenderer =
    options.reconstructionRenderer ??
    createReconstructionRendererFromEnv(env, options.generateOmniVideo, logger);

  app.disable("x-powered-by");
  app.post(
    "/api/reconstruction",
    express.json({ limit: "1mb" }),
    async (request, response) => {
      const parsed = ReconstructionInputSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({
          error: "INVALID_RECONSTRUCTION_INPUT",
          message: "A valid edit plan and one image data URL are required"
        });
        return;
      }

      try {
        const result = ReconstructionResultSchema.safeParse(
          await reconstructionRenderer.createReconstruction(parsed.data)
        );
        if (!result.success) {
          logger.warn("[reconstruction] renderer returned invalid output; local broadcast remains active", {
            issueCount: result.error.issues.length
          });
          response.json({ status: "FAILED", source: "OMNI" });
          return;
        }
        response.json(result.data);
      } catch (error) {
        logger.warn("[reconstruction] renderer failed; local broadcast remains active", {
          errorType: error instanceof Error ? error.name : "UnknownError"
        });
        response.json({ status: "FAILED", source: "OMNI" });
      }
    }
  );
  app.use(express.json({ limit: "32kb" }));

  app.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  app.post("/api/edit-plan", async (request, response) => {
    const parsed = EditPlanRequestSchema.safeParse(request.body);
    if (!parsed.success || parsed.data.state.events.length !== 4) {
      logger.warn("[edit-plan] rejected invalid or incomplete game state", {
        issueCount: parsed.success ? 1 : parsed.error.issues.length
      });
      response.status(400).json({
        error: "INVALID_GAME_STATE",
        message: "A complete, valid four-event game state is required"
      });
      return;
    }

    try {
      const result = EditPlanSchema.safeParse(
        await planner.createEditPlan(parsed.data.state)
      );
      const plan = result.success
        ? result.data
        : createFallbackEditPlan(parsed.data.state);

      if (!result.success) {
        logger.warn("[edit-plan] planner returned an invalid plan; using fallback", {
          issueCount: result.error.issues.length
        });
      }
      response.json(plan);
    } catch (error) {
      logger.warn("[edit-plan] planner failed; using fallback", {
        errorType: error instanceof Error ? error.name : "UnknownError"
      });
      response.json(createFallbackEditPlan(parsed.data.state));
    }
  });

  const staticDir =
    options.staticDir === false
      ? false
      : options.staticDir ?? path.resolve(process.cwd(), "dist");
  if (staticDir) {
    app.use(express.static(staticDir));
    const indexFile = path.join(staticDir, "index.html");
    if (existsSync(indexFile)) {
      app.get("/{*splat}", (request, response, next) => {
        if (request.path.startsWith("/api/") || !request.accepts("html")) {
          next();
          return;
        }
        response.sendFile(indexFile);
      });
    }
  }

  app.use((_request, response) => {
    response.status(404).json({ error: "NOT_FOUND" });
  });

  const errorHandler: ErrorRequestHandler = (
    error: unknown,
    _request: Request,
    response: Response,
    _next: NextFunction
  ) => {
    if (error instanceof SyntaxError) {
      response.status(400).json({
        error: "INVALID_JSON",
        message: "Request body must be valid JSON"
      });
      return;
    }

    logger.error("[http] unhandled request error", {
      errorType: error instanceof Error ? error.name : "UnknownError"
    });
    response.status(500).json({ error: "INTERNAL_ERROR" });
  };
  app.use(errorHandler);

  return app;
}

export function createPlannerFromEnv(
  env: NodeJS.ProcessEnv,
  generateContent?: GenerateContent,
  logger: PlannerLogger = console
): EditPlanner {
  if (!readFlag(env.ENABLE_GEMINI, true)) {
    logger.info("[edit-plan] Gemini disabled; deterministic fallback active");
    return new FallbackEditPlanner();
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();
  if ((!apiKey && !generateContent) || !model) {
    logger.warn("[edit-plan] Gemini configuration incomplete; deterministic fallback active");
    return new FallbackEditPlanner();
  }

  const configuredTimeout = Number(env.GEMINI_TIMEOUT_MS);
  return new GeminiEditPlanner({
    apiKey,
    model,
    timeoutMs:
      Number.isFinite(configuredTimeout) && configuredTimeout > 0
        ? configuredTimeout
        : 6000,
    demoMode: readFlag(env.DEMO_MODE, true),
    generateContent,
    logger
  });
}

export function createReconstructionRendererFromEnv(
  env: NodeJS.ProcessEnv,
  generateOmniVideo?: GenerateOmniVideo,
  logger: PlannerLogger = console
): ReconstructionRenderer {
  if (!readFlag(env.ENABLE_OMNI, false)) {
    return new DisabledReconstructionRenderer();
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.OMNI_MODEL?.trim();
  if ((!apiKey && !generateOmniVideo) || !model) {
    logger.warn("[reconstruction] Omni configuration incomplete; renderer disabled");
    return new DisabledReconstructionRenderer();
  }

  const configuredTimeout = Number(env.OMNI_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(configuredTimeout) && configuredTimeout > 0
      ? configuredTimeout
      : 30_000;
  return new OptionalOmniRenderer({
    model,
    timeoutMs,
    generateVideo:
      generateOmniVideo ?? createGoogleOmniGenerator(apiKey!, timeoutMs),
    logger
  });
}

function readFlag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === "") return fallback;
  return value.trim().toLowerCase() === "true";
}
