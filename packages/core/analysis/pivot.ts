import { fold, mean, type Aggregate, type Fact } from './periods';

/**
 * The pivot (requirement "Analysis as a pivot"): the facts of each value split by the levels of the
 * rows and of the columns, each a list of axes in order (a year, then its months; the shoes, then the
 * workout type). The members of the levels make a tree on each side; every node of it, a leaf or a
 * group, has its cell with every node of the other side: a group's cell is the subtotal of its facts,
 * the roots' the total of all. A fact with no member of an axis (a weighing on an axis of shoes) is in
 * no cell of a tree that holds that axis.
 */

/** A way to split the facts: the member each fact falls in, and the members in their order. */
export interface Axis<R = unknown> {
  key: string;
  /** the fact's member; null when the fact has none (a fact of a day on an axis of the runs) */
  memberOf: (f: Fact<R>) => string | null;
  /** the members in their order; a member not listed comes after them */
  members: string[];
  /** read from the day alone (a period, a day of the week): every member of the days from the first fact to today shows, an empty one too */
  ofDay: boolean;
  /** its members follow one another in time (periods): a change is taken along it */
  time: boolean;
}

/** A column of values: a measure's facts by an aggregate. */
export interface PivotValue<R = unknown> {
  facts: Fact<R>[];
  aggregate: Aggregate;
}

/** A node of the rows' or the columns' tree: the root (depth −1, the total), a group, or a leaf. */
export interface PivotNode {
  /** the members from the top level down to this one */
  path: string[];
  key: string;
  /** the level it is of, 0 at the top; −1 for the root */
  depth: number;
  children: PivotNode[];
  parent: PivotNode | null;
}

export interface Pivot {
  rows: PivotNode;
  cols: PivotNode;
  /** a value's cell for a node of the rows and one of the columns */
  cell: (value: number, row: PivotNode, col: PivotNode) => number | null;
}

const SEP = '\u001f';
const keyOf = (path: string[]) => path.join(SEP);

/** The members of every level of a fact, or null when it has none of one of them. */
function pathOf<R>(axes: Axis<R>[], f: Fact<R>): string[] | null {
  const path: string[] = [];
  for (const a of axes) {
    const m = a.memberOf(f);
    if (m === null) return null;
    path.push(m);
  }
  return path;
}

const nextDay = (day: string) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * The tree of a side: the paths the facts hold, and when every level is read from the day every path of the
 * days from the first fact to today (an empty week shows as such), in the order of each level's members.
 */
function treeOf<R>(axes: Axis<R>[], facts: Fact<R>[], span: { first: string | null; today: string }): PivotNode {
  const root: PivotNode = { path: [], key: '', depth: -1, children: [], parent: null };
  if (!axes.length) return root;
  const paths = new Map<string, string[]>();
  const add = (p: string[] | null) => { if (p) paths.set(keyOf(p), p); };
  if (axes.every((a) => a.ofDay) && span.first) for (let day = span.first; day <= span.today; day = nextDay(day)) add(pathOf(axes, { day, value: 0 }));
  for (const f of facts) add(pathOf(axes, f));
  const index = axes.map((a) => new Map(a.members.map((m, i) => [m, i])));
  const rank = (level: number, m: string) => index[level].get(m) ?? Number.MAX_SAFE_INTEGER;
  const sorted = [...paths.values()].sort((a, b) => {
    for (let l = 0; l < a.length; l++) {
      const d = rank(l, a[l]) - rank(l, b[l]) || (a[l] < b[l] ? -1 : a[l] > b[l] ? 1 : 0);
      if (d) return d;
    }
    return 0;
  });
  const nodes = new Map<string, PivotNode>([['', root]]);
  for (const p of sorted) {
    for (let l = 0; l < p.length; l++) {
      const path = p.slice(0, l + 1);
      const key = keyOf(path);
      if (nodes.has(key)) continue;
      const parent = nodes.get(keyOf(path.slice(0, l)))!;
      const node: PivotNode = { path, key, depth: l, children: [], parent };
      parent.children.push(node);
      nodes.set(key, node);
    }
  }
  return root;
}

/** The prefixes of a path, the empty one (the total) first. */
const prefixes = (p: string[]) => Array.from({ length: p.length + 1 }, (_, l) => keyOf(p.slice(0, l)));

export function pivot<R>(values: PivotValue<R>[], rowAxes: Axis<R>[], colAxes: Axis<R>[] = [], today = '9999-12-31'): Pivot {
  const all = values.flatMap((v) => v.facts);
  let first: string | null = null;
  for (const f of all) if (f.day <= today && (first === null || f.day < first)) first = f.day;
  const span = { first, today };
  const rows = treeOf(rowAxes, all, span);
  const cols = treeOf(colAxes, all, span);

  // Each value's facts in every pair of a row's prefix and a column's prefix, in the order of their days.
  const buckets = values.map((v) => {
    const b = new Map<string, Fact<R>[]>();
    const sorted = [...v.facts].sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
    for (const f of sorted) {
      const rp = pathOf(rowAxes, f);
      const cp = pathOf(colAxes, f);
      if (!rp || !cp) continue;
      for (const r of prefixes(rp)) for (const c of prefixes(cp)) {
        const k = `${r}\u001e${c}`;
        const list = b.get(k);
        if (list) list.push(f); else b.set(k, [f]);
      }
    }
    return b;
  });
  const factsOf = (vi: number, r: PivotNode, c: PivotNode) => buckets[vi].get(`${r.key}\u001e${c.key}`) ?? [];

  /**
   * The node before one at its level: its sibling before it, or, its group being itself of a level of
   * time (a month within its year), the last member of the group before (December before January).
   */
  const previous = (node: PivotNode, axes: Axis<R>[]): PivotNode | null => {
    const siblings = node.parent!.children;
    const i = siblings.indexOf(node);
    if (i > 0) return siblings[i - 1];
    const parent = node.parent!;
    if (parent.depth < 0 || !axes[parent.depth].time) return null;
    for (let p = previous(parent, axes); p; p = previous(p, axes)) if (p.children.length) return p.children[p.children.length - 1];
    return null;
  };
  /** The mean of the last node before one with a mean of the value, for a change along a level of time. */
  const before = (vi: number, node: PivotNode, other: PivotNode, isRow: boolean): number | null => {
    for (let p = previous(node, isRow ? rowAxes : colAxes); p; p = previous(p, isRow ? rowAxes : colAxes)) {
      const m = mean(isRow ? factsOf(vi, p, other) : factsOf(vi, other, p));
      if (m !== null) return m;
    }
    return null;
  };

  const cell = (vi: number, r: PivotNode, c: PivotNode): number | null => {
    const agg: Aggregate = values[vi].aggregate;
    if (agg !== 'change') return fold(factsOf(vi, r, c), agg);
    // Along the level of time the row is of, or else the column: its mean less that of the last sibling before it with one.
    const now = mean(factsOf(vi, r, c));
    if (now === null) return null;
    if (r.depth >= 0 && rowAxes[r.depth].time) { const b = before(vi, r, c, true); return b === null ? null : now - b; }
    if (c.depth >= 0 && colAxes[c.depth].time) { const b = before(vi, c, r, false); return b === null ? null : now - b; }
    return null;
  };

  return { rows, cols, cell };
}

/** The leaves and groups of a tree in the order of a table's columns: each group after its own, the total last. */
export function columnOrder(root: PivotNode): PivotNode[] {
  const walk = (n: PivotNode): PivotNode[] => (n.children.length ? [...n.children.flatMap(walk), n] : [n]);
  return root.children.length ? walk(root) : [root];
}
