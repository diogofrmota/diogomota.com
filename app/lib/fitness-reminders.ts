import "server-only";
import { calendarZone, datePlus, localParts } from "./calendar";
import { query } from "./db";
import { readFitness } from "./fitness";
import { dayScore, firstDay, scoreDays, streakOf, trainedDays, trainingDay, whatCounts } from "./fitness-goals";
import { weekLine, weekRecap } from "./fitness-recap";
import { countOf, mondayOf, quietAfter, type FitnessData } from "./fitness-types";
import { nextRoutine } from "./fitness-workout";
import { morning, type PushMessage } from "./notification-types";
import { sendPush } from "./push";
import { instantIn } from "./time-zones";

// What Fitness tells to the devices of who asked for it (fitness_settings, set in
// components/fitness/RemindersDialog.tsx; lib/reminders.ts looks every minute): in the
// evening, that the day doesn't count for the streak yet; on the days they train, that
// nothing was trained yet; and on Monday morning, how the week before went. Each only
// when there is something to do or to tell, and nothing of what is health data: a
// notification shows on a locked phone.

/** Whether they have logged anything, or changed their reminders (`chosen`, a day), lately enough to be told more. */
function listening(data: FitnessData, day: string, chosen: string): boolean {
  const since = datePlus(day, -quietAfter);
  const lately = ({ date }: { date: string }) => date >= since;
  return chosen >= since || data.days.some(lately) || data.workouts.some(lately) || data.runs.some(lately);
}

/** In the evening, what would still make the day count; null once it does. */
export function eveningMessage(data: FitnessData, day: string): PushMessage | null {
  const score = dayScore(data, day);
  if (score.counts) return null;
  const { current, rests } = streakOf(scoreDays(data, day), day);
  const needed = whatCounts(score);
  const rest = rests ? ` Or rest: you have ${countOf(rests, "rest day")} to use.` : "";
  return {
    title: current ? `Your ${current}-day streak` : "How was today?",
    body: current
      ? `Today doesn't count yet: ${needed} makes it ${current + 1}.${rest}`
      : `Log your day: ${needed} starts a streak.`,
    url: "/fitness",
    tag: "fitness-day",
  };
}

/** On a day they train, that it is one, and the routine that is next; null once they started a workout or ran. */
export function trainingMessage(data: FitnessData, day: string): PushMessage | null {
  const started = trainedDays(data).has(day) || data.workouts.some(({ date }) => date === day);
  if (started || !trainingDay(data.settings, day)) return null;
  const next = nextRoutine(data.routines, data.workouts);
  return {
    title: "It's a training day",
    body: next ? `Next: ${next.name}.` : "A workout or a run, as you like.",
    url: `/fitness/workout?${new URLSearchParams({ p: `start:${day}` })}`,
    tag: "fitness-training",
  };
}

/** On a Monday, how the week before went; null on another day, or with nothing done in it. */
export function weekMessage(data: FitnessData, day: string): PushMessage | null {
  if (mondayOf(day) !== day || !firstDay(data)) return null;
  const monday = datePlus(day, -7);
  const recap = weekRecap(data, scoreDays(data, day), monday, day);
  if (!recap) return null;
  return {
    title: recap.best ? "Your best week so far" : "Your week in Fitness",
    body: weekLine(recap),
    url: `/fitness/stats?${new URLSearchParams({ p: `week:${monday}` })}`,
    tag: "fitness-week",
  };
}

type Asked = {
  userId: string;
  eveningAt: string | null;
  trainAt: string | null;
  recap: boolean;
  /** When the reminders, or another of the settings, were last changed. */
  updatedAt: Date;
};

/** The day (in Lisbon) on which a time of the clock came after `from` and by `to`; null when it didn't. */
function dayAt(time: string | null, from: Date, to: Date): string | null {
  if (!time) return null;
  const at = (day: string) => instantIn(calendarZone, Date.parse(`${day}T${time}:00Z`));
  const days = new Set([localParts(from).date, localParts(to).date]);
  return [...days].find((day) => at(day) > from.getTime() && at(day) <= to.getTime()) ?? null;
}

/** Sends what was asked for a time after `from` and by `now`. */
export async function sendFitness(from: Date, now: Date): Promise<void> {
  const { rows } = await query<Asked>(
    `SELECT s.user_id AS "userId", to_char(s.evening_at, 'HH24:MI') AS "eveningAt",
       to_char(s.train_at, 'HH24:MI') AS "trainAt", s.recap, s.updated_at AS "updatedAt"
     FROM fitness_settings s
     WHERE (s.evening_at IS NOT NULL OR s.train_at IS NOT NULL OR s.recap)
       AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = s.user_id)`,
  );
  for (const { userId, eveningAt, trainAt, recap, updatedAt } of rows) {
    const due = [
      { day: dayAt(eveningAt, from, now), message: eveningMessage, hours: 3 },
      { day: dayAt(trainAt, from, now), message: trainingMessage, hours: 4 },
      { day: dayAt(recap ? morning : null, from, now), message: weekMessage, hours: 12 },
    ].filter(({ day }) => day !== null);
    if (!due.length) continue;
    try {
      const data = await readFitness(userId);
      for (const { day, message, hours } of due) {
        const said = listening(data, day!, localParts(updatedAt).date) && message(data, day!);
        if (said) await sendPush(userId, said, { ttl: hours * 3600 });
      }
    } catch (error) {
      // The others are still told.
      console.error("Telling someone of their Fitness failed", error);
    }
  }
}
