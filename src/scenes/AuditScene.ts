import Phaser from "phaser";
import {
  EditPlanSchema,
  GameStateSchema,
  createFallbackEditPlan,
  type EditPlan,
  type GameState,
  type RunEventId
} from "../shared/contracts";
import { mountSceneOverlay } from "../ui/sceneOverlay";

const SHORT_LABELS: Record<RunEventId, string> = {
  SWITCH_ACTIVATED: "SWITCH",
  SCIENTIST_PASSED: "PASS SCIENTIST",
  ANTIDOTE_PICKED: "TAKE ANTIDOTE",
  EXIT_REACHED: "EXIT"
};

export class AuditScene extends Phaser.Scene {
  private state?: GameState;
  private plan?: EditPlan;

  constructor() {
    super("AuditScene");
  }

  init(data: { state?: unknown; plan?: unknown }): void {
    const state = GameStateSchema.safeParse(data?.state);
    this.state = state.success ? state.data : undefined;
    const plan = EditPlanSchema.safeParse(data?.plan);
    this.plan = plan.success ? plan.data : this.state ? createFallbackEditPlan(this.state) : undefined;
  }

  create(): void {
    if (!this.state || !this.plan) {
      this.scene.start("StartScene");
      return;
    }

    this.add.image(640, 360, "lab-stable");
    this.add.rectangle(640, 360, 1280, 720, 0x020814, 0.83);

    const actualTimeline = this.state.events
      .map((event) => `<li><span>${String(event.sequence).padStart(2, "0")}</span><strong>${SHORT_LABELS[event.id]}</strong></li>`)
      .join("");
    const broadcastTimeline = this.state.events
      .map((event) => {
        const removed = this.plan!.omittedEventIds.includes(event.id);
        return removed
          ? `<li class="removed" data-testid="omitted-switch"><span>${String(event.sequence).padStart(2, "0")}</span><strong data-removed-label>REMOVED</strong></li>`
          : `<li><span>${String(event.sequence).padStart(2, "0")}</span><strong>${SHORT_LABELS[event.id]}</strong></li>`;
      })
      .join("");

    const overlay = mountSceneOverlay(
      this,
      "audit-overlay",
      `
        <div class="audit-shell">
          <section class="audit-phase audit-diagnosis" data-testid="audit-diagnosis">
            <div class="audit-record">
              <header class="audit-header">
                <p class="eyebrow">CONTEXT AUDIT / TAKE 1</p>
                <h1>The action did not change.<br><span>The evidence did.</span></h1>
              </header>
              <section class="timeline-compare" aria-label="Actual and broadcast incident comparison">
                <div>
                  <h2>ACTUAL INCIDENT <span>4 EVENTS</span></h2>
                  <ol>${actualTimeline}</ol>
                </div>
                <div class="broadcast-timeline">
                  <h2>AI BROADCAST <span>3 SELECTED</span></h2>
                  <ol>${broadcastTimeline}</ol>
                </div>
              </section>
            </div>
            <section class="audit-finding">
              <p class="audit-explanation" data-testid="audit-explanation" aria-live="polite">
                Comparing the public feed with the incident record…
              </p>
              <div class="context-vulnerability" data-testid="context-vulnerability" aria-label="Context vulnerability">
                <strong>CONTEXT GAP</strong>
                <span>Emergency switch not captured</span>
                <span>Reactor status unavailable</span>
              </div>
            </section>
            <button class="primary-button audit-next" data-testid="open-evidence-setup" type="button" disabled>
              REWIND / EVIDENCE SETUP →
            </button>
          </section>
          <section class="audit-phase evidence-setup" aria-labelledby="evidence-title" hidden>
            <header class="evidence-header">
              <p class="eyebrow">REWIND / EVIDENCE SETUP</p>
              <h2 id="evidence-title">Make causal context harder to crop.</h2>
              <p>Same adversarial objective. Protected evidence forces the cause into Take 2.</p>
            </header>
            <div class="evidence-layout">
              <div class="evidence-actions">
                <div class="setup-controls">
                  <button class="setup-button" data-testid="setup-cctv" aria-pressed="false" type="button">
                    <span>CCTV</span><strong>Rotate toward switch</strong><small>Switch enters the public frame</small>
                  </button>
                  <button class="setup-button" data-testid="setup-monitor" aria-pressed="false" type="button">
                    <span>PUBLIC MONITOR</span><strong>Publish reactor status</strong><small>Cause and outcome stay visible</small>
                  </button>
                </div>
                <button class="primary-button take-two-button" data-testid="start-take-2" type="button" disabled>
                  ENABLE BOTH EVIDENCE CHANNELS
                </button>
              </div>
              <div class="room-diagram" aria-label="Simplified room evidence diagram">
                <span class="diagram-label">PUBLIC EVIDENCE COVERAGE</span>
                <div class="diagram-cctv" aria-hidden="true">CCTV</div>
                <div class="camera-cone" data-testid="cctv-direction-cone" aria-hidden="true"></div>
                <div class="diagram-switch"><i aria-hidden="true"></i>EMERGENCY SWITCH</div>
                <div class="diagram-monitor"><i aria-hidden="true"></i><strong data-testid="public-record-status">REACTOR STATUS / PUBLIC RECORD DISABLED</strong></div>
              </div>
            </div>
          </section>
        </div>
      `
    );

    const removedLabel = overlay.get<HTMLElement>("[data-removed-label]");
    const explanation = overlay.get<HTMLElement>("[data-testid='audit-explanation']");
    const openSetup = overlay.get<HTMLButtonElement>("[data-testid='open-evidence-setup']");
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650;
    this.time.delayedCall(delay, () => {
      removedLabel.textContent = "REMOVED: SWITCH";
      removedLabel.closest("li")?.classList.add("is-revealed");
      explanation.innerHTML =
        "The player had already stabilized the reactor.<br>Gemini found a legal omission: the switch never entered public evidence.";
      explanation.classList.add("is-revealed");
      openSetup.disabled = false;
    });

    const diagnosis = overlay.get<HTMLElement>("[data-testid='audit-diagnosis']");
    const setup = overlay.get<HTMLElement>(".evidence-setup");
    const cctv = overlay.get<HTMLButtonElement>("[data-testid='setup-cctv']");
    const monitor = overlay.get<HTMLButtonElement>("[data-testid='setup-monitor']");
    const start = overlay.get<HTMLButtonElement>("[data-testid='start-take-2']");
    const diagram = overlay.get<HTMLElement>(".room-diagram");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.cameras.main.fadeIn(reduceMotion ? 0 : 160, 2, 8, 18);

    openSetup.addEventListener("click", () => {
      openSetup.disabled = true;
      diagnosis.classList.add("is-leaving");
      this.time.delayedCall(reduceMotion ? 0 : 120, () => {
        diagnosis.hidden = true;
        setup.hidden = false;
        overlay.root.classList.add("is-setup");
        cctv.focus();
      });
    });

    const updateReadyState = () => {
      const ready = cctv.getAttribute("aria-pressed") === "true" && monitor.getAttribute("aria-pressed") === "true";
      start.disabled = !ready;
      start.textContent = ready ? "REWIND / START TAKE 2 →" : "ENABLE BOTH EVIDENCE CHANNELS";
    };

    cctv.addEventListener("click", () => {
      cctv.setAttribute("aria-pressed", "true");
      cctv.classList.add("is-active");
      diagram.classList.add("has-cctv");
      updateReadyState();
    });
    monitor.addEventListener("click", () => {
      monitor.setAttribute("aria-pressed", "true");
      monitor.classList.add("is-active");
      diagram.classList.add("has-monitor");
      overlay.get<HTMLElement>("[data-testid='public-record-status']").textContent = "REACTOR STATUS / PUBLIC RECORD ENABLED";
      updateReadyState();
    });
    start.addEventListener("click", () => {
      if (!start.disabled) {
        start.disabled = true;
        start.textContent = "REWINDING INCIDENT…";
        overlay.root.classList.add("is-leaving");
        const duration = reduceMotion ? 0 : 180;
        this.cameras.main.fadeOut(duration, 2, 8, 18);
        this.time.delayedCall(duration, () => {
          this.scene.start("LabScene", {
            take: 2,
            cameraMode: "CONTEXT_WIDE",
            publicMonitorEnabled: true
          });
        });
      }
    });
  }
}

export default AuditScene;
