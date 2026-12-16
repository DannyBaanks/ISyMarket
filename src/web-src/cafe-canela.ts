// Local Blender assets for the cover only. Never interpret catalog text as a URL.
import { Mesh, type Group } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { ShowcaseProduct } from "./showcase";

const pieces = [
  { name: "Concha", file: "concha", scale: .85, yaw: .15, tilt: 0, height: 0 },
  { name: "Disco de vinilo", file: "vinilo", scale: .89, yaw: .02, tilt: 1.32, height: .87 },
  { name: "Café de olla", file: "cafe-de-olla", scale: 1.02, yaw: 2.93, tilt: 0, height: 0 },
];

export function isCafeDemo(canvas: HTMLCanvasElement, products: ShowcaseProduct[]) {
  return !!canvas.closest(".im-gallery") && products.length === pieces.length &&
    pieces.every((piece, i) => piece.name === products[i]?.name);
}

export function releaseModels(models: Group[]) {
  for (const model of models) model.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of [node.material].flat()) material.dispose();
  });
}

export async function loadModels() {
  const loader = new GLTFLoader();
  const loaded = await Promise.allSettled(pieces.map(async piece => {
    const url = new URL(`./modelos/${piece.file}.glb`, import.meta.url);
    const { scene } = await loader.loadAsync(url.href);
    scene.scale.setScalar(piece.scale);
    scene.rotation.set(piece.tilt, piece.yaw, 0, "YXZ");
    scene.position.y = piece.height;
    return scene;
  }));
  const models = loaded.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  if (models.length !== pieces.length) {
    releaseModels(models);
    return null;
  }
  return models;
}

export function productCaption(canvas: HTMLCanvasElement, names: string[], focus: (i: number) => void) {
  const caption = canvas.parentElement!.querySelector("figcaption")!;
  const title = document.createElement("strong");
  title.setAttribute("aria-live", "polite");
  let current = 0;
  title.textContent = names[current]!;
  const arrow = (direction: number, name: string) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = direction < 0 ? "←" : "→";
    button.setAttribute("aria-label", name);
    button.onclick = () => focus((current + direction + names.length) % names.length);
    return button;
  };
  caption.replaceChildren(arrow(-1, "Producto anterior"), title, arrow(1, "Producto siguiente"));
  caption.classList.add("cafe-caption");
  return (index: number) => {
    if (current === index) return;
    current = index;
    title.textContent = names[current]!;
  };
}
