import { useState } from "react";
import { valuesDiffer } from "../components/leave-guard";

/**
 * A settings form's values: what is saved now, with the fields changed in this form on top.
 * Save sends only `changes`, so a page left open never puts back the values it opened with
 * over ones saved somewhere else since.
 */
export function useSettingChanges<Settings extends object>(saved: Settings) {
  const [changes, setChanges] = useState<Partial<Settings>>({});

  function change<Key extends keyof Settings>(key: Key, value: Settings[Key]) {
    setChanges((current) => {
      const next = { ...current, [key]: value };
      if (!valuesDiffer(value, saved[key])) {
        delete next[key];
      }
      return next;
    });
  }

  /** Once `sent` is saved, those fields follow the saved settings again. One changed again meanwhile stays changed. */
  function forgetSaved(sent: Partial<Settings>) {
    setChanges((current) => {
      const next = { ...current };
      for (const key of Object.keys(sent) as Array<keyof Settings>) {
        if (current[key] === sent[key]) {
          delete next[key];
        }
      }
      return next;
    });
  }

  const values: Settings = { ...saved, ...changes };
  const isDirty = Object.keys(changes).length > 0;
  return { values, changes, change, forgetSaved, isDirty };
}
