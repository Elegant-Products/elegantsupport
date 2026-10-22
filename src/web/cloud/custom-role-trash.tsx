import { ShieldCheck } from "lucide-react";
import type { TrashKindDisplay } from "../extensions";

/** Custom roles on the Trash page. Only the cloud edition has them, so only it registers this tab. */
export const customRoleTrash: TrashKindDisplay<"customRole"> = {
  kind: "customRole",
  labelKey: "cloud:customRoles.trash.label",
  path: "custom-roles",
  icon: ShieldCheck,
  emptyTitleKey: "cloud:customRoles.trash.empty",
  columns: [
    { labelKey: "cloud:customRoles.trash.role", render: (role) => <span className="font-medium text-ink">{role.name}</span> },
    { labelKey: "cloud:customRoles.trash.description", render: (role) => <span className="block min-w-48 text-muted">{role.description}</span> },
  ],
  nameOf: (role) => role.name,
  openPath: () => "/people/staff/roles",
  order: 80,
};
