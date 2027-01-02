"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useFitness } from "./fitness-data";

// The day being filled in, one for Diet and Workout: gone to yesterday in one, the other
// is on it too. Today to start with, on each visit, and again once the day changes, so
// nothing is logged on a day left open from before by mistake.

type DayContextValue = {
  /** A date in Lisbon, never past today. */
  day: string;
  isToday: boolean;
  /** Goes to a day; today or later is today. */
  setDay: (date: string) => void;
};

const DayContext = createContext<DayContextValue | null>(null);

export function useDay(): DayContextValue {
  const value = useContext(DayContext);
  if (!value) throw new Error("useDay must be used inside a DayProvider");
  return value;
}

export function DayProvider({ children }: { children: ReactNode }) {
  const { today } = useFitness();
  /** The day picked, and the day it was picked on. */
  const [picked, setPicked] = useState<{ day: string; on: string } | null>(null);
  const setDay = useCallback((day: string) => setPicked(day < today ? { day, on: today } : null), [today]);
  const day = picked?.on === today ? picked.day : today;
  const value = useMemo(() => ({ day, isToday: day === today, setDay }), [day, today, setDay]);
  return <DayContext value={value}>{children}</DayContext>;
}
