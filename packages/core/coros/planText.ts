import type { Course } from '@isostride/core/plan';

/**
 * The planner's answers of COROS's tools read out of their text (ADR "COROS through its MCP server": text
 * written for a language model, not data), against the text as COROS wrote it on 8 Dec 2026: the schedule
 * of days, a workout's or a plan's details with its "Course JSON", the library of workouts and of plans, and
 * the ids a creation answers with. A change of that text shows as nothing read, not as wrong workouts.
 */

/** A text sent as a quoted JSON string, as it reads; another as it is. */
export function plainText(text: string): string {
  const t = text.trim();
  if (t.startsWith('"') && t.endsWith('"')) {
    try {
      const s = JSON.parse(t);
      if (typeof s === 'string') return s;
    } catch {
      // Not a JSON string after all: read as it is.
    }
  }
  return text;
}

/** "49:50" or "1:07:50" as seconds; null for anything else. */
export function clockSeconds(text: string | undefined): number | null {
  const m = text?.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

const field = (block: string, name: string): string | undefined => block.match(new RegExp(`^\\s*${name}:\\s*(.+)$`, 'mi'))?.[1].trim();
const kmField = (block: string) => { const v = field(block, 'Distance')?.match(/([\d.]+)\s*km/i); return v ? Math.round(Number(v[1]) * 1000) : null; };
const loadField = (block: string) => { const v = field(block, 'Load')?.match(/([\d.]+)/); return v ? Number(v[1]) : null; };

/** A workout on COROS's schedule, as queryTrainingSchedule lists it. */
export interface CorosScheduled {
  /** yyyy-mm-dd */
  date: string;
  name: string;
  /** the plan it belongs to; null: a workout of its own (from the library or made for the day) */
  planId: string | null;
  idInPlan: string;
  metres: number | null;
  seconds: number | null;
  load: number | null;
}

/** The workouts of queryTrainingSchedule's answer, each a block beginning with its day and its name. */
export function readSchedule(text: string): CorosScheduled[] {
  const out: CorosScheduled[] = [];
  for (const block of plainText(text).split(/\r?\n\s*\r?\n/)) {
    const lines = block.trim().split(/\r?\n/);
    const date = lines[0]?.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || lines.length < 2) continue;
    const idInPlan = field(block, 'idInPlan');
    if (!idInPlan) continue;
    out.push({ date, name: lines[1].trim(), planId: field(block, 'Plan ID') ?? null, idInPlan, metres: kmField(block), seconds: clockSeconds(field(block, 'Estimated Time')), load: loadField(block) });
  }
  return out;
}

/** The JSON object that begins at `from` in a text (its braces balanced, strings read as strings), or null. */
function objectAt(text: string, from: number): { json: string; end: number } | null {
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return { json: text.slice(from, i + 1), end: i + 1 };
  }
  return null;
}

/** A course of a details answer: the day it is on (a plan's), its number in the plan, its status, the course. */
export interface FoundCourse {
  date: string | null;
  dayNo: number | null;
  status: string | null;
  course: Course;
}

/** Every "Course JSON: {…}" of an answer, each with the "Day n - yyyy-mm-dd" and the "[status, …]" written before it. */
export function readCourses(text: string): FoundCourse[] {
  const plain = plainText(text);
  const out: FoundCourse[] = [];
  let from = 0;
  for (;;) {
    const at = plain.indexOf('Course JSON:', from);
    if (at < 0) break;
    const brace = plain.indexOf('{', at);
    const found = brace >= 0 ? objectAt(plain, brace) : null;
    if (!found) break;
    const before = plain.slice(0, at);
    const day = [...before.matchAll(/^Day (\d+) - (\d{4}-\d{2}-\d{2})/gm)].at(-1);
    const status = [...before.matchAll(/^Course \d+ \[([^,\]]+)/gm)].at(-1)?.[1] ?? null;
    try {
      const course = JSON.parse(found.json) as Course;
      out.push({ date: day?.[2] ?? null, dayNo: day ? Number(day[1]) : null, status, course });
    } catch {
      // A course that does not read is left out.
    }
    from = found.end;
  }
  return out;
}

/** A workout of COROS's library, as queryWorkoutLibrary lists it. */
export interface CorosLibraryWorkout {
  workoutId: string;
  name: string;
  /** COROS's name of its sport ("Running") */
  sport: string;
  metres: number | null;
  seconds: number | null;
  load: number | null;
  overview: string;
}

/** Numbered entries of a list ("1. Name [A] [b]\n   Field: …"), each its title line and its block. */
function entries(text: string): { title: string; tags: string[]; block: string }[] {
  const plain = plainText(text);
  const heads = [...plain.matchAll(/^\d+\.\s+(.+)$/gm)];
  return heads.map((m, i) => {
    const block = plain.slice(m.index!, heads[i + 1]?.index ?? plain.length);
    const tags = [...m[1].matchAll(/\[([^\]]+)\]/g)].map((t) => t[1]);
    return { title: m[1].replace(/\s*\[[^\]]+\]/g, '').trim(), tags, block };
  });
}

export function readWorkoutLibrary(text: string): CorosLibraryWorkout[] {
  return entries(text).flatMap(({ title, tags, block }) => {
    const workoutId = field(block, 'Workout ID');
    return workoutId ? [{ workoutId, name: title, sport: tags[0] ?? '', metres: kmField(block), seconds: clockSeconds(field(block, 'Estimated Time')), load: loadField(block), overview: field(block, 'Overview') ?? '' }] : [];
  });
}

/** A plan of COROS's library of plans, as queryTrainingPlanLibrary lists it. */
export interface CorosPlanRecord {
  planId: string;
  name: string;
  /** "Not started", "In progress", "Completed" */
  status: string;
  /** "library" or "execution" */
  role: string;
  editable: boolean;
  /** yyyy-mm-dd, when the plan is on dates */
  start: string | null;
  end: string | null;
  weeks: number | null;
  overview: string;
}

export function readPlanLibrary(text: string): CorosPlanRecord[] {
  return entries(text).flatMap(({ title, tags, block }) => {
    const planId = field(block, 'Plan ID');
    if (!planId) return [];
    const dates = field(block, 'Dates')?.match(/(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})/);
    const weeks = field(block, 'Weeks');
    return [{
      planId, name: title, status: tags[0] ?? '', role: field(block, 'Record role') ?? '', editable: /^yes/i.test(field(block, 'Editable via MCP') ?? ''),
      start: dates?.[1] ?? null, end: dates?.[2] ?? null, weeks: weeks ? Number(weeks) : null, overview: field(block, 'Overview') ?? '',
    }];
  });
}

/** The cursor of the next page of a list, when it says there is more. */
export const nextCursor = (text: string): string | null => (/hasMore\W+true/i.test(plainText(text)) ? plainText(text).match(/nextCursor\W+([\w-]+)/i)?.[1] ?? null : null);

/** A plan's details: its name, overview, dates, weeks and periodization ("Phase 1: Base (a to b), 8 weeks"). */
export interface CorosPlanDetails {
  name: string;
  overview: string;
  start: string | null;
  end: string | null;
  weeks: number | null;
  editable: boolean;
  phases: { name: string; weeks: number }[];
  courses: FoundCourse[];
}

export function readPlanDetails(text: string): CorosPlanDetails {
  const plain = plainText(text);
  const dates = field(plain, 'Dates')?.match(/(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})/);
  const weeks = field(plain, 'Weeks');
  return {
    name: field(plain, 'Name') ?? '',
    overview: field(plain, 'Overview') ?? '',
    start: dates?.[1] ?? null,
    end: dates?.[2] ?? null,
    weeks: weeks ? Number(weeks) : null,
    editable: /^yes/i.test(field(plain, 'Editable via MCP') ?? ''),
    phases: [...plain.matchAll(/^Phase \d+:\s*([^(\n]+?)\s*\([^)]*\),\s*(\d+)\s*weeks?/gim)].map((m) => ({ name: m[1].trim(), weeks: Number(m[2]) })),
    courses: readCourses(plain),
  };
}

/** The id an answer gives under a name ("Workout ID: 4815…", "idInPlan: 52", "Plan ID: 4805…"). */
export const idIn = (text: string, name: 'Workout ID' | 'idInPlan' | 'Plan ID'): string | null => plainText(text).match(new RegExp(`${name}\\W+(\\d+)`, 'i'))?.[1] ?? null;
