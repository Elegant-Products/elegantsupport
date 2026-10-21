import { useTranslation } from "react-i18next";
import type { TagColor } from "../../../shared/types";
import { tagColorValue } from "../../components/badges";
import { SwatchGroup, type Swatch } from "../../components/swatch-group";

const TAG_COLORS: TagColor[] = ["claret", "amber", "green", "blue", "slate", "violet"];

interface TagColorPickerProps {
  label: string;
  value: TagColor;
  onChange: (color: TagColor) => void;
}

/** The six tag colours, picked with the shared swatch control. */
export function TagColorPicker({ label, value, onChange }: TagColorPickerProps) {
  const { t } = useTranslation("settings");
  const swatches: Swatch<TagColor>[] = [];
  for (const color of TAG_COLORS) {
    swatches.push({ value: color, label: t(`tags.modal.colours.${color}`), color: tagColorValue(color) });
  }
  return <SwatchGroup label={label} value={value} swatches={swatches} onChange={onChange} />;
}
