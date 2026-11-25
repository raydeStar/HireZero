import { useState } from "react";
import { company, preference, savePreference } from "../lib/api";

// These are private to the current browser and loaded company. They never write to a work record.
export function useWorkspacePreference<T>(name: string, fallback: T) {
  const key = `workspace:${company() || "local-company"}:${name}`;
  const [value, setValue] = useState(() => preference(key, fallback));
  function save(next: T) {
    savePreference(key, next);
    setValue(next);
  }
  return [value, save] as const;
}
