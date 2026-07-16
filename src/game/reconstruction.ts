import type { EditPlan } from "../shared/contracts";

export interface ReadyReconstruction {
  status: "READY";
  source: "OMNI";
  take: 1 | 2;
  videoUrl: string;
  delivery: "PRE_GENERATED" | "LIVE";
}

type Listener = (result: ReadyReconstruction) => void;
type LiveReadyResponse = {
  status: "READY";
  source: "OMNI";
  videoDataUrl: string;
};

const readyByTake = new Map<1 | 2, ReadyReconstruction>();
const listenersByTake = new Map<1 | 2, Set<Listener>>();
const pendingTakes = new Set<1 | 2>();
let manifestRequest: Promise<unknown> | undefined;

export function getReadyReconstruction(take: 1 | 2): ReadyReconstruction | undefined {
  return readyByTake.get(take);
}

export function subscribeToReconstruction(take: 1 | 2, listener: Listener): () => void {
  const listeners = listenersByTake.get(take) ?? new Set<Listener>();
  listeners.add(listener);
  listenersByTake.set(take, listeners);
  return () => listeners.delete(listener);
}

export async function requestReconstruction(
  take: 1 | 2,
  plan: EditPlan,
  screenshotDataUrl: string
): Promise<void> {
  if (pendingTakes.has(take)) return;
  pendingTakes.add(take);
  readyByTake.delete(take);

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 32_000);
  try {
    const preGenerated = await loadPreGenerated(take);
    if (preGenerated) {
      publishReady(preGenerated);
      return;
    }

    const response = await fetch("/api/reconstruction", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan, screenshotDataUrl }),
      signal: controller.signal
    });
    if (!response.ok) return;
    const value: unknown = await response.json();
    if (!isReadyResponse(value)) return;

    publishReady({
      status: value.status,
      source: value.source,
      take,
      videoUrl: value.videoDataUrl,
      delivery: "LIVE"
    });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) {
      console.warn("Optional reconstruction unavailable; local broadcast remains active.");
    }
  } finally {
    window.clearTimeout(timeout);
    pendingTakes.delete(take);
  }
}

function publishReady(result: ReadyReconstruction): void {
  readyByTake.set(result.take, result);
  listenersByTake.get(result.take)?.forEach((listener) => listener(result));
}

async function loadPreGenerated(take: 1 | 2): Promise<ReadyReconstruction | undefined> {
  manifestRequest ??= fetch("/assets/reconstruction/manifest.json", { cache: "no-store" })
    .then((response) => response.ok ? response.json() as Promise<unknown> : undefined)
    .catch(() => undefined);
  const value = await manifestRequest;
  if (!value || typeof value !== "object") return undefined;
  const entry = (value as Record<string, unknown>)[take === 1 ? "take1" : "take2"];
  if (!entry || typeof entry !== "object") return undefined;
  const path = (entry as Record<string, unknown>).path;
  if (typeof path !== "string") return undefined;

  try {
    const url = new URL(path, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/assets/reconstruction/")) {
      return undefined;
    }
    return {
      status: "READY",
      source: "OMNI",
      take,
      videoUrl: url.href,
      delivery: "PRE_GENERATED"
    };
  } catch {
    return undefined;
  }
}

function isReadyResponse(value: unknown): value is LiveReadyResponse {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.status === "READY" &&
    candidate.source === "OMNI" &&
    typeof candidate.videoDataUrl === "string" &&
    candidate.videoDataUrl.startsWith("data:video/")
  );
}
