// What a player put in the room-code field, turned into the code they meant.
import { ROOM_CODE_LENGTH, ROOM_CODE_RE, normalizeRoomCode } from "@opg/protocol";

/** The path segment of a pasted link that holds a room code, or "" when none does. */
function codeFromLink(value: string): string {
  const path = value.split(/[?#]/)[0] ?? "";
  const codes = path
    .split("/")
    .map(normalizeRoomCode)
    .filter((segment) => ROOM_CODE_RE.test(segment));
  return codes.at(-1) ?? "";
}

/**
 * Typed letters, a pasted code with stray spaces, or a pasted invite link
 * (`https://…/BBXR`) all give the code: upper case, letters only, at most four.
 */
export function roomCodeFromInput(value: string): string {
  const source = value.includes("/") ? codeFromLink(value) : value;
  return source
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, ROOM_CODE_LENGTH);
}
