import Phaser from "phaser";

const ASSETS = [
  ["lab-alarm", "lab-alarm.webp"],
  ["lab-stable", "lab-stable.webp"],
  ["lab-antidote-taken", "lab-antidote-taken.webp"],
  ["lab-retake", "lab-retake.webp"],
  ["player-idle", "player-idle.png"],
  ["player-action", "player-action.png"],
  ["player-carry", "player-carry.png"],
  ["foreground", "foreground.png"],
  ["cctv-noise", "cctv-noise.png"],
  ["news-frame", "news-frame.png"]
] as const;

export class BootScene extends Phaser.Scene {
  private readonly failed = new Set<string>();

  constructor() {
    super("BootScene");
  }

  preload(): void {
    const loading = this.add
      .text(640, 360, "CALIBRATING EVIDENCE…", {
        color: "#dffcff",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: "18px",
        letterSpacing: 3
      })
      .setOrigin(0.5);

    this.load.setPath("/assets/lab");
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      this.failed.add(file.key);
      console.warn(`[assets] using generated fallback for ${file.key}`);
    });
    this.load.on(Phaser.Loader.Events.PROGRESS, (progress: number) => {
      loading.setAlpha(0.45 + progress * 0.55);
    });

    ASSETS.forEach(([key, path]) => this.load.image(key, path));
  }

  create(): void {
    ASSETS.forEach(([key]) => {
      if (this.failed.has(key) || !this.textures.exists(key)) this.createFallback(key);
    });
    this.scene.start("StartScene");
  }

  private createFallback(key: string): void {
    if (this.textures.exists(key)) this.textures.remove(key);

    if (key.startsWith("player")) {
      const player = this.add.graphics();
      player.fillStyle(0x081321, 1).fillRoundedRect(27, 30, 42, 55, 10);
      player.lineStyle(3, 0x8df9ff, 1).strokeRoundedRect(27, 30, 42, 55, 10);
      player.fillStyle(0xd8fbff, 1).fillCircle(48, 18, 11);
      player.fillStyle(0x16d9ef, 1).fillRoundedRect(37, 41, 22, 22, 4);
      player.lineStyle(8, 0x081321, 1).lineBetween(32, 80, 28, 119).lineBetween(64, 80, 68, 119);
      if (key === "player-carry") {
        player.fillStyle(0x123848, 1).fillRoundedRect(57, 56, 31, 27, 4);
        player.lineStyle(2, 0xb9fbff, 1).strokeRoundedRect(57, 56, 31, 27, 4);
      }
      player.generateTexture(key, 96, 128).destroy();
      return;
    }

    const graphics = this.add.graphics();
    if (key.startsWith("lab-")) {
      const alarm = key === "lab-alarm";
      graphics.fillStyle(0x030914, 1).fillRect(0, 0, 1280, 720);
      graphics.fillStyle(0x0b1a29, 1).fillRoundedRect(48, 42, 1184, 620, 36);
      graphics.fillStyle(alarm ? 0xa91825 : 0x12afc9, 0.78).fillCircle(245, 340, 118);
      graphics.fillStyle(0x0c2534, 1).fillRoundedRect(480, 86, 360, 150, 18);
      graphics.lineStyle(5, 0x50dff2, 0.75).strokeRoundedRect(480, 86, 360, 150, 18);
      graphics.fillStyle(0x123647, 1).fillRoundedRect(970, 430, 180, 110, 18);
      graphics.fillStyle(0x15202c, 1).fillRoundedRect(980, 105, 130, 215, 12);
      graphics.fillStyle(0x243442, 1).fillRoundedRect(360, 470, 100, 80, 10);
      if (key === "lab-retake") graphics.fillStyle(0x35e7f4, 0.65).fillRect(510, 115, 300, 92);
      graphics.generateTexture(key, 1280, 720).destroy();
      return;
    }

    if (key === "cctv-noise") {
      graphics.fillStyle(0xffffff, 0.035).fillRect(0, 0, 256, 256);
      graphics.lineStyle(1, 0xd9fbff, 0.12);
      for (let y = 8; y < 256; y += 16) graphics.lineBetween(0, y, 256, y);
      graphics.generateTexture(key, 256, 256).destroy();
      return;
    }

    graphics.lineStyle(3, 0xb9fbff, 0.55);
    if (key === "news-frame") graphics.strokeRect(28, 28, 1224, 664);
    graphics.generateTexture(key, 1280, 720).destroy();
  }
}
