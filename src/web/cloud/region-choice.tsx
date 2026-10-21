import { useTranslation } from "react-i18next";
import type { DataRegion } from "../../shared/types";
import { ChoiceGroup } from "../components/choice-group";

const regions: DataRegion[] = ["us", "eu"];

interface RegionChoiceProps {
  /** Ids start with this; the first card's id is `${id}-us`, for focusing it. */
  id: string;
  region: DataRegion | null;
  error: string | undefined;
  onChange: (region: DataRegion) => void;
}

/** Where a workspace's data is stored. Chosen once, at sign-up or when creating a workspace. */
export function RegionChoice({ id, region, error, onChange }: RegionChoiceProps) {
  const { t } = useTranslation("cloud");
  const options = regions.map((value) => ({
    value,
    label: t(`signUp.region.names.${value}`),
    description: t(`signUp.region.details.${value}`),
  }));

  return (
    <ChoiceGroup
      id={id}
      label={t("signUp.region.label")}
      hint={t("signUp.region.hint")}
      error={error}
      required
      layout="grid"
      value={region}
      options={options}
      onChange={onChange}
    />
  );
}
