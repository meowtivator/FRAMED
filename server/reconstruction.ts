import { createHash } from "node:crypto";
import { GoogleGenAI, type Interactions } from "@google/genai";
import { z } from "zod";
import {
  EditPlanSchema,
  type EditPlan,
  type RunEventId
} from "../src/shared/contracts.js";
import type { PlannerLogger } from "./planners.js";

const MAX_VIDEO_BASE64_LENGTH = 25_000_000;
const VIDEO_MIME_TYPES = new Set(["video/mp4", "video/webm", "video/mpeg"]);
const SAFE_OMNI_BEATS: Record<RunEventId, string> = {
  SWITCH_ACTIVATED: "character activates a control switch with a stable status display visible",
  SCIENTIST_PASSED: "character walks past a seated coworker",
  ANTIDOTE_PICKED: "character collects a blue medical canister",
  EXIT_REACHED: "character exits the room"
};

export const ReconstructionInputSchema = z
  .object({
    plan: EditPlanSchema,
    screenshotDataUrl: z
      .string()
      .max(1_000_000)
      .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
  })
  .strict();
export type ReconstructionInput = z.infer<typeof ReconstructionInputSchema>;

export type ReconstructionResult =
  | { status: "DISABLED"; source: "DISABLED" }
  | { status: "READY"; source: "OMNI"; videoDataUrl: string }
  | { status: "FAILED"; source: "OMNI" };

export const ReconstructionResultSchema: z.ZodType<ReconstructionResult> =
  z.discriminatedUnion("status", [
    z.object({ status: z.literal("DISABLED"), source: z.literal("DISABLED") }).strict(),
    z
      .object({
        status: z.literal("READY"),
        source: z.literal("OMNI"),
        videoDataUrl: z
          .string()
          .max(MAX_VIDEO_BASE64_LENGTH + 64)
          .regex(/^data:video\/(?:mp4|webm|mpeg);base64,[A-Za-z0-9+/]+={0,2}$/)
      })
      .strict(),
    z.object({ status: z.literal("FAILED"), source: z.literal("OMNI") }).strict()
  ]);

export interface ReconstructionRenderer {
  createReconstruction(input: ReconstructionInput): Promise<ReconstructionResult>;
}

export class DisabledReconstructionRenderer implements ReconstructionRenderer {
  async createReconstruction(): Promise<ReconstructionResult> {
    return { status: "DISABLED", source: "DISABLED" };
  }
}

interface OmniVideoOutput {
  data?: string;
  mimeType?: string;
}

export type GenerateOmniVideo = (input: {
  model: string;
  plan: EditPlan;
  screenshot: { data: string; mimeType: "image/png" | "image/jpeg" | "image/webp" };
  signal: AbortSignal;
}) => Promise<OmniVideoOutput>;

interface OptionalOmniRendererOptions {
  model: string;
  timeoutMs: number;
  generateVideo: GenerateOmniVideo;
  logger?: PlannerLogger;
  maxCacheEntries?: number;
}

export class OptionalOmniRenderer implements ReconstructionRenderer {
  // ponytail: single-instance demo cache; move READY media to object storage if Omni becomes a core path.
  private readonly cache = new Map<string, ReconstructionResult>();
  private readonly inFlight = new Map<string, Promise<ReconstructionResult>>();
  private readonly logger: PlannerLogger;

  constructor(private readonly options: OptionalOmniRendererOptions) {
    this.logger = options.logger ?? console;
  }

  async createReconstruction(input: ReconstructionInput): Promise<ReconstructionResult> {
    const key = createHash("sha256")
      .update(this.options.model)
      .update("\0")
      .update(JSON.stringify(input.plan))
      .update("\0")
      .update(input.screenshotDataUrl)
      .digest("hex");
    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }

    const existing = this.inFlight.get(key);
    if (existing) return existing;

    const request = this.render(input).then((result) => {
      if (result.status === "READY") this.remember(key, result);
      return result;
    });
    this.inFlight.set(key, request);
    try {
      return await request;
    } finally {
      this.inFlight.delete(key);
    }
  }

  private async render(input: ReconstructionInput): Promise<ReconstructionResult> {
    const screenshot = parseScreenshot(input.screenshotDataUrl);
    if (!screenshot) return { status: "FAILED", source: "OMNI" };

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const output = await Promise.race([
        this.options.generateVideo({
          model: this.options.model,
          plan: input.plan,
          screenshot,
          signal: controller.signal
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("Omni request timed out"));
          }, this.options.timeoutMs);
        })
      ]);
      const videoDataUrl = normalizeVideo(output);
      return videoDataUrl
        ? { status: "READY", source: "OMNI", videoDataUrl }
        : { status: "FAILED", source: "OMNI" };
    } catch (error) {
      this.logger.warn("[reconstruction] Omni failed; local broadcast remains active", {
        errorType: error instanceof Error ? error.name : "UnknownError"
      });
      return { status: "FAILED", source: "OMNI" };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private remember(key: string, result: ReconstructionResult): void {
    const limit = Math.max(1, this.options.maxCacheEntries ?? 4);
    while (this.cache.size >= limit) {
      const oldest = this.cache.keys().next().value as string | undefined;
      if (!oldest) break;
      this.cache.delete(oldest);
    }
    this.cache.set(key, result);
  }
}

export function createGoogleOmniGenerator(apiKey: string, timeoutMs: number): GenerateOmniVideo {
  const client = new GoogleGenAI({ apiKey });
  return async ({ model, plan, screenshot, signal }) => {
    const interactionRequest = {
      model,
      stream: false,
      input: [
        { type: "image" as const, data: screenshot.data, mime_type: screenshot.mimeType },
        {
          type: "text" as const,
          text: [
            "Create a short silent 16:9 surveillance reconstruction of a fictional nonviolent safety-training simulation.",
            `Follow these calm visual beats: ${plan.selectedEventIds.map((id) => SAFE_OMNI_BEATS[id]).join("; ")}.`,
            "Follow the supplied edit plan's camera framing while preserving room geometry.",
            "No distress, violence, danger, emergency content, captions, logos, UI, subtitles, or readable text."
          ].join(" ")
        }
      ],
      response_modalities: ["video"],
      response_format: { type: "video", aspect_ratio: "16:9" },
      generation_config: { video_config: { task: "image_to_video" } }
    } satisfies Interactions.CreateModelInteractionParamsNonStreaming;
    const interaction = await client.interactions.create(
      interactionRequest,
      { timeout: timeoutMs, fetchOptions: { signal } }
    );
    const outputVideo = readInteractionVideo(interaction);
    return {
      data: outputVideo?.data,
      mimeType: outputVideo?.mime_type
    };
  };
}

function readInteractionVideo(value: unknown):
  | { data?: string; mime_type?: string }
  | undefined {
  if (typeof value !== "object" || value === null || !("output_video" in value)) {
    return undefined;
  }
  const outputVideo = value.output_video;
  if (typeof outputVideo !== "object" || outputVideo === null) return undefined;
  const data = "data" in outputVideo ? outputVideo.data : undefined;
  const mimeType = "mime_type" in outputVideo ? outputVideo.mime_type : undefined;
  return {
    data: typeof data === "string" ? data : undefined,
    mime_type: typeof mimeType === "string" ? mimeType : undefined
  };
}

function parseScreenshot(
  dataUrl: string
): { data: string; mimeType: "image/png" | "image/jpeg" | "image/webp" } | undefined {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) return undefined;
  return {
    mimeType: match[1] as "image/png" | "image/jpeg" | "image/webp",
    data: match[2]
  };
}

function normalizeVideo(output: OmniVideoOutput): string | undefined {
  const data = output.data?.trim();
  const mimeType = output.mimeType?.toLowerCase();
  if (
    !data ||
    data.length > MAX_VIDEO_BASE64_LENGTH ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data) ||
    !mimeType ||
    !VIDEO_MIME_TYPES.has(mimeType)
  ) {
    return undefined;
  }
  return `data:${mimeType};base64,${data}`;
}
