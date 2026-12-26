"use client";
import { useFormDraft as useCommonFormDraft } from "@/components/common/form-guards";
import { useFitness } from "./fitness-data";

export { useOnce } from "@/components/common/form-guards";

/** Fitness's forms, each under its own name: "run" is kept as "fitness-run". Never health data (components/common/form-guards.ts). */
export function useFormDraft<Fields extends Record<string, unknown>>(
  form: string,
  id: string,
  now: Fields,
  isFields: (value: unknown) => value is Fields,
) {
  const { userId } = useFitness();
  return useCommonFormDraft(userId, `fitness-${form}`, id, now, isFields);
}
