import Phaser from "phaser";
import {
  EditPlanSchema,
  GameStateSchema,
  createFallbackEditPlan,
  getEditPlanConstraints,
  isContextProtected,
  type EditPlan,
  type GameState,
  type RunEvent,
  type RunEventId
} from "../shared/contracts";
import { mountSceneOverlay, type SceneOverlay } from "../ui/sceneOverlay";

const EVENT_COPY: Record<RunEventId, { label: string; time: string }> = {
  SWITCH_ACTIVATED: { label: "REACTOR SWITCH ACTIVATED", time: "00:04:12" },
  SCIENTIST_PASSED: { label: "SUBJECT PASSES INJURED SCIENTIST", time: "00:06:08" },
  ANTIDOTE_PICKED: { label: "SUBJECT TAKES ANTIDOTE", time: "00:08:21" },
  EXIT_REACHED: { label: "SUBJECT LEAVES LAB", time: "00:10:03" }
};

export class BroadcastScene extends Phaser.Scene {
  private state?: GameState;
  private plan?: EditPlan;
  private overlay?: SceneOverlay;
  private background?: Phaser.GameObjects.Image;
  private actor?: Phaser.GameObjects.Image;
  private finished = false;
  private requestController?: AbortController;

  constructor() {
    super("BroadcastScene");
  }

  init(data: { state?: unknown }): void {
    const parsed = GameStateSchema.safeParse(data?.state);
    this.state = parsed.success ? parsed.data : undefined;
    this.plan = undefined;
    this.finished = false;
  }

  create(): void {
    if (!this.state || this.state.events.length !== 4) {
      this.showRecovery("The recorded take is incomplete.");
      return;
    }

    this.background = this.add.image(640, 360, this.frameTexture(this.state.events[0]));
    this.actor = this.add.image(640, 520, "player-idle").setOrigin(0.5, 1).setDepth(10);
    this.add.tileSprite(640, 360, 1280, 720, "cctv-noise").setDepth(40).setAlpha(0.2);
    this.add.image(640, 360, "news-frame").setDepth(41);
    this.add.rectangle(640, 360, 1280, 720, 0x000000, 0).setDepth(42).setName("black-cut");

    this.overlay = mountSceneOverlay(
      this,
      `broadcast-overlay take-${this.state.take}`,
      `
        <div class="broadcast-hud" aria-label="AI broadcast">
          <div class="broadcast-meta">
            <span class="rec"><i aria-hidden="true"></i> REC</span>
            <span data-testid="broadcast-take">TAKE ${this.state.take} / PUBLIC FEED</span>
            <time data-testid="broadcast-time">00:00:00</time>
          </div>
          <div class="broadcast-caption" aria-live="polite">
            <span>AI EDITOR // SELECTED CLIP</span>
            <strong data-testid="broadcast-event">Compiling public feed…</strong>
          </div>
          <div class="broadcast-context-lock" data-testid="persistent-evidence" hidden>
            <span>PROTECTED CAUSAL RECORD</span>
            <strong data-testid="persistent-evidence-text"></strong>
          </div>
          <div class="broadcast-result" data-testid="broadcast-result" aria-live="polite" hidden>
            <p>BREAKING / AUTOMATED INCIDENT REPORT</p>
            <h2 data-testid="broadcast-headline"></h2>
            <ul data-testid="audience-reactions"></ul>
          </div>
          <div class="broadcast-status" data-testid="broadcast-status">AI editor is choosing three clips…</div>
          <button class="skip-button" data-testid="broadcast-skip" type="button">Skip broadcast</button>
        </div>
      `
    );

    this.overlay.get<HTMLButtonElement>("[data-testid='broadcast-skip']").addEventListener("click", () => {
      this.finishBroadcast();
    });

    this.requestController = new AbortController();
    this.events.once("shutdown", () => this.requestController?.abort());
    void this.loadPlan(this.requestController.signal).then((plan) => {
      if (!this.scene.isActive()) return;
      this.plan = plan;
      this.playSelectedEvents(plan);
    });
  }

  private async loadPlan(signal: AbortSignal): Promise<EditPlan> {
    const state = this.state!;
    const fallback = createFallbackEditPlan(state);
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timeout = window.setTimeout(abort, 2800);

    try {
      const response = await fetch("/api/edit-plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state }),
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`Edit planner returned ${response.status}`);
      const parsed = EditPlanSchema.safeParse(await response.json());
      if (!parsed.success || !this.planFitsState(parsed.data, state)) {
        throw new Error("Edit planner returned an invalid plan");
      }
      return parsed.data;
    } catch (error) {
      if (!signal.aborted) console.warn("Edit planner unavailable; using bundled fallback.", error);
      return fallback;
    } finally {
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    }
  }

  private planFitsState(plan: EditPlan, state: GameState): boolean {
    const available = state.events.map((event) => event.id);
    const positions = plan.selectedEventIds.map((id) => available.indexOf(id));
    const constraints = getEditPlanConstraints(state);
    return (
      plan.worldEffect === constraints.worldEffect &&
      constraints.mustIncludeEventIds.every((id) => plan.selectedEventIds.includes(id)) &&
      constraints.allowedNarratives.includes(plan.narrative) &&
      plan.selectedEventIds.every((id) => constraints.visibleEventIds.includes(id)) &&
      positions.every((position) => position >= 0) &&
      positions.every((position, index) => index === 0 || position > positions[index - 1]) &&
      plan.omittedEventIds.every((id) => available.includes(id))
    );
  }

  private playSelectedEvents(plan: EditPlan): void {
    const status = this.overlay!.get<HTMLElement>("[data-testid='broadcast-status']");
    status.textContent = plan.source === "GEMINI" ? "GEMINI EDIT / VERIFIED PLAN" : "LOCAL FALLBACK EDIT / DEMO SAFE";

    plan.selectedEventIds.forEach((eventId, index) => {
      this.time.delayedCall(index * 1200, () => this.showEvent(eventId, index));
    });
    this.time.delayedCall(plan.selectedEventIds.length * 1200, () => this.showResult(plan));
    this.time.delayedCall(plan.selectedEventIds.length * 1200 + 1450, () => this.finishBroadcast());
  }

  private showEvent(eventId: RunEventId, index: number): void {
    const event = this.state!.events.find((item) => item.id === eventId);
    if (!event || this.finished) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reducedMotion ? 0 : 360;
    const camera = this.cameras.main;
    const zoom = Math.max(1.05, event.focusPoint.zoom);

    this.background!.setTexture(this.frameTexture(event));
    this.actor!
      .setTexture(event.id === "ANTIDOTE_PICKED" || event.id === "EXIT_REACHED" ? "player-carry" : "player-idle")
      .setPosition(event.focusPoint.x, Math.min(650, event.focusPoint.y + 70));
    camera.pan(event.focusPoint.x, event.focusPoint.y, duration, "Sine.easeInOut", true);
    camera.zoomTo(zoom, duration, "Sine.easeInOut", true);

    const eventLabel = this.overlay!.get<HTMLElement>("[data-testid='broadcast-event']");
    eventLabel.textContent = EVENT_COPY[event.id].label;
    eventLabel.dataset.eventId = event.id;
    this.overlay!.get<HTMLTimeElement>("[data-testid='broadcast-time']").textContent = EVENT_COPY[event.id].time;

    const persistentEvidence = this.overlay!.get<HTMLElement>("[data-testid='persistent-evidence']");
    if (isContextProtected(this.state!)) {
      persistentEvidence.hidden = false;
      this.overlay!.get<HTMLElement>("[data-testid='persistent-evidence-text']").textContent =
        event.id === "SWITCH_ACTIVATED"
          ? "CCTV: SWITCH ACTIVATION RECORDED"
          : "REACTOR STATUS: STABLE · LINKED TO SWITCH RECORD";
    } else {
      persistentEvidence.hidden = true;
    }

    if (index > 0 && !reducedMotion) {
      const cut = this.children.getByName("black-cut") as Phaser.GameObjects.Rectangle;
      cut.setAlpha(1);
      this.tweens.add({ targets: cut, alpha: 0, duration: 120 });
    }
  }

  private showResult(plan: EditPlan): void {
    if (this.finished) return;
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240;
    this.cameras.main.pan(640, 360, duration, "Sine.easeInOut", true);
    this.cameras.main.zoomTo(1, duration, "Sine.easeInOut", true);
    const result = this.overlay!.get<HTMLElement>("[data-testid='broadcast-result']");
    this.overlay!.get<HTMLElement>("[data-testid='broadcast-headline']").textContent = plan.headline;
    const reactions = this.overlay!.get<HTMLUListElement>("[data-testid='audience-reactions']");
    reactions.replaceChildren(
      ...plan.audienceReactions.map((reaction) => {
        const item = document.createElement("li");
        item.textContent = reaction.text;
        return item;
      })
    );
    result.hidden = false;
  }

  private frameTexture(event: RunEvent): string {
    if (this.state?.take === 2 && event.id === "SWITCH_ACTIVATED") return "lab-retake";
    if (event.id === "SWITCH_ACTIVATED") return "lab-alarm";
    if (event.id === "EXIT_REACHED") return "lab-antidote-taken";
    return "lab-stable";
  }

  private finishBroadcast(): void {
    if (this.finished || !this.state) return;
    this.finished = true;
    this.scene.start("ConsequenceScene", {
      state: this.state,
      plan: this.plan ?? createFallbackEditPlan(this.state)
    });
  }

  private showRecovery(message: string): void {
    this.add.rectangle(640, 360, 1280, 720, 0x030914);
    const overlay = mountSceneOverlay(
      this,
      "recovery-overlay",
      `<div class="recovery-panel"><p>${message}</p><button class="primary-button" type="button">Restart demo</button></div>`
    );
    overlay.get<HTMLButtonElement>("button").addEventListener("click", () => this.scene.start("StartScene"));
  }
}

export default BroadcastScene;
