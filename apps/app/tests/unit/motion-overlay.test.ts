import { describe, expect, it } from 'vitest';
import { type Context, drawOverlay, LAYERS, type Layer, LEFT, RIGHT, type Row } from '@isostride/core/motion';

/** A canvas that writes down the lines and the texts, each with its colour. */
function canvas() {
  const lines: { from: number[]; to: number[]; colour: unknown }[] = [], texts: { text: string; x: number; y: number; colour: unknown }[] = [];
  let at: number[] = [], to: number[] | null = null;
  const ctx = {
    strokeStyle: '', fillStyle: '',
    save() {}, restore() {}, fill() {}, arc() {}, roundRect() {}, measureText: (s: string) => ({ width: s.length * 6 }),
    beginPath() { to = null; }, moveTo(...p: number[]) { at = p; }, lineTo(...p: number[]) { to = p; },
    stroke() { if (to) lines.push({ from: at, to, colour: this.strokeStyle }); },
    fillText(text: string, x: number, y: number) { texts.push({ text, x, y, colour: this.fillStyle }); },
  };
  return { ctx: ctx as unknown as Context, lines, texts };
}
/** Standing, the shoulders ahead of the hips to the right; the right wrist is not seen. */
const ROW = {
  t: 0, lsh: [0.55, 0.3], rsh: [0.55, 0.3], lhp: [0.5, 0.5], rhp: [0.5, 0.5], lkn: [0.5, 0.7], rkn: [0.52, 0.7], lan: [0.5, 0.9], ran: [0.5, 0.9],
  rel: [0.6, 0.4], kL: 151.6, kR: null, hL: null, hR: null, aL: null, aR: null, armL: 90, armR: null, trk: 7.25, ankLean: 13,
} as unknown as Row;
const only = (...on: Layer[]) => Object.fromEntries(LAYERS.map(l => [l, on.includes(l)])) as Record<Layer, boolean>;
const draw = (layers: Record<Layer, boolean>, over: Partial<Row> = {}, comma = false) => {
  const drawn = canvas();
  drawOverlay(drawn.ctx, { ...ROW, ...over }, { x: 100, y: 10, width: 1000, height: 500, unit: 1, comma }, layers);
  return drawn;
};

describe('What is drawn over the video', () => {
  it('The skeleton joins the joints that are seen, where the picture lies, each side in its colour', () => {
    const { lines, texts } = draw(only('skeleton'));
    expect(lines).toContainEqual({ from: [600, 260], to: [600, 360], colour: LEFT });
    expect(lines).toContainEqual({ from: [600, 260], to: [620, 360], colour: RIGHT });
    expect(lines.flatMap(l => [...l.from, ...l.to]).every(Number.isFinite)).toBe(true);
    // Both arms lack a joint: of the left the elbow, of the right the wrist, so only the right upper arm is drawn
    expect(lines.filter(l => l.colour === LEFT)).toHaveLength(2);
    expect(lines.filter(l => l.colour === RIGHT)).toHaveLength(3);
    expect(texts).toEqual([]);
  });

  it('An angle stands at its joint, and one that is not known or whose joint is not seen is left out', () => {
    const { lines, texts } = draw(only('angles'));
    expect(texts.map(t => [t.text, t.colour])).toEqual([['152°', LEFT]]);
    expect(Math.hypot(texts[0].x - 600, texts[0].y - 360)).toBeLessThan(20);
    expect(lines).toEqual([]);
  });

  it('A needle leans to the side the runner leans to, from the hips and from the ankles', () => {
    const [trunk, ankles] = [draw(only('trunk')), draw(only('ankleLean'), {}, true)];
    expect(trunk.texts[0].text).toMatch(/^7\.[23]°$/);
    expect(ankles.texts[0].text).toBe('13,0°');
    expect(trunk.lines[0].from).toEqual([600, 260]);
    expect(ankles.lines[0].from).toEqual([600, 460]);
    for (const { lines: [{ from, to }] } of [trunk, ankles]) { expect(to[0]).toBeGreaterThan(from[0]); expect(to[1]).toBeLessThan(from[1]); }
    const left = draw(only('trunk'), { lsh: [0.45, 0.3, 1], rsh: [0.45, 0.3, 1] }).lines[0];
    expect(left.to[0]).toBeLessThan(left.from[0]);
    // The further, the worse the colour
    expect(new Set([2, 7, 11].map(trk => draw(only('trunk'), { trk }).lines[0].colour)).size).toBe(3);
  });

  it('No needle without a lean, the hips or the shoulders, and nothing with all put out', () => {
    for (const over of [{ trk: null }, { lhp: null }, { rsh: null }] as Partial<Row>[]) expect(draw(only('trunk'), over).lines).toEqual([]);
    const none = draw(only());
    expect([none.lines, none.texts]).toEqual([[], []]);
  });
});
