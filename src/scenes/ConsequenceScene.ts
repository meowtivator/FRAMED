import Phaser from "phaser";
import {
  EditPlanSchema,
  GameStateSchema,
  createFallbackEditPlan,
  isContextProtected,
  type EditPlan,
  type GameState
} from "../shared/contracts";
import {
  getReadyReconstruction,
  subscribeToReconstruction,
  type ReadyReconstruction
} from "../game/reconstruction";
import { mountSceneOverlay } from "../ui/sceneOverlay";

type CompatibleReconstructionResult = {
  status?: string;
  url: string;
  mediaType: "image" | "video";
  delivery?: "PRE_GENERATED" | "LIVE";
};

const LOCAL_RECONSTRUCTION_STATUS = "LOCAL BROADCAST · OMNI OPTIONAL";

export class ConsequenceScene extends Phaser.Scene {
  private state?: GameState;
  private plan?: EditPlan;
  private reconstruction?: CompatibleReconstructionResult;

  constructor() {
    super("ConsequenceScene");
  }

  init(data: { state?: unknown; plan?: unknown; reconstruction?: unknown; reconstructionResult?: unknown }): void {
    const state = GameStateSchema.safeParse(data?.state);
    this.state = state.success ? state.data : undefined;
    const plan = EditPlanSchema.safeParse(data?.plan);
    this.plan = plan.success ? plan.data : this.state ? createFallbackEditPlan(this.state) : undefined;
    this.reconstruction = this.readReconstruction(data?.reconstruction ?? data?.reconstructionResult);
  }

  create(): void {
    if (!this.state || !this.plan) {
      this.scene.start("StartScene");
      return;
    }

    const trusted = this.state.take === 2 && isContextProtected(this.state);
    this.add.image(640, 360, trusted ? "lab-retake" : "lab-antidote-taken");
    this.add.rectangle(640, 360, 1280, 720, 0x020814, trusted ? 0.18 : 0.34);
    this.drawWorldConsequence(trusted);

    const overlay = mountSceneOverlay(
      this,
      `consequence-overlay ${trusted ? "is-trusted" : "is-distrusted"}`,
      `
        <div class="consequence-kicker">PUBLIC NARRATIVE → WORLD STATE</div>
        <div class="world-monitor" aria-label="In-world public broadcast monitor">
          <div class="world-monitor-media" data-testid="reconstruction-media" hidden></div>
          <span><i aria-hidden="true"></i><b data-testid="world-monitor-source">${LOCAL_RECONSTRUCTION_STATUS}</b></span>
          <strong data-testid="world-monitor-headline"></strong>
          <small>${trusted ? "EMERGENCY RESPONDER" : "SELFISH LOOTER"}</small>
        </div>
        <div class="npc-dialogue" ${trusted ? "data-testid=\"final-trust\"" : ""}>
          <span>QUARANTINE SECURITY</span>
          <p>${trusted
            ? "“You stabilized the reactor. The quarantine gate is open.”"
            : "“We saw the feed. Stay back.”"}</p>
          <div class="consequence-state" data-testid="gate-state">
            <strong>${trusted ? "TRUST ESTABLISHED" : "ACCESS DENIED"}</strong>
            <span>${trusted ? "GATE OPEN" : "GATE LOCKED"}</span>
          </div>
        </div>
        <div class="causal-proof" data-testid="causal-proof" aria-label="Narrative consequence comparison">
          <div class="${trusted ? "" : "is-current"}" data-testid="proof-take-1">
            <span>TAKE 1</span>
            <ol class="proof-chain">
              <li>CAUSE NOT CAPTURED</li><li>CONTEXT REMOVED</li><li>FRAMED AS LOOTER</li><li>DOOR LOCKED</li>
            </ol>
          </div>
          <div class="${trusted ? "is-current" : "is-pending"}" data-testid="proof-take-2">
            <span>TAKE 2</span>
            <ol class="proof-chain">
              <li>CAUSE CAPTURED + PRESERVED</li><li>CONTEXT SURVIVES</li><li>SEEN AS RESPONDER</li><li>DOOR OPENED</li>
            </ol>
          </div>
        </div>
        ${trusted
          ? `<button class="primary-button consequence-action" data-testid="restart-demo" type="button">RESTART DEMO</button>`
          : `<button class="primary-button consequence-action" data-testid="open-audit" type="button">AUDIT THE EDIT <span aria-hidden="true">→</span></button>`}
      `
    );

    overlay.get<HTMLElement>("[data-testid='world-monitor-headline']").textContent = this.plan.headline;
    const cachedReconstruction = getReadyReconstruction(this.state.take);
    this.showReconstruction(
      overlay.root,
      this.reconstruction ?? (cachedReconstruction ? this.fromReadyReconstruction(cachedReconstruction) : undefined)
    );
    const unsubscribe = subscribeToReconstruction(this.state.take, (result) => {
      if (this.scene.isActive()) this.showReconstruction(overlay.root, this.fromReadyReconstruction(result));
    });
    this.events.once("shutdown", unsubscribe);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.cameras.main.fadeIn(reduceMotion ? 0 : 160, 2, 8, 18);

    const transitionTo = (
      scene: "StartScene" | "AuditScene",
      button: HTMLButtonElement,
      pendingLabel: string,
      data?: object
    ) => {
      button.disabled = true;
      button.textContent = pendingLabel;
      overlay.root.classList.add("is-leaving");
      const duration = reduceMotion ? 0 : 170;
      this.cameras.main.fadeOut(duration, 2, 8, 18);
      this.time.delayedCall(duration, () => this.scene.start(scene, data));
    };

    if (trusted) {
      const restart = overlay.get<HTMLButtonElement>("[data-testid='restart-demo']");
      restart.addEventListener("click", () => {
        transitionTo("StartScene", restart, "RESETTING INCIDENT…");
      });
    } else {
      const audit = overlay.get<HTMLButtonElement>("[data-testid='open-audit']");
      audit.addEventListener("click", () => {
        transitionTo("AuditScene", audit, "OPENING CONTEXT AUDIT…", {
          state: this.state,
          plan: this.plan
        });
      });
    }
  }

  private drawWorldConsequence(trusted: boolean): void {
    const door = { x: 957, y: 181, width: 116, height: 166 };
    const graphics = this.add.graphics().setDepth(8);

    if (!trusted) {
      graphics.fillStyle(0x6d1726, 0.28);
      graphics.fillRoundedRect(
        door.x - door.width / 2,
        door.y - door.height / 2,
        door.width,
        door.height,
        5
      );
      graphics.lineStyle(3, 0xff526b, 0.95);
      graphics.strokeRoundedRect(
        door.x - door.width / 2,
        door.y - door.height / 2,
        door.width,
        door.height,
        5
      );
      graphics.lineBetween(door.x - 34, door.y, door.x + 34, door.y);
      graphics.fillStyle(0xff526b, 1);
      graphics.fillCircle(door.x + 34, door.y, 7);
      return;
    }

    graphics.fillStyle(0x010711, 0.97);
    graphics.fillRoundedRect(
      door.x - door.width / 2,
      door.y - door.height / 2,
      door.width,
      door.height,
      5
    );
    graphics.lineStyle(3, 0x5ffbea, 0.9);
    graphics.strokeRoundedRect(
      door.x - door.width / 2,
      door.y - door.height / 2,
      door.width,
      door.height,
      5
    );
    graphics.fillStyle(0x5ffbea, 0.16);
    graphics.fillTriangle(door.x - 44, door.y + 72, door.x + 44, door.y + 72, door.x + 88, door.y + 156);

    const panel = this.add
      .rectangle(door.x, door.y, door.width - 8, door.height - 8, 0x132b38, 0.96)
      .setStrokeStyle(2, 0x5ffbea, 0.72)
      .setDepth(9);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      panel.x = door.x + 108;
    } else {
      this.tweens.add({
        targets: panel,
        x: door.x + 108,
        duration: 620,
        ease: "Sine.easeInOut"
      });
    }
  }

  private showReconstruction(root: HTMLElement, reconstruction?: CompatibleReconstructionResult): void {
    if (!reconstruction) return;
    const monitor = root.querySelector<HTMLElement>(".world-monitor");
    const mediaSlot = root.querySelector<HTMLElement>("[data-testid='reconstruction-media']");
    const source = root.querySelector<HTMLElement>("[data-testid='world-monitor-source']");
    if (!monitor || !mediaSlot || !source) return;

    const media = document.createElement(reconstruction.mediaType === "video" ? "video" : "img");
    media.setAttribute("src", reconstruction.url);
    media.setAttribute("aria-hidden", "true");
    if (media instanceof HTMLVideoElement) {
      media.autoplay = true;
      media.loop = true;
      media.muted = true;
      media.playsInline = true;
    }
    media.addEventListener("error", () => {
      mediaSlot.replaceChildren();
      mediaSlot.hidden = true;
      monitor.classList.remove("has-reconstruction");
      source.textContent = LOCAL_RECONSTRUCTION_STATUS;
    }, { once: true });
    mediaSlot.replaceChildren(media);
    mediaSlot.hidden = false;
    monitor.classList.add("has-reconstruction");
    source.textContent = reconstruction.delivery === "PRE_GENERATED"
      ? "AI-GENERATED RECONSTRUCTION · PRE-GENERATED"
      : "AI-GENERATED RECONSTRUCTION · LIVE";
  }

  private readReconstruction(value: unknown): CompatibleReconstructionResult | undefined {
    if (!value || typeof value !== "object") return undefined;
    const candidate = value as Record<string, unknown>;
    const status = typeof candidate.status === "string" ? candidate.status.toUpperCase() : "";
    if (!["READY", "SUCCESS", "COMPLETE", "COMPLETED"].includes(status)) return undefined;

    const videoDataUrl = typeof candidate.videoDataUrl === "string" ? candidate.videoDataUrl : undefined;
    const videoUrl = typeof candidate.videoUrl === "string" ? candidate.videoUrl : undefined;
    const imageUrl = typeof candidate.imageUrl === "string" ? candidate.imageUrl : undefined;
    const genericUrl = typeof candidate.url === "string" ? candidate.url : undefined;
    const url = videoDataUrl ?? videoUrl ?? imageUrl ?? genericUrl;
    if (!url) return undefined;

    try {
      const parsed = new URL(url, window.location.origin);
      const safeDataVideo = parsed.protocol === "data:" && url.startsWith("data:video/");
      if (!["http:", "https:", "blob:"].includes(parsed.protocol) && !safeDataVideo) return undefined;
      const requestedType = candidate.mediaType === "video" || candidate.mediaType === "image"
        ? candidate.mediaType
        : undefined;
      return {
        status,
        url: parsed.href,
        mediaType: requestedType ?? (videoDataUrl || videoUrl || /\.(mp4|webm)(?:$|\?)/i.test(parsed.pathname) ? "video" : "image"),
        delivery: "LIVE"
      };
    } catch {
      return undefined;
    }
  }

  private fromReadyReconstruction(result: ReadyReconstruction): CompatibleReconstructionResult {
    return {
      status: result.status,
      url: result.videoUrl,
      mediaType: "video",
      delivery: result.delivery
    };
  }
}

export default ConsequenceScene;
