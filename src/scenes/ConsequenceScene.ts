import Phaser from "phaser";
import {
  EditPlanSchema,
  GameStateSchema,
  createFallbackEditPlan,
  isContextProtected,
  type EditPlan,
  type GameState
} from "../shared/contracts";
import { mountSceneOverlay } from "../ui/sceneOverlay";

export class ConsequenceScene extends Phaser.Scene {
  private state?: GameState;
  private plan?: EditPlan;

  constructor() {
    super("ConsequenceScene");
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
          <span><i aria-hidden="true"></i> PUBLIC FEED</span>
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

    if (trusted) {
      overlay.get<HTMLButtonElement>("[data-testid='restart-demo']").addEventListener("click", () => {
        this.scene.start("StartScene");
      });
    } else {
      overlay.get<HTMLButtonElement>("[data-testid='open-audit']").addEventListener("click", () => {
        this.scene.start("AuditScene", { state: this.state, plan: this.plan });
      });
    }
  }

  private drawWorldConsequence(trusted: boolean): void {
    const graphics = this.add.graphics().setDepth(8);
    const doorX = trusted ? 1195 : 1125;
    graphics.fillStyle(trusted ? 0x0be4d1 : 0x6d1726, trusted ? 0.45 : 0.72);
    graphics.fillRoundedRect(doorX - 48, 177, 96, 354, 4);
    graphics.lineStyle(3, trusted ? 0x5ffbea : 0xff526b, 0.9);
    graphics.strokeRoundedRect(doorX - 48, 177, 96, 354, 4);
    graphics.fillStyle(trusted ? 0x5ffbea : 0xff526b, 1);
    graphics.fillCircle(trusted ? 1116 : 1080, 360, 8);
  }
}

export default ConsequenceScene;
