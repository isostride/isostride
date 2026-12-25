/** Which of what the networks found is the runner. */
import { type PoseFrame, runnerSeen } from './gait';
import { mean } from './signal';

const PAUSE_MS = 500;

// ── Among other people, by where the detector finds them ─────────────────────

/** Of a person in the picture, in pixels. */
export interface Box { x1: number; y1: number; x2: number; y2: number }
/** Everybody in a frame, first whoever the detector is surest of. */
export interface People { timestampMs: number; boxes: Box[] }

/** One person through the video: the places of the frames where they were found, their box in each, and in how many the detector is surest of them. */
interface Track { at: number[]; boxes: Map<number, Box>; surest: number }

const SIDES = ['x1', 'y1', 'x2', 'y2'] as const;
/** From one box to another, 0 to 1; more goes on beyond it. */
const between = (a: Box, b: Box, share: number) => Object.fromEntries(SIDES.map(k => [k, a[k] + (b[k] - a[k]) * share])) as unknown as Box;
const moved = (b: Box, x: number, y: number): Box => ({ x1: b.x1 + x, y1: b.y1 + y, x2: b.x2 + x, y2: b.y2 + y });
const wide = (b: Box) => Math.max(b.x2 - b.x1, 1e-9);
const middle = (b: Box) => ({ x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2, height: Math.max(b.y2 - b.y1, 1e-9) });

/** How unlike two boxes are, in heights of a person. */
function apart(a: Box, b: Box): number {
  const p = middle(a), q = middle(b);
  return Math.hypot(p.x - q.x, p.y - q.y) / Math.max(p.height, q.height) + Math.abs(Math.log(p.height / q.height)) / 2;
}
/**
 * How far somebody's box may be from where they are expected. From frame to frame 99 of 100 are within 0.31. Who was not found
 * in the frame before has to be nearer: among many people they would take somebody else's.
 */
const REACH = 0.5, REACH_AFTER_GAP = 0.3;
/** About a step, for which way and how fast somebody goes. In a shorter time the legs move the box more than the way does. */
const STEP_MS = 330;

/**
 * Everybody's way through the video. Who was found in the frame before has the first choice of the boxes, and who is not found
 * for a while is somebody new after it.
 */
function tracksOf(frames: People[]): Track[] {
  const tracks: Track[] = [];
  let live: Track[] = [];
  frames.forEach(({ timestampMs, boxes }, i) => {
    const time = (place: number) => frames[place].timestampMs;
    live = live.filter(t => timestampMs - time(t.at[t.at.length - 1]) <= PAUSE_MS);
    const near = live.flatMap(track => {
      // Where they are if they go on as over their last step
      const n = track.at[track.at.length - 1], k = track.at.findLast(at => time(n) - time(at) >= STEP_MS) ?? track.at[0], box = track.boxes.get(n)!;
      const last = middle(box), before = middle(track.boxes.get(k)!), share = n > k ? (timestampMs - time(n)) / (time(n) - time(k)) : 0;
      const there = moved(box, (last.x - before.x) * share, (last.y - before.y) * share);
      return boxes.map(box => ({ track, box, apart: apart(there, box), unlike: apart(there, box) + Math.abs(Math.log(wide(there) / wide(box))) / 2, missed: i - n - 1 }));
      // Somebody who stands is narrower than a runner, which tells them from each other where their middles meet
    }).filter(pair => pair.apart <= (pair.missed ? REACH_AFTER_GAP : REACH)).sort((a, b) => a.missed - b.missed || a.unlike - b.unlike);
    const taken = new Set<Track | Box>(), take = (track: Track, box: Box) => {
      taken.add(track).add(box);
      track.at.push(i);
      track.boxes.set(i, box);
      if (box === boxes[0]) track.surest++;
    };
    for (const { track, box } of near) if (!taken.has(track) && !taken.has(box)) take(track, box);
    for (const box of boxes) if (!taken.has(box)) {
      const track = { at: [], boxes: new Map(), surest: 0 };
      take(track, box);
      tracks.push(track);
      live.push(track);
    }
  });
  return tracks;
}

/**
 * How fast two people move against each other when they run together, at most, in heights per second. In films of a group
 * they stayed within 0.3 for all but a few moments; people who stood there went by at 0.4 to 2.
 */
const TOGETHER = 0.35;

/** Whether two people go along with each other in the frames from one place to another, or both stand still. */
function together(a: Track, b: Track, frames: People[], from: number, to: number): boolean {
  const both = (i: number) => a.boxes.has(i) && b.boxes.has(i);
  while (from < to && !both(from)) from++;
  while (to > from && !both(to)) to--;
  const seconds = (frames[to].timestampMs - frames[from].timestampMs) / 1000;
  if (seconds < 0.8 * PAUSE_MS / 1000) return false;   // too short to tell
  const [p, q, r, s] = [a.boxes.get(from)!, b.boxes.get(from)!, a.boxes.get(to)!, b.boxes.get(to)!].map(middle);
  return Math.hypot((r.x - s.x) - (p.x - q.x), (r.y - s.y) - (p.y - q.y)) < TOGETHER * seconds * Math.max(p.height, q.height);
}

/**
 * To take somebody else for the runner, the detector has to be surer of them this many times more often while they are in the
 * picture. Where that was right in 44 films it was 1.6 times once and 17 or more otherwise. A man by the road, whom it was
 * surest of in 14 frames while two runners shared the other 60, had 0.2.
 */
const RATHER = 1.5;

/**
 * Of two who run together the detector is surer of the one it sees whole, who need not be the one the film is about. Up to this many
 * times more often says little: in 9 films it was 1 to 2.8 times, and the wrong one in 4 of them. From 3.1 times on it was right.
 */
const AS_OFTEN = 3;
/** So much nearer to the middle of the picture, in widths of it, says more than that. It was 0.05 to 0.34 where the other one was right. */
const NEARER = 0.03;
/** Who is less tall than this share of the other one is behind them. Where the one nearer to the middle was right they were as tall at least. */
const AS_TALL = 0.9;

/**
 * The runner's box in each frame, null where there is none. The detector is surest now of one person, now of another: the
 * runner is who it is surest of most often within half a second, and stays the runner in the frames between, also where
 * they are not found at all. Of people who run together it is the whole video that decides, so that the runner stays the
 * same as long as they are in the picture: whoever is clearly nearest to its middle, of those the detector is surest of about
 * as often. Somebody who goes by may be ahead of each of them for a moment: to be the runner they have to be ahead of all of
 * them together, over the whole time they are there.
 * @param width of the picture
 */
export function follow(frames: People[], width: number): (Box | null)[] {
  const tracks = tracksOf(frames), whose = new Map(tracks.flatMap(t => [...t.boxes.values()].map((box): [Box, Track] => [box, t])));
  /** Whom the detector is surest of in each frame. */
  const first = frames.map(({ boxes }) => whose.get(boxes[0]));
  const votes = new Map(tracks.map(t => [t, 0])), vote = (i: number, by: number) => {
    const track = first[i];
    if (track) votes.set(track, votes.get(track)! + by);
  };
  const now = (t: Track) => votes.get(t)!, always = (t: Track) => t.surest;
  const most = (of: Track[], count: (t: Track) => number) => of.reduce((a, b) => count(a) >= count(b) ? a : b);
  const aside = new Map(tracks.map(t => [t, mean([...t.boxes.values()].map(b => Math.abs(middle(b).x - width / 2)))]));
  const tall = new Map(tracks.map(t => [t, mean([...t.boxes.values()].map(b => middle(b).height))]));
  const end = (t: Track) => frames[t.at[t.at.length - 1]].timestampMs;
  /** Whom of people who run together the film is about: nobody who is behind the one it is surest of most often, or gone sooner. */
  const filmed = (of: Track[]) => {
    const top = most(of, always);
    const middlemost = most(of.filter(t =>
      always(t) * AS_OFTEN >= always(top) && tall.get(t)! >= AS_TALL * tall.get(top)! && end(t) >= end(top) - PAUSE_MS), t => -aside.get(t)!);
    return aside.get(top)! - aside.get(middlemost)! > NEARER * width ? middlemost : top;
  };
  /** How often it is surest of one of these while somebody is in the picture. Before they came it could not choose them. */
  const during = (one: Track, of: Track[]) => first.slice(one.at[0], one.at[one.at.length - 1] + 1).filter(t => t && of.includes(t)).length;
  let from = 0, to = 0, before: Track | null = null;

  /** Who the runner is in a frame. */
  const choose = (i: number): Track | null => {
    const there = tracks.filter(t => t.at[0] <= i && t.at[t.at.length - 1] >= i);
    if (!there.some(now)) return null;
    /** Somebody and all who go along with them. */
    const group = (one: Track) => there.filter(t => t === one || now(t) && together(t, one, frames, from, to - 1));
    const surest = most(there, now);
    if (!before || !there.includes(before)) return filmed(group(surest));
    const own = group(before);
    if (!own.includes(surest) && always(surest) > RATHER * during(surest, own)) return filmed(group(surest));
    const other = filmed(own);
    return other !== before && always(other) > RATHER * during(other, [before]) ? other : before;
  };

  return frames.map(({ timestampMs }, i) => {
    while (to < frames.length && frames[to].timestampMs <= timestampMs + PAUSE_MS) vote(to++, 1);
    while (frames[from].timestampMs < timestampMs - PAUSE_MS) vote(from++, -1);
    const runner = before = choose(i);
    if (!runner) return null;
    // Not found here, they are between where they were found last and are found next
    let last = i, next = i;
    while (!runner.boxes.has(last)) last--;
    while (!runner.boxes.has(next)) next++;
    const box = runner.boxes.get(last)!, time = (place: number) => frames[place].timestampMs;
    return last === next ? box : between(box, runner.boxes.get(next)!, (timestampMs - time(last)) / (time(next) - time(last)));
  });
}

// ── By the points of the body ────────────────────────────────────────────────

/** Points of a post or a bush are about half as sure as those of a person. */
const AS_SURE = 0.7;
/** Further than this from one frame to the next, in lengths of the trunk, it is somebody else. */
const JUMP = 1.5;

const sure = (p: PoseFrame) => mean(p.score.slice(0, 17));

function jumps(a: PoseFrame, b: PoseFrame): boolean {
  const [p, q] = [a, b].map(({ x, y }) => {
    const hips = [(x[11] + x[12]) / 2, (y[11] + y[12]) / 2], shoulders = [(x[5] + x[6]) / 2, (y[5] + y[6]) / 2];
    return { hips, trunk: Math.hypot(hips[0] - shoulders[0], hips[1] - shoulders[1]) };
  });
  return Math.hypot(p.hips[0] - q.hips[0], p.hips[1] - q.hips[1]) > JUMP * Math.max(p.trunk, q.trunk);
}

/** The frames with somebody in them, cut where nobody is seen for a while and where the place changes with a jump. */
function partsOf(poses: PoseFrame[]): PoseFrame[][] {
  const parts: PoseFrame[][] = [];
  let last: PoseFrame | undefined;
  for (const p of poses) {
    if (!runnerSeen(p.score)) continue;
    if (!last || p.timestampMs - last.timestampMs > PAUSE_MS || jumps(last, p)) parts.push([]);
    parts[parts.length - 1].push(p);
    last = p;
  }
  return parts;
}

/**
 * While the runner is out of the picture the networks take a post or someone far away for one.
 * Hides the parts whose points are much less sure than those of the longest.
 */
export function onlyTheRunner(poses: PoseFrame[]): PoseFrame[] {
  const parts = partsOf(poses);
  if (parts.length < 2) return poses;
  const longest = parts.reduce((a, b) => b.length > a.length ? b : a), least = AS_SURE * mean(longest.map(sure));
  const others = new Set(parts.filter(part => mean(part.map(sure)) < least).flat());
  return poses.map(p => others.has(p) ? { ...p, score: p.score.map(() => 0) } : p);
}

/**
 * When the skeleton goes over to another person or shot, each seen for a second or longer, so that the results are of
 * both: in seconds, or null when it stays with one.
 */
export function goesOver(poses: PoseFrame[]): number | null {
  const long = partsOf(poses).filter(part => part[part.length - 1].timestampMs - part[0].timestampMs >= 1000);
  const other = long.find(([first], i) => {
    const last = long[i - 1]?.at(-1);
    return last && first.timestampMs - last.timestampMs <= PAUSE_MS && jumps(last, first);
  });
  return other ? other[0].timestampMs / 1000 : null;
}
