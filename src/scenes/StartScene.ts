import Phaser from "phaser";
import { playGameCue, startGameAudio } from "../game/audio";
import { mountSceneOverlay } from "../ui/sceneOverlay";

export class StartScene extends Phaser.Scene {
  constructor() {
    super("StartScene");
  }

  create(): void {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.cameras.main.fadeIn(reducedMotion ? 0 : 160, 2, 8, 18);
    this.add.image(640, 360, "lab-alarm");
    this.add.rectangle(640, 360, 1280, 720, 0x020814, 0.68);

    const overlay = mountSceneOverlay(
      this,
      "start-overlay",
      `
        <div class="start-grid">
          <header class="start-copy">
            <p class="eyebrow">AI-NATIVE MEDIA LITERACY PUZZLE</p>
            <h1>FRA<span>MED</span></h1>
            <p class="tagline">Survive the level. Survive the edit.</p>
            <p class="start-premise">
              Complete one emergency mission. Then watch an adversarial editor
              decide what the public gets to see.
            </p>
          </header>
          <div class="start-action">
            <p><strong>MISSION 01</strong><span>Stabilize the laboratory</span></p>
            <button class="primary-button" data-testid="start-demo" type="button">
              START TAKE 1 <span aria-hidden="true">→</span>
            </button>
            <small>Approx. 90 seconds · Click-to-move</small>
          </div>
        </div>
      `
    );

    const start = overlay.get<HTMLButtonElement>("[data-testid='start-demo']");
    start.addEventListener("click", () => {
      start.disabled = true;
      start.textContent = "LOADING TAKE 1…";
      startGameAudio();
      playGameCue("transition");
      const duration = reducedMotion ? 0 : 180;
      this.cameras.main.fadeOut(duration, 2, 8, 18);
      this.time.delayedCall(duration, () => this.scene.start("LabScene", { take: 1 }));
    });
  }
}

export default StartScene;
