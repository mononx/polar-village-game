export const PEEPHOLE_IMG_W = 2336;
export const PEEPHOLE_IMG_H = 1752;

// 正確目標：右下角床柱旁乾淨完好的馴鹿玩偶（歸一化圖片座標 0..1）
// 涵蓋鹿角至雙腳，並嚴格避開左側滿身血跡的熊玩偶
export const PEEPHOLE_TARGET = {
  cx: 0.761,
  cy: 0.792,
  rx: 0.036,
  ry: 0.056,
} as const;

export const HOLD_DURATION_MS = 1500;
export const HOLD_SHOW_DELAY_MS = 120;
export const HOLD_MOVE_TOLERANCE_PX = 14;
export const JUMPSCARE_COOLDOWN_MS = 10000;

export interface Point2D {
  x: number;
  y: number;
}

export interface CameraTransform {
  scale: number;
  tx: number;
  ty: number;
}

export function computeMinCoverScale(viewportW: number, viewportH: number): number {
  const safeW = Math.max(1, viewportW);
  const safeH = Math.max(1, viewportH);
  return Math.max(safeW / PEEPHOLE_IMG_W, safeH / PEEPHOLE_IMG_H);
}

export function computeMaxScale(minScale: number): number {
  return Math.max(minScale * 3.6, 2.6);
}

export function clampCamera(
  tx: number,
  ty: number,
  scale: number,
  viewportW: number,
  viewportH: number,
): { tx: number; ty: number } {
  const scaledW = PEEPHOLE_IMG_W * scale;
  const scaledH = PEEPHOLE_IMG_H * scale;
  const minTx = Math.min(0, viewportW - scaledW);
  const minTy = Math.min(0, viewportH - scaledH);
  return {
    tx: Math.max(minTx, Math.min(0, tx)),
    ty: Math.max(minTy, Math.min(0, ty)),
  };
}

export function computeInitialCamera(viewportW: number, viewportH: number): CameraTransform {
  const minScale = computeMinCoverScale(viewportW, viewportH);
  const maxScale = computeMaxScale(minScale);
  const scale = Math.min(maxScale, minScale * 1.18);
  const rawTx = viewportW * 0.5 - PEEPHOLE_IMG_W * 0.46 * scale;
  const rawTy = viewportH * 0.5 - PEEPHOLE_IMG_H * 0.54 * scale;
  const clamped = clampCamera(rawTx, rawTy, scale, viewportW, viewportH);
  return { scale, tx: clamped.tx, ty: clamped.ty };
}

export function computeFocusTargetCamera(
  viewportW: number,
  viewportH: number,
  currentScale: number,
): CameraTransform {
  const minScale = computeMinCoverScale(viewportW, viewportH);
  const maxScale = computeMaxScale(minScale);
  const scale = Math.min(maxScale, Math.max(currentScale, minScale * 1.65));
  const rawTx = viewportW * 0.5 - PEEPHOLE_IMG_W * PEEPHOLE_TARGET.cx * scale;
  const rawTy = viewportH * 0.5 - PEEPHOLE_IMG_H * PEEPHOLE_TARGET.cy * scale;
  const clamped = clampCamera(rawTx, rawTy, scale, viewportW, viewportH);
  return { scale, tx: clamped.tx, ty: clamped.ty };
}

export function viewportPointToNormalized(
  localX: number,
  localY: number,
  camera: CameraTransform,
): Point2D {
  return {
    x: (localX - camera.tx) / (PEEPHOLE_IMG_W * camera.scale),
    y: (localY - camera.ty) / (PEEPHOLE_IMG_H * camera.scale),
  };
}

export function isPeepholeTargetHit(nx: number, ny: number): boolean {
  const dx = (nx - PEEPHOLE_TARGET.cx) / PEEPHOLE_TARGET.rx;
  const dy = (ny - PEEPHOLE_TARGET.cy) / PEEPHOLE_TARGET.ry;
  return dx * dx + dy * dy <= 1.0;
}
