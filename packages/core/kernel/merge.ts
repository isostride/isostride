const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * What was changed in a list from `from` to `to`, made to the list as it is `now`: what somebody else added, changed or
 * removed meanwhile stays. An item is told by its key; of two changes of one item the last stays. A new order is kept, with
 * the items it does not know after the one they followed.
 */
export function rebaseList<T>(now: readonly T[], from: readonly T[], to: readonly T[], key: (item: T) => string): T[] {
  const before = new Map(from.map((x) => [key(x), x])), after = new Map(to.map((x) => [key(x), x])), items = new Map(now.map((x) => [key(x), x]));
  for (const k of before.keys()) if (!after.has(k)) items.delete(k);
  for (const [k, x] of after) if (!before.has(k) || !same(before.get(k), x)) items.set(k, x);
  const order = (list: readonly T[], other: ReadonlyMap<string, T>) => list.map(key).filter((k) => other.has(k));
  const moved = !same(order(from, after), order(to, before));
  const [first, second] = (moved ? [to, now] : [now, to]).map((list) => list.map(key).filter((k) => items.has(k)));
  const keys = [...first], there = new Set(keys);
  second.forEach((k, i) => {
    if (there.has(k)) return;
    keys.splice(i ? keys.indexOf(second[i - 1]) + 1 : 0, 0, k);
    there.add(k);
  });
  return keys.map((k) => items.get(k)!);
}

/** The same for values by name. */
export function rebaseValues<T>(now: Readonly<Record<string, T>>, from: Readonly<Record<string, T>>, to: Readonly<Record<string, T>>): Record<string, T> {
  const out = { ...now };
  for (const k of Object.keys(from)) if (!(k in to)) delete out[k];
  for (const [k, v] of Object.entries(to)) if (!(k in from) || !same(from[k], v)) out[k] = v;
  return out;
}
