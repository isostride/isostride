'use client';

import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefCallback } from 'react';
import { flushSync } from 'react-dom';
import { RoomContext, type Room } from './Expandable';

/** A room smaller than this is left empty, px: a chart redrawn for it would look the same. */
const LEAST_ROOM = 4;

/**
 * The room of a tile taller than its contents (a row of tiles is as tall as its tallest) given to its charts, so a
 * widget fills its tile: each chart that asks its height of useExpandedHeight is drawn taller by the same scale.
 * The contents keep adding only their own height to the row (the rest taken back by a negative margin): a tile grown
 * beside a tall one shrinks again with it. On the whole screen the scale is the Expandable's.
 */
export function FillRoom({ children }: { children: ReactNode }) {
  const above = useContext(RoomContext);
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const heights = useRef(new Map<number, number>());
  const nextId = useRef(0);
  // Measured in passes, all before the paint: 1, drawn at the heights of its charts; 2, drawn at the scale guessed of
  // their sum; 3, corrected by how much the contents did grow (two charts side by side grow them once). 0: at rest.
  const [pass, setPass] = useState({ step: 1, scale: 1 });
  const natural = useRef(0);
  const settled = useRef({ width: 0, height: 0, content: 0 });
  const measure = useCallback(() => setPass({ step: 1, scale: 1 }), []);

  const register = useCallback((h: number) => {
    const id = nextId.current++;
    heights.current.set(id, h);
    const leave = above.register(h);
    measure();
    return () => { heights.current.delete(id); leave(); };
  }, [above, measure]);

  useLayoutEffect(() => {
    const b = box.current;
    const c = content.current;
    if (!b || !c) return;
    if (above.full) { c.style.cssText = ''; return; }
    if (!pass.step) return;
    c.style.cssText = 'flex: none';
    const now = c.offsetHeight;
    if (pass.step === 1) natural.current = now;
    // The row as tall as its tiles are by themselves, this one by its contents not grown.
    c.style.marginBottom = `${natural.current - now}px`;
    const room = b.clientHeight;
    const spare = room - natural.current;
    const total = [...heights.current.values()].reduce((a, h) => a + h, 0);
    if (pass.step === 1 && total && spare > LEAST_ROOM) { setPass({ step: 2, scale: 1 + spare / total }); return; }
    const grown = now - natural.current;
    if (pass.step === 2 && grown > 0 && Math.abs(spare - grown) > LEAST_ROOM) { setPass({ step: 3, scale: 1 + ((pass.scale - 1) * spare) / grown }); return; }
    // What is left by rounding, or with no chart to grow, goes over the way on at the foot.
    c.style.minHeight = `${room}px`;
    c.style.marginBottom = `${natural.current - Math.max(room, now)}px`;
    settled.current = { width: b.clientWidth, height: room, content: c.offsetHeight };
    setPass({ step: 0, scale: pass.scale });
  }, [pass, above.full]);

  // Again as the tile changes: its row made taller or shorter by another, its width, or its own contents.
  useLayoutEffect(() => {
    const b = box.current;
    const c = content.current;
    if (!b || !c || above.full) return;
    measure();
    const ro = new ResizeObserver(() => {
      const s = settled.current;
      if (Math.abs(b.clientWidth - s.width) <= 1 && Math.abs(b.clientHeight - s.height) <= 1 && Math.abs(c.offsetHeight - s.content) <= 1) return;
      flushSync(measure);
    });
    ro.observe(b);
    ro.observe(c);
    return () => ro.disconnect();
  }, [above.full, measure]);

  const scale = above.full ? above.scale : pass.scale;
  const value = useMemo<Room>(() => ({ full: above.full, scale, register }), [above.full, scale, register]);
  return (
    <div ref={box} className="dash-body">
      <RoomContext.Provider value={value}><div ref={content} className="dash-fill">{children}</div></RoomContext.Provider>
    </div>
  );
}

/** The height of a box, px, measured before the paint and followed: how much of its contents it has room for. */
export function useBoxHeight<T extends HTMLElement>(): [RefCallback<T>, number] {
  const [height, setHeight] = useState(0);
  const ref = useCallback((el: T | null) => {
    if (!el) return;
    const read = () => setHeight(el.clientHeight);
    read();
    const ro = new ResizeObserver(() => flushSync(read));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, height];
}
