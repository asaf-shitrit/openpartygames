import { useLocale } from "@opg/i18n";
import { Icon } from "../Icon";
import type { IconName } from "../Icon";
import type { KeepsakeStatus } from "./useKeepsake";

const ICONS = {
  save: "save",
  saving: "pencil",
  done: "check",
  failed: "reload",
} satisfies Record<KeepsakeStatus, IconName>;

export interface KeepsakeLabelProps {
  status: KeepsakeStatus;
  /** What it says before it is tapped, when "Save" is not enough. */
  idle?: string;
}

/** The inside of a save button: what tapping it does, then how that is going. */
export function KeepsakeLabel({ status, idle }: KeepsakeLabelProps) {
  const { t } = useLocale();
  return (
    <span aria-live="polite" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
      <Icon name={ICONS[status]} size={22} color="var(--opg-marker)" />
      <span>{status === "save" && idle !== undefined ? idle : t.kit.keepsake[status]}</span>
    </span>
  );
}
