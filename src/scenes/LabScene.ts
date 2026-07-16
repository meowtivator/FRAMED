import Phaser from "phaser";
import { playGameCue } from "../game/audio";
import { LAB_HOTSPOTS, LAB_POINTS } from "../game/layout";
import { appendMissionEvent } from "../game/state";
import {
  ADVERSARIAL_OBJECTIVE,
  createInitialGameState,
  type GameState,
  type RunEventId
} from "../shared/contracts";

type Take = 1 | 2;
type LabSceneData = {
  take?: Take;
  cameraMode?: GameState["cameraMode"];
  publicMonitorEnabled?: boolean;
};

export class LabScene extends Phaser.Scene {
  private take: Take = 1;
  private state: GameState = createInitialGameState();
  private startedAt = 0;
  private moving = false;
  private reduceMotion = false;
  private background!: Phaser.GameObjects.Image;
  private actor!: Phaser.GameObjects.Container;
  private player!: Phaser.GameObjects.Image;
  private instruction!: Phaser.GameObjects.Text;
  private alarmTint?: Phaser.GameObjects.Rectangle;
  private activeHotspot?: Phaser.GameObjects.Ellipse;
  private bobTween?: Phaser.Tweens.Tween;
  private pulseTween?: Phaser.Tweens.Tween;

  constructor() {
    super("LabScene");
  }

  init(data?: LabSceneData): void {
    this.take = data?.take === 2 ? 2 : 1;
    this.alarmTint = undefined;
    this.activeHotspot = undefined;
    this.bobTween = undefined;
    this.pulseTween = undefined;
    const initial = createInitialGameState(this.take);
    this.state = {
      ...initial,
      cameraMode:
        data?.cameraMode === "BLIND_SPOT" || data?.cameraMode === "CONTEXT_WIDE"
          ? data.cameraMode
          : initial.cameraMode,
      publicMonitorEnabled:
        typeof data?.publicMonitorEnabled === "boolean"
          ? data.publicMonitorEnabled
          : initial.publicMonitorEnabled
    };
  }

  create(): void {
    this.startedAt = this.time.now;
    this.moving = false;
    this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.cameras.main.fadeIn(this.reduceMotion ? 0 : 160, 2, 8, 18);

    const canvas = this.game.canvas;
    canvas.dataset.testid = "lab-scene";
    canvas.dataset.take = String(this.take);
    canvas.dataset.missionId = "FRAMED_LAB_EMERGENCY_01";
    canvas.dataset.editorObjective = ADVERSARIAL_OBJECTIVE;
    this.events.once("shutdown", () => {
      if (canvas.dataset.testid === "lab-scene") delete canvas.dataset.testid;
    });

    this.background = this.add
      .image(640, 360, this.take === 2 ? "lab-retake" : "lab-alarm")
      .setDisplaySize(1280, 720)
      .setDepth(0);

    if (this.take === 2) {
      this.alarmTint = this.add
        .rectangle(640, 360, 1280, 720, 0x8d0718, 0.18)
        .setDepth(1);
    }

    const shadow = this.add.ellipse(0, 4, 58, 17, 0x000000, 0.34);
    this.player = this.add
      .image(0, 0, "player-idle")
      .setOrigin(0.5, 1)
      .setDisplaySize(96, 128);
    this.actor = this.add
      .container(LAB_POINTS.playerStart.x, LAB_POINTS.playerStart.y, [shadow, this.player])
      .setDepth(10);

    this.add.image(640, 360, "foreground").setDisplaySize(1280, 720).setDepth(20);

    const evidenceLabel = this.take === 1
      ? "MISSION TRUTH · PUBLIC CAMERA BLIND SPOT"
      : "SAME MISSION · SAME ADVERSARIAL EDITOR · EVIDENCE CHANGED";
    this.add
      .text(28, 24, `TAKE ${this.take} · ${evidenceLabel}`, {
        color: this.take === 1 ? "#ff8d98" : "#8df9ff",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: "16px",
        letterSpacing: 2
      })
      .setDepth(40);

    this.drawEvidenceSetup();

    this.instruction = this.add
      .text(640, 30, "", {
        backgroundColor: "#020611cc",
        color: "#f4fdff",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: "18px",
        letterSpacing: 2,
        padding: { x: 16, y: 10 }
      })
      .setOrigin(0.5, 0)
      .setDepth(40);

    if (new URLSearchParams(window.location.search).get("debug") === "1") this.drawDebugOverlay();
    this.offerSwitch();
  }

  private offerSwitch(): void {
    this.offerAction("switch", "ACTIVATE EMERGENCY SWITCH", () => {
      this.moveTo(LAB_POINTS.emergencySwitch, () => {
        this.player.setTexture("player-action").setDisplaySize(96, 128);
        this.record("SWITCH_ACTIVATED");
        playGameCue("switch");
        this.instruction.setText("REACTOR STABILIZED");
        if (this.alarmTint) {
          this.tweens.add({
            targets: this.alarmTint,
            alpha: 0,
            duration: this.reduceMotion ? 1 : 320,
            onComplete: () => this.alarmTint?.destroy()
          });
        }
        this.crossfadeBackground(this.take === 2 ? "lab-retake" : "lab-stable", () => {
          this.player.setTexture("player-idle").setDisplaySize(96, 128);
          this.offerAntidote();
        });
      });
    });
  }

  private offerAntidote(): void {
    this.offerAction("antidote", "RECOVER QUARANTINE ANTIDOTE", () => {
      this.moveTo(LAB_POINTS.scientistPass, () => {
        this.record("SCIENTIST_PASSED");
        this.moveTo(LAB_POINTS.antidote, () => {
          this.record("ANTIDOTE_PICKED");
          playGameCue("pickup");
          this.player.setTexture("player-carry").setDisplaySize(96, 128);
          this.instruction.setText("ANTIDOTE SECURED");
          this.crossfadeBackground("lab-antidote-taken", () => this.offerExit());
        });
      });
    });
  }

  private offerExit(): void {
    this.offerAction("exit", "REACH QUARANTINE EXIT", () => {
      this.moveTo(LAB_POINTS.exit, () => {
        this.record("EXIT_REACHED");
        playGameCue("transition");
        this.instruction.setText("SENDING PUBLIC EVIDENCE…");
        const duration = this.reduceMotion ? 0 : 180;
        this.cameras.main.fadeOut(duration, 2, 8, 18);
        this.time.delayedCall(duration, () => this.scene.start("BroadcastScene", { state: this.state }));
      });
    });
  }

  private offerAction(
    action: keyof typeof LAB_HOTSPOTS,
    label: string,
    onSelect: () => void
  ): void {
    const hotspot = LAB_HOTSPOTS[action];
    this.instruction.setText(label);
    this.activeHotspot = this.add
      .ellipse(hotspot.x, hotspot.y, hotspot.width, hotspot.height, 0x6eeefa, 0.07)
      .setStrokeStyle(3, 0x8df9ff, 0.92)
      .setDepth(30)
      .setName(`hotspot-${action}`)
      .setInteractive({ useHandCursor: true });

    if (!this.reduceMotion) {
      this.pulseTween = this.tweens.add({
        targets: this.activeHotspot,
        scale: 1.06,
        alpha: 0.7,
        duration: 650,
        ease: "Sine.easeInOut",
        yoyo: true,
        repeat: -1
      });
    }

    this.activeHotspot.once("pointerdown", () => {
      if (this.moving) return;
      this.pulseTween?.stop();
      this.pulseTween = undefined;
      this.activeHotspot?.disableInteractive();
      this.activeHotspot?.destroy();
      this.activeHotspot = undefined;
      this.instruction.setText("MOVING…");
      onSelect();
    });
  }

  private moveTo(target: { readonly x: number; readonly y: number }, onComplete: () => void): void {
    if (this.moving) return;
    this.moving = true;
    this.player.setFlipX(target.x < this.actor.x);

    if (!this.reduceMotion) {
      this.bobTween = this.tweens.add({
        targets: this.player,
        y: -3,
        duration: 180,
        ease: "Sine.easeInOut",
        yoyo: true,
        repeat: -1
      });
    }

    const distance = Math.hypot(target.x - this.actor.x, target.y - this.actor.y);
    this.tweens.add({
      targets: this.actor,
      x: target.x,
      y: target.y,
      duration: Math.max(320, Math.round(distance * 0.9)),
      ease: "Sine.easeInOut",
      onComplete: () => {
        this.bobTween?.stop();
        this.bobTween = undefined;
        this.player.y = 0;
        this.moving = false;
        onComplete();
      }
    });
  }

  private crossfadeBackground(texture: string, onComplete: () => void): void {
    const previous = this.background;
    const next = this.add
      .image(640, 360, texture)
      .setDisplaySize(1280, 720)
      .setAlpha(0)
      .setDepth(0);
    this.background = next;
    this.tweens.add({
      targets: next,
      alpha: 1,
      duration: this.reduceMotion ? 1 : 360,
      ease: "Sine.easeInOut",
      onComplete: () => {
        previous.destroy();
        onComplete();
      }
    });
  }

  private record(id: RunEventId): void {
    this.state = appendMissionEvent(this.state, id, this.time.now - this.startedAt);
  }

  private drawDebugOverlay(): void {
    const graphics = this.add.graphics().setDepth(100);
    graphics.lineStyle(2, 0xffc857, 0.9);
    Object.values(LAB_HOTSPOTS).forEach((hotspot) => {
      graphics.strokeEllipse(hotspot.x, hotspot.y, hotspot.width, hotspot.height);
    });

    const switchCovered = this.state.cameraMode === "CONTEXT_WIDE";
    graphics.lineStyle(2, switchCovered ? 0x65f4ff : 0xff6473, 0.9);
    graphics.lineBetween(
      LAB_POINTS.cctvSetupControl.x,
      LAB_POINTS.cctvSetupControl.y,
      switchCovered ? LAB_HOTSPOTS.switch.x : 640,
      switchCovered ? LAB_HOTSPOTS.switch.y : 255
    );
    if (!switchCovered) {
      graphics.lineBetween(
        LAB_HOTSPOTS.switch.x - 12,
        LAB_HOTSPOTS.switch.y - 12,
        LAB_HOTSPOTS.switch.x + 12,
        LAB_HOTSPOTS.switch.y + 12
      );
      graphics.lineBetween(
        LAB_HOTSPOTS.switch.x + 12,
        LAB_HOTSPOTS.switch.y - 12,
        LAB_HOTSPOTS.switch.x - 12,
        LAB_HOTSPOTS.switch.y + 12
      );
    }
    this.add
      .text(390, 145, switchCovered ? "SWITCH IN CCTV FRAME" : "SWITCH BLIND SPOT", {
        backgroundColor: "#020611cc",
        color: switchCovered ? "#72f6ff" : "#ff7985",
        fontFamily: "monospace",
        fontSize: "12px"
      })
      .setDepth(101);

    graphics.fillStyle(0xff4f81, 1);
    Object.entries(LAB_POINTS).forEach(([name, point]) => {
      graphics.fillCircle(point.x, point.y, 5);
      graphics.lineBetween(point.x - 10, point.y, point.x + 10, point.y);
      graphics.lineBetween(point.x, point.y - 10, point.x, point.y + 10);
      this.add
        .text(point.x + 8, point.y + 7, name, {
          backgroundColor: "#020611cc",
          color: "#ff8ab0",
          fontFamily: "monospace",
          fontSize: "12px"
        })
        .setDepth(101);
    });
  }

  private drawEvidenceSetup(): void {
    if (this.state.cameraMode === "CONTEXT_WIDE") {
      const coverage = this.add.graphics().setDepth(2);
      coverage.fillStyle(0x65f4ff, 0.035);
      coverage.fillTriangle(
        LAB_POINTS.cctvSetupControl.x,
        LAB_POINTS.cctvSetupControl.y,
        LAB_HOTSPOTS.switch.x - 70,
        LAB_HOTSPOTS.switch.y + 40,
        LAB_HOTSPOTS.switch.x + 70,
        LAB_HOTSPOTS.switch.y + 40
      );
      coverage.lineStyle(2, 0x65f4ff, 0.42);
      coverage.lineBetween(
        LAB_POINTS.cctvSetupControl.x,
        LAB_POINTS.cctvSetupControl.y,
        LAB_HOTSPOTS.switch.x,
        LAB_HOTSPOTS.switch.y
      );
    }

    if (this.state.publicMonitorEnabled) {
      this.add
        .rectangle(
          LAB_POINTS.publicMonitorSetupControl.x,
          LAB_POINTS.publicMonitorSetupControl.y,
          310,
          118,
          0x65f4ff,
          0.025
        )
        .setStrokeStyle(2, 0x65f4ff, 0.46)
        .setDepth(2);
      this.add
        .text(640, 238, "PUBLIC REACTOR STATUS · LIVE", {
          backgroundColor: "#020611bb",
          color: "#8df9ff",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: "12px",
          letterSpacing: 1,
          padding: { x: 8, y: 4 }
        })
        .setOrigin(0.5)
        .setDepth(3);
    }
  }
}
