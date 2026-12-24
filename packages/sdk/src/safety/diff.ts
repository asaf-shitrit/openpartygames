// Says where two frames differ, so a failure names the field that gave a secret away.
import type { Json } from "./table";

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
