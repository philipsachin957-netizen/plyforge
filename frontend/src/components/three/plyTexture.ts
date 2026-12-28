import * as THREE from "three";

export const PLY_COLORS: Record<number, string> = {
  0: "#06b6d4", // Electric Cyan
  45: "#f97316", // Amber
  [-45]: "#fb7185", // Coral
  90: "#10b981", // Emerald
};

const textureCache = new Map<number, THREE.CanvasTexture>();

export function getPlyTexture(angle: number): THREE.CanvasTexture {
  const existing = textureCache.get(angle);
  if (existing) return existing;

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const col = PLY_COLORS[angle] ?? "#a1a1aa";

  if (ctx) {
    ctx.fillStyle = "#141418";
    ctx.fillRect(0, 0, 256, 256);

    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 2;
    for (let y = -220; y <= 220; y += 12) {
      ctx.beginPath();
      ctx.moveTo(-220, y);
      ctx.lineTo(220, y);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 250);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  textureCache.set(angle, tex);
  return tex;
}

export function getPlyColor(angle: number): string {
  return PLY_COLORS[angle] ?? "#a1a1aa";
}
