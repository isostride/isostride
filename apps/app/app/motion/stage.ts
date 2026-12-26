import { type ChartsData, drawOverlay, type Layers, type Place, stillShown } from '@isostride/core/motion';
import { language } from './text';
import { type Crop, WHOLE } from './timeline';

interface Stage { stage: HTMLElement | null; scene: HTMLElement | null; canvas: HTMLCanvasElement | null }

/**
 * Moves the picture to the crop and draws the skeleton of a row over it. `time`: that of the picture, seconds.
 * `mirrored`: left and right of the picture are changed over, but no words are; the video itself is turned by the stylesheet.
 */
export function paint({ stage, scene, canvas }: Stage, { rows, fps }: ChartsData, shown: { row: number; time?: number; crop: Crop; layers: Layers; mirrored?: boolean }): { ctx: CanvasRenderingContext2D; place: Place } | null {
  if (!canvas || !stage || !scene) return null;
  const { clientWidth: width, clientHeight: height } = stage, sharp = devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * sharp) || canvas.height !== Math.round(height * sharp)) {
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
  }
  const { crop, mirrored } = shown, zoom = 1 / crop.size, left = mirrored ? 1 - crop.x - crop.size : crop.x;
  scene.style.transform = crop !== WHOLE ? `scale(${zoom}) translate(${-left * 100}%, ${-crop.y * 100}%)` : '';
  // Mirrored, the shares of the width are counted from the right edge
  const place: Place = { x: (mirrored ? 1 - left : -left) * zoom * width, y: -crop.y * zoom * height, width: (mirrored ? -1 : 1) * width * zoom, height: height * zoom, unit: Math.min(1.15, Math.max(0.7, width / 800)), comma: language() === 'pl' };
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const row = rows[shown.row], time = shown.time ?? row.t;
  // Outside the analysed part, and where the runner is not seen, there is nothing to draw
  if (time >= rows[0].t - 0.02 && stillShown(row, time, fps)) drawOverlay(ctx, row, place, shown.layers);
  return { ctx, place };
}
