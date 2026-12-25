// Says where two frames differ, so a failure names the field that gave a secret away.
import type { PlayerId } from "@opg/protocol";
import type { Json, Table } from "./table";

/** Deep enough to name a view's field ("game.view.voteCounts"), and no deeper: below it come ids. */
const NAMED_DEPTH = 3;

/**
 * Where two values first differ, as the keys that lead there. Null when they are the same, whatever
 * order their fields are in. It stops at the first difference: a saved game runs to megabytes.
 */
function pathOfChange(a: Json | undefined, b: Json | undefined): string[] | null {
  if (!(a instanceof Object) || !(b instanceof Object)) return a === b ? null : [];
  if (Array.isArray(a) !== Array.isArray(b)) return [];
  const left = new Map(Object.entries(a));
  const right = new Map(Object.entries(b));
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    const inner = pathOfChange(left.get(key), right.get(key));
    if (inner !== null) return [key, ...inner];
  }
  return null;
}

/** The first field whose value differs between two JSON texts, whatever order their fields are in. */
export function changedField(a: string, b: string): string | null {
  if (a === b) return null;
  return pathOfChange(JSON.parse(a), JSON.parse(b))?.slice(0, NAMED_DEPTH).join(".") ?? null;
}

/** The same, but two texts that only order their fields differently count as different too. */
export function firstDifference(a: string, b: string): string | null {
  return a === b ? null : (changedField(a, b) ?? "the order of its fields");
}

/** Every screen that differs between two rooms with the same people in them, and its first field that does. */
export function changedScreens(a: Table, b: Table, compare: typeof changedField): { viewer: PlayerId; at: string }[] {
  const others = new Map(b.frames().map(({ viewer, json }) => [viewer, json]));
  return a.frames().flatMap(({ viewer, json }) => {
    const at = compare(json, others.get(viewer) ?? "null");
    return at === null ? [] : [{ viewer, at }];
  });
}

/** A field's name for every item that has it: a key with a digit in it is an index or an id. */
export function nameOf(path: string): string {
  return path.replace(/[^.]*\d[^.]*/g, "*");
}

/** The problems whose check came out true. */
export function found(checks: ReadonlyArray<[wrong: boolean, problem: string]>): string[] {
  return checks.filter(([wrong]) => wrong).map(([, problem]) => problem);
}
