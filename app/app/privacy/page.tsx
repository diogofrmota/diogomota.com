import type { Metadata } from "next";
import Link from "next/link";
import { getUser } from "@/auth";
import { AppFrame } from "@/components/common/AppShell";
import ui from "@/components/common/ui.module.css";
import { SiteFrame } from "@/components/site/SiteFrame";
import { appViewport } from "@/lib/apps";
import { contactEmail } from "@/lib/site";
import { defaultTheme } from "@/lib/themes";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "privacy",
  description: "What diogomota.com keeps about you, why, and how to take it with you or delete it.",
  alternates: { canonical: "/privacy" },
};

export const viewport = appViewport;

/** The day what this page says last changed: set it with every change to the words. */
const lastChanged = "2027-01-02";
const longDate = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

// What the apps keep about their users (AC1), in plain words: linked from
// sign-up, the website's footer and /account. Logged out, in the website's
// frame (SiteFrame); logged in, in the apps' frame and the user's theme, as
// /account is. Questions go through /about's Get in touch form, there when
// CONTACT_EMAIL is set (lib/site.ts); without it, "ask Diogo". The address
// itself is never shown. What it says of the companies: resend.com/security/gdpr
// (what it stores is in the US whatever the sending region, 30 days on its plan)
// and CONTACT_EMAIL's mailbox. A change there, or to what is kept, changes this page.
export default async function PrivacyPage() {
  const user = await getUser();
  const contact = contactEmail() !== null;
  const page = (
    <article className={`${styles.page} ${user ? "" : styles.inSite}`}>
      <h1 className={ui.heading}>Privacy</h1>
      <p className={ui.muted}>
        diogomota.com is a personal site with small apps (a shared planner, trackers and a fitness log), run by Diogo
        Mota in Lisbon, Portugal, who decides what it keeps and answers for it (the controller, in the law&rsquo;s
        words). This is what it keeps about you, why, and what you can do about it.
      </p>

      <h2>What it keeps</h2>
      <ul>
        <li>
          <strong>Your account:</strong> your name, username, email and password (only a hash of it, never the password
          itself), your theme, and your profile picture if you add one (made small, without its location or other
          metadata). Someone with an account who types your exact username, or opens the link you give them, sees your
          name, username and picture, to add you as a friend; not whoever you blocked.
        </li>
        <li>
          <strong>Planner:</strong> your groups (you can be in several, of up to ten people each), their names and
          members, each one&rsquo;s calendar events (their place, link, notes, time zone and how they repeat too) and
          task lists (with each task&rsquo;s checklist and when it was done), and recipes (their ingredients, steps,
          notes, tags and links), their photos (made smaller, without their location or other metadata) and favourites.
          A deleted recipe stays in the group&rsquo;s bin for 30 days, unless you delete it for good there; a deleted
          task list is kept for a day, so Undo can put it back. Everyone in a group sees and changes what is in it, and
          nobody else. The servings you choose, the ingredients you tick off while cooking and what you typed in a task
          or an event and didn&rsquo;t save stay on your device, until you log out. Which events you pin, to count down
          to them on home, only you see; nor does anyone else see how many tasks you ticked off each day, which are kept
          when a task is deleted, without saying what it was.
        </li>
        <li>
          <strong>Planner&rsquo;s calendar link:</strong> if you subscribe to the calendar from another app, it uses a
          secret link. Whoever has the link can read the events of all your groups, everyone&rsquo;s as well as yours,
          without logging in, and so can the calendar app you give it to (Google, Apple or Microsoft, say). Each person
          has their own; Make a new link, in Planner&rsquo;s settings, stops the old one.
        </li>
        <li>
          <strong>Calendars your group follows:</strong> when someone adds one by its link, the link, who added it and
          its events (their titles, days and hours, from three months ago to about a year ahead). The site reads it once
          a day, telling the calendar&rsquo;s own site nothing about you. Everyone in the group sees the events, but the
          link is never shown again, to anyone. Removing the calendar, or whoever added it leaving the group, deletes it
          with its events.
        </li>
        <li>
          <strong>Notifications:</strong> when to remind you and what to tell you about (Planner, Fitness, new episodes
          of the TV shows you watch or finished, with how many you were told of, what friends send you, and how your
          day&rsquo;s tasks went), the last time you looked, and, if you turn them on on a device, the address its
          browser gives for sending them there. It goes when you turn them off or log out.
        </li>
        <li>
          <strong>Trackers, movies and TV shows:</strong> your library (what you watch, plan, finished and stopped, and
          your progress), the days you finished something or watched an episode, your thumbs up and down, what you hide
          from friends, and what you recommend with its note. Only friends you accepted see your library and thumbs on
          your profile, without what you hide, what you stopped (unless it is a favourite or has your thumb) and those
          days. Only the friends you send a recommendation to see it. A file from Letterboxd is read on your device:
          only its movies&rsquo; names and years, their dates, and which you watched or liked are sent.
        </li>
        <li>
          <strong>Trackers, books:</strong> your books, the shelf each is on, how far you are, when you finished it, the
          pages you read each day, your thumb, and which you hide from friends. Your accepted friends can see them on
          your profile, without the ones you hide or stopped (unless it has your thumb); only you see when you finished
          and what you read each day.
        </li>
        <li>
          <strong>Trackers, your days and goals:</strong> the days you watched or read something (also when you later
          remove what it was, without saying what), and your goals for the year. How far along the goals are, the badges
          and the looks back at a month or a year are worked out from these. Only you see them; a picture you share of
          one is made on your device, with only its numbers.
        </li>
        <li>
          <strong>Fitness:</strong> your gym routines, workouts (exercises, sets, reps and weights), runs, and races
          (their name, day, distance, the time you aim for and your notes), your meals (what you call each, its kcal and
          its day), the steps and water you log each day, your goals for the day, the week and each lift, those you had
          before you changed them, how long a workout took, and how you set it up (the cards you hide, the rest timer,
          the days you train and when to remind you). You type your steps in: the site can&rsquo;t read them from your
          phone. The steps you logged before they were taken off Fitness are shown again. Only you see any of it. A
          picture of your week or year is made on your device, and goes nowhere unless you share it.
        </li>
        <li>
          <strong>Fitness, health data:</strong> your body weight, the weight you aim for (and what you weighed when you
          set it), the supplements you take and what you tell the kcal calculator (your sex, the year you were born,
          your height and how active you are), only if you allow it in Fitness&rsquo;s Diet. Only you see them. They are
          never in a reminder or in a picture to share. A supplement you remove is deleted; the days you took it keep
          only that one was taken. Health data, at the bottom of Diet, takes that back and deletes them all.
        </li>
        <li>
          <strong>Friends:</strong> your friends and requests, and who you blocked, which they aren&rsquo;t told. A
          request that was declined is remembered for 30 days, so it isn&rsquo;t sent again meanwhile. Your profiles in
          Trackers share statistics, plans and progress with accepted friends only. When you cheer a friend for
          something they finished, only they see it; when a friend watches or finishes something you recommended to
          them, you can be told, unless they hide it.
        </li>
        <li>
          <strong>Activity:</strong> what you did lately (an event added, moved or deleted, a show or book finished),
          shown to your group or your friends for 60 days.
        </li>
        <li>
          <strong>Sessions:</strong> a cookie that keeps you logged in, and which devices are logged in (their IP
          address and browser), so logging out or changing your password can end them. Another remembers which tab of
          Trackers you opened last. No tracking or advertising cookies, and no analytics.
        </li>
        <li>
          <strong>On your device:</strong> the apps keep a copy of what they last showed, to open offline. It goes when
          you log out, or, if you were logged out from another device, the next time this one is online. Changes made
          offline that couldn&rsquo;t be sent yet stay until you log in on it again, unless you choose to delete them as
          you log out.
        </li>
        <li>
          <strong>Messages:</strong> what you send from Get in touch or Report a bug: your name, email and message, and
          with a bug report your username, your browser and the site&rsquo;s version. They are emailed to Diogo and
          aren&rsquo;t kept on the site.
        </li>
        <li>
          <strong>Server logs:</strong> for each page or file asked for, the IP address, the time, the address on the
          site and how it was answered. The app&rsquo;s own log has its errors, which can quote what a request was
          about, an email address say.
        </li>
      </ul>

      <h2>Why it may</h2>
      <p>The law (the GDPR) asks for a reason for each thing kept. These are the site&rsquo;s:</p>
      <ul>
        <li>
          <strong>To give you what you signed up for</strong> (a contract, article 6(1)(b)): your account, your session,
          and what you put in Planner, Trackers and Fitness.
        </li>
        <li>
          <strong>Because you said yes</strong> (consent, articles 6(1)(a) and 9(2)(a)): your body weight, goal weight,
          supplements and what you tell the kcal calculator, which can say something about your health, and
          notifications on a device. You can take it back at any time; what was done before stays lawful.
        </li>
        <li>
          <strong>To keep the site safe and working, and to answer you</strong> (legitimate interests, article 6(1)(f)):
          the devices logged in, the server logs, limits on how often a network can try things, warnings about your
          account, backups, and the messages you send.
        </li>
      </ul>
      <p>
        You need a name, a username, an email and a password to have an account; the rest is up to you. Nothing here
        decides anything about you by itself.
      </p>

      <h2>Who else gets it</h2>
      <p>Nobody sells it, and it isn&rsquo;t used for advertising. These companies take part in running the site:</p>
      <ul>
        <li>
          <strong>OVH</strong> (France) has the server, in Europe, with the database, photos, logs and backups.
        </li>
        <li>
          <strong>Resend</strong> (United States) sends the site&rsquo;s emails. It keeps your email address, the emails
          and its log of them in the United States, for 30 days.
        </li>
        <li>
          <strong>Google</strong> (United States) has the mailbox that messages from Get in touch and Report a bug go
          to.
        </li>
        <li>
          <strong>Your browser&rsquo;s maker</strong> (Google, Apple, Mozilla or Microsoft), only if you turn
          notifications on: it delivers them to your device. They are encrypted, so it can&rsquo;t read them, but it
          sees that this site sent you one, and when.
        </li>
        <li>
          <strong>TMDB</strong> (United States), where the movies and TV shows in Trackers come from, sees your IP
          address and browser as the posters load. The site asks it for titles and searches without saying who you are.
        </li>
        <li>
          <strong>Open Library</strong>, of the Internet Archive (United States), is the same for books and their
          covers.
        </li>
        <li>
          <strong>A recipe site</strong>, only when you import a recipe from its link: this site&rsquo;s server reads
          that page, without saying who asked.
        </li>
      </ul>

      <h2>Outside the EU</h2>
      <p>
        So some of it goes to the United States. For Resend and Google, that is covered by the EU&ndash;US Data Privacy
        Framework, which the European Commission found to protect it well enough, and by its standard contractual
        clauses. For TMDB and Open Library, your browser asks them for the pictures of what you chose to look up, which
        Trackers can&rsquo;t show without (article 49(1)(b)). If you don&rsquo;t want that, don&rsquo;t open Trackers:
        the other apps never contact them.
      </p>

      <h2>How long</h2>
      <ul>
        <li>What you put in the apps, and your account: until you delete it, or your account.</li>
        <li>
          A login: 30 days from the last day you used it, or a day without Remember me. Its IP address and browser are
          deleted within an hour or so of it ending.
        </li>
        <li>Activity: 60 days.</li>
        <li>
          Server logs: the list of requests until newer ones take its place (it has a fixed size, 30 MB); the
          app&rsquo;s errors, 14 days.
        </li>
        <li>Messages to Diogo: as long as it takes to deal with them, or until you ask for them to be deleted.</li>
        <li>Backups: two weeks.</li>
      </ul>

      <h2>Your rights</h2>
      <p>You can ask for any of these, free, and get an answer within a month:</p>
      <ul>
        <li>
          <strong>See it and take it with you:</strong> in <Link href="/account">Account</Link>, Data / Privacy page has{" "}
          <strong>Download my data</strong>, a zip file with everything you have in the apps, your photos included.
        </li>
        <li>
          <strong>Correct it:</strong> in Account and in the apps.
        </li>
        <li>
          <strong>Delete it:</strong> <strong>Delete my account</strong>, in the same place, deletes it all at once: you
          leave your groups (each goes with its last member, with its calendar, tasks, recipes and photos) and your
          library, friends, books, fitness log and activity go. Backups forget it within two weeks.
        </li>
        <li>
          <strong>Take back your consent</strong> for health data, in Fitness&rsquo;s Diet, and for notifications, in
          Planner&rsquo;s.
        </li>
        <li>
          <strong>Object to, or limit,</strong> what is kept for the site&rsquo;s own reasons (its legitimate interests,
          above).
        </li>
      </ul>
      <p>
        For anything the site doesn&rsquo;t have a button for, and for questions:{" "}
        {contact ? (
          <>
            send a message from <Link href="/about#contact">About</Link>.
          </>
        ) : (
          "ask Diogo."
        )}
      </p>
      <p>
        If you think your data isn&rsquo;t treated as it should be, you can complain to Portugal&rsquo;s data protection
        authority, the <a href="https://www.cnpd.pt/cidadaos/participacoes/">CNPD</a> (Comissão Nacional de Proteção de
        Dados), or to the one where you live or work. You don&rsquo;t have to ask here first.
      </p>
      <p className={ui.note}>
        Last changed on <time dateTime={lastChanged}>{longDate(lastChanged)}</time>.
      </p>
    </article>
  );
  if (!user)
    return (
      <SiteFrame theme={defaultTheme} user={null} current="privacy">
        {page}
      </SiteFrame>
    );
  return (
    <AppFrame theme={user.themePreference} username={user.username} name={user.name} avatarUrl={user.avatarUrl}>
      {page}
    </AppFrame>
  );
}
