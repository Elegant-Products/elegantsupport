import { getShellGate } from "../extensions";
import { AppShell } from "./app-shell";

/** The signed-in frame, behind the host's gate when it has set one (setShellGate). */
export function GatedShell() {
  const Gate = getShellGate();
  if (Gate === null) {
    return <AppShell />;
  }
  return (
    <Gate>
      <AppShell />
    </Gate>
  );
}
