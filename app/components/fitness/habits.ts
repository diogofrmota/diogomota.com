import { scoreDays, streakOf } from "@/lib/fitness-goals";
import { weekChallenge } from "@/lib/fitness-challenge";
import { levelOf, pointsByDay } from "@/lib/fitness-levels";
import { momentsOf } from "@/lib/fitness-moments";
import { milestones } from "@/lib/fitness-stats";
import type { FitnessData } from "@/lib/fitness-types";
import { remember } from "./progress-cache";

// What all the days logged come to: their scores, the days in a row, the level and
// the milestones. Each is worked out once for the same data (useFitness's `counted`),
// however many places show it: Today, the streak's sheet, Progress, what is celebrated.

export const scoresOf = (data: FitnessData, today: string) =>
  remember(data, `scores:${today}`, () => scoreDays(data, today));

export const streakIn = (data: FitnessData, today: string) =>
  remember(data, `streak:${today}`, () => streakOf(scoresOf(data, today), today));

export const pointsIn = (data: FitnessData, today: string) =>
  remember(data, `points:${today}`, () => pointsByDay(data, scoresOf(data, today)));

export const levelIn = (data: FitnessData, today: string) =>
  remember(data, `level:${today}`, () => levelOf(pointsIn(data, today)));

export const challengeIn = (data: FitnessData, today: string) =>
  remember(data, `challenge:${today}`, () => weekChallenge(data, scoresOf(data, today), today));

export const milestonesIn = (data: FitnessData, today: string) =>
  remember(data, `milestones:${today}`, () => milestones(data, scoresOf(data, today), today));

export const momentsIn = (data: FitnessData, today: string) =>
  remember(data, `moments:${today}`, () => momentsOf(data, scoresOf(data, today), today, milestonesIn(data, today)));
