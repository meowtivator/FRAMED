import Phaser from "phaser";
import "./styles.css";
import {
  isGameAudioEnabled,
  subscribeToGameAudio,
  toggleGameAudio
} from "./game/audio";
import { BootScene } from "./scenes/BootScene";
import { StartScene } from "./scenes/StartScene";
import { LabScene } from "./scenes/LabScene";
import { BroadcastScene } from "./scenes/BroadcastScene";
import { ConsequenceScene } from "./scenes/ConsequenceScene";
import { AuditScene } from "./scenes/AuditScene";

function bindSoundToggle(): void {
  const button = document.querySelector<HTMLButtonElement>("#sound-toggle");
  const live = document.querySelector<HTMLElement>("#status-live");
  if (!button) return;

  const render = (enabled: boolean) => {
    button.setAttribute("aria-pressed", String(enabled));
    button.setAttribute(
      "aria-label",
      enabled ? "Sound enabled. Turn sound off" : "Sound disabled. Turn sound on"
    );
    button.textContent = enabled ? "SOUND ON" : "SOUND OFF";
  };
  render(isGameAudioEnabled());
  subscribeToGameAudio(render);
  button.addEventListener("click", () => {
    const enabled = toggleGameAudio();
    if (live) live.textContent = enabled ? "Sound on" : "Sound off";
  });
}

function showFatalError(error: unknown): void {
  console.error("[game] unexpected scene error", error);
  const layer = document.querySelector<HTMLDivElement>("#ui-layer");
  if (!layer || layer.querySelector("[data-testid='fatal-error']")) return;
  layer.innerHTML = `
    <section class="fatal-panel" data-testid="fatal-error" role="alert">
      <p class="eyebrow">SIMULATION INTERRUPTED</p>
      <h1>Evidence playback lost sync.</h1>
      <p>The incident can be restarted safely.</p>
      <button type="button" data-testid="restart-demo">Restart demo</button>
    </section>`;
  layer.querySelector("button")?.addEventListener("click", () => window.location.reload());
}

window.addEventListener("error", (event) => showFatalError(event.error ?? event.message));
window.addEventListener("unhandledrejection", (event) => showFatalError(event.reason));

try {
  bindSoundToggle();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: 1280,
    height: 720,
    backgroundColor: "#020611",
    scene: [BootScene, StartScene, LabScene, BroadcastScene, ConsequenceScene, AuditScene],
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 1280,
      height: 720
    },
    render: { antialias: true, roundPixels: true },
    banner: false
  });
  Object.assign(window, { __FRAMED_GAME__: game });
} catch (error) {
  showFatalError(error);
}
