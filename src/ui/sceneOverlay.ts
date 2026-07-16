import type Phaser from "phaser";

export interface SceneOverlay {
  root: HTMLElement;
  get<T extends Element>(selector: string): T;
  remove(): void;
}

export function mountSceneOverlay(
  scene: Phaser.Scene,
  className: string,
  markup: string
): SceneOverlay {
  const root = document.createElement("section");
  root.className = `scene-overlay ${className}`;
  root.innerHTML = markup;
  (document.querySelector("#ui-layer") ?? document.body).append(root);

  const remove = () => root.remove();
  scene.events.once("shutdown", remove);
  scene.events.once("destroy", remove);

  return {
    root,
    get<T extends Element>(selector: string): T {
      const element = root.querySelector<T>(selector);
      if (!element) throw new Error(`Missing overlay element: ${selector}`);
      return element;
    },
    remove
  };
}
