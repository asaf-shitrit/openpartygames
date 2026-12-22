// "Artist's Pick": the artist's favourite of the fake titles, stamped on it in the reveal. It sits
// in the row's own flow, never over it, so it cannot cover a long title, a name or an avatar.
import { Stamp } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import type { DoodleFooledTitle } from "../state";

export interface PickStampProps {
  title: Pick<DoodleFooledTitle, "picked">;
  size: number;
}

/** Nothing on a title the artist did not pick. */
export function PickStamp({ title, size }: PickStampProps) {
  const { t } = useLocale();
  if (title.picked !== true) return null;
  return (
    <Stamp size={size} tilt={-2} style={{ flexShrink: 0, padding: "0 8px", borderWidth: 3, whiteSpace: "nowrap" }}>
      {t.doodleBluff.artistPickStamp}
    </Stamp>
  );
}
