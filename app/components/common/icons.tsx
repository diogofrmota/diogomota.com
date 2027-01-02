// Line icons for the apps, 24x24, drawn in the text color with one stroke
// weight, so every icon reads as part of one set (the text glyphs ‹ › ⋯ ♥ ★ ↗
// they replaced each had their own). `filled` fills the shape too, for the
// pressed state of a toggle (a favourite's heart).
// Decorative: the button or link around one carries the label.
function Icon({ children, filled = false }: { children: React.ReactNode; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function SearchIcon() {
  return (
    <Icon>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </Icon>
  );
}

export function GripIcon() {
  return (
    <Icon>
      <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="3" />
    </Icon>
  );
}

export function TrashIcon() {
  return (
    <Icon>
      <path d="M4.5 7h15M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </Icon>
  );
}

export function UserIcon() {
  return (
    <Icon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5c.9-3.8 3.9-6 7.5-6s6.6 2.2 7.5 6" />
    </Icon>
  );
}

// Two people: something for a whole group (Planner's Group events).
export function UsersIcon() {
  return (
    <Icon>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20c.7-3.2 3.3-5.2 6.5-5.2s5.8 2 6.5 5.2" />
      <path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6M17.8 14.9c2 .7 3.3 2.5 3.7 5.1" />
    </Icon>
  );
}

export function LogoutIcon() {
  return (
    <Icon>
      <path d="M14 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14M10 12h10M16.5 8l4 4-4 4" />
    </Icon>
  );
}

export function ChevronDownIcon() {
  return (
    <Icon>
      <path d="m6 9 6 6 6-6" />
    </Icon>
  );
}

export function ChevronLeftIcon() {
  return (
    <Icon>
      <path d="m15 6-6 6 6 6" />
    </Icon>
  );
}

export function ChevronRightIcon() {
  return (
    <Icon>
      <path d="m9 6 6 6-6 6" />
    </Icon>
  );
}

/** A dialog's close button. */
export function CloseIcon() {
  return (
    <Icon>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}

export function PlusIcon() {
  return (
    <Icon>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  );
}

export function MinusIcon() {
  return (
    <Icon>
      <path d="M5 12h14" />
    </Icon>
  );
}

export function CheckIcon() {
  return (
    <Icon>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Icon>
  );
}

/**
 * Watching: a play button. Its box is right of center, so its weight (the
 * triangle's middle, a third of the way in from its flat side) is centered:
 * centered by its box, it looks pushed to the left.
 */
export function PlayIcon() {
  return (
    <Icon>
      <path d="M8.5 5.5v13L19 12z" />
    </Icon>
  );
}

/** Planned: a bookmark. */
export function BookmarkIcon() {
  return (
    <Icon>
      <path d="M7 4.5h10v15l-5-3.5-5 3.5z" />
    </Icon>
  );
}

/** Completed: a tick in a circle. */
export function DoneIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.25 12.25 2.5 2.5 5-5" />
    </Icon>
  );
}

/** Stopped, given up on: a square (a stop button) in a circle. */
export function StoppedIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.5 9.5h5v5h-5z" />
    </Icon>
  );
}

export function ClockIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </Icon>
  );
}

export function CalendarIcon() {
  return (
    <Icon>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </Icon>
  );
}

/** Favourite: outlined, or filled once it is one. */
export function HeartIcon({ filled = false }: { filled?: boolean }) {
  return (
    <Icon filled={filled}>
      <path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z" />
    </Icon>
  );
}

/** More actions: three dots in a row. */
export function MoreIcon() {
  return (
    <Icon>
      <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="3" />
    </Icon>
  );
}

/** Opens somewhere else (another site, in a new tab). */
export function ExternalIcon() {
  return (
    <Icon>
      <path d="M14 5h5v5M19 5l-8 8M17 14v4a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 5 18V8.5A1.5 1.5 0 0 1 6.5 7H10" />
    </Icon>
  );
}

/** A pencil, for something that can be changed (the profile picture in Account). */
export function PencilIcon() {
  return (
    <Icon>
      <path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4Z" />
      <path d="m14.5 6.5 3 3" />
    </Icon>
  );
}

/** A photo: a frame with a hill and the sun, for choosing a profile picture. */
export function PhotoIcon() {
  return (
    <Icon>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m20.5 15.5-4.5-4.5-9 8" />
    </Icon>
  );
}

// The tabs along the bottom of a phone's screen (AppShell): Tasks, Settings,
// Library and Discover; Calendar and Profile are CalendarIcon and UserIcon.

/** A list with ticks: task lists. */
export function TasksIcon() {
  return (
    <Icon>
      <path d="m4 6.5 1.5 1.5 3-3M4 13.5 5.5 15l3-3M11.5 7h8.5M11.5 14h8.5M11.5 19.5h8.5" />
    </Icon>
  );
}

/** A bell: what the others changed, and reminders (Planner's notifications). */
export function BellIcon() {
  return (
    <Icon>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 21h4" />
    </Icon>
  );
}

export function SettingsIcon() {
  return (
    <Icon>
      <path d="m9.5 3-.6 2.1-1.5.9-2.1-.5-2.5 4.3 1.5 1.6v1.7l-1.5 1.6 2.5 4.3 2.1-.5 1.5.9.6 2.1h5l.6-2.1 1.5-.9 2.1.5 2.5-4.3-1.5-1.6v-1.7l1.5-1.6-2.5-4.3-2.1.5-1.5-.9L14.5 3z" />
      <circle cx="12" cy="12" r="3" />
    </Icon>
  );
}

/** A padlock: what only a group sees (Planner's group settings). */
export function LockIcon() {
  return (
    <Icon>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </Icon>
  );
}

/** Posters side by side: the user's library. */
export function LibraryIcon() {
  return (
    <Icon>
      <rect x="3.5" y="4" width="5" height="16" rx="1" />
      <rect x="10" y="4" width="5" height="16" rx="1" />
      <path d="m16.7 5.3 3.8 14.2" />
    </Icon>
  );
}

/** A compass: finding something new. */
export function CompassIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </Icon>
  );
}

/** Sharing a link: the phone's share sheet. */
export function ShareIcon() {
  return (
    <Icon>
      <path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12" />
    </Icon>
  );
}

/** A rounded square with a plus: Safari's Add to Home Screen (the front page's guide). */
export function AddSquareIcon() {
  return (
    <Icon>
      <rect x="4" y="4" width="16" height="16" rx="3.5" />
      <path d="M12 8.5v7M8.5 12h7" />
    </Icon>
  );
}

/** Arrows in a loop: something that repeats. */
export function RepeatIcon() {
  return (
    <Icon>
      <path d="M17 2.5 20 5.5l-3 3M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5 4 18.5l3-3M20 13v1.5a4 4 0 0 1-4 4H4" />
    </Icon>
  );
}

/** A pin on a map: where something is. */
export function PinIcon() {
  return (
    <Icon>
      <path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </Icon>
  );
}

/** Lines of writing: a note. */
export function NoteIcon() {
  return (
    <Icon>
      <path d="M4 6.5h16M4 12h16M4 17.5h10" />
    </Icon>
  );
}

/** A copy of something: copying a link. */
export function CopyIcon() {
  return (
    <Icon>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2" />
      <path d="M15.5 8.5V6A2 2 0 0 0 13.5 4H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
    </Icon>
  );
}

/** An arrow out of a box: sending a title to someone. */
export function SendIcon() {
  return (
    <Icon>
      <path d="m21 3-9.5 9.5M21 3l-6.5 18-3-8.5L3 9.5z" />
    </Icon>
  );
}

/** Three lines: the website's menu on a phone (SiteHeader). */
export function MenuIcon() {
  return (
    <Icon>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Icon>
  );
}

/** An arrow down onto a line: Download my data. */
export function DownloadIcon() {
  return (
    <Icon>
      <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
    </Icon>
  );
}

/** An open book: a recipe book. */
export function BookIcon() {
  return (
    <Icon>
      <path d="M12 6.5C10.3 5.2 7.9 4.5 4 4.5v13c3.9 0 6.3.7 8 2 1.7-1.3 4.1-2 8-2v-13c-3.9 0-6.3.7-8 2zM12 6.5v13" />
    </Icon>
  );
}

// Fitness: its tabs (Diet, Workout, Stats) and what is logged in them.

/** A fork and a knife: what was eaten. */
export function CutleryIcon() {
  return (
    <Icon>
      <path d="M5.5 3v5.5a3 3 0 0 0 6 0V3M8.5 3v18M17.5 21V3c-2.6 1.3-3.5 4.2-3.5 7.5V14h3.5" />
    </Icon>
  );
}

/** A dumbbell: a workout. */
export function DumbbellIcon() {
  return (
    <Icon>
      <rect x="5" y="6.5" width="3.5" height="11" rx="1" />
      <rect x="15.5" y="6.5" width="3.5" height="11" rx="1" />
      <path d="M2.5 10v4M21.5 10v4M8.5 12h7" />
    </Icon>
  );
}

/** A line going up its axes: the stats. */
export function ChartIcon() {
  return (
    <Icon>
      <path d="M4 4.5v15h16M7.5 15l3.5-4 3 2.5 5-6" />
    </Icon>
  );
}

/** A drop of water. */
export function DropIcon() {
  return (
    <Icon>
      <path d="M12 3.5c3.6 4.3 6 7.5 6 10.6a6 6 0 0 1-12 0c0-3.1 2.4-6.3 6-10.6z" />
    </Icon>
  );
}

/** A bathroom scale: body weight. */
export function ScaleIcon() {
  return (
    <Icon>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M8 10.5a5 5 0 0 1 8 0M12 10.5l1.6-2.4" />
    </Icon>
  );
}

/** A capsule: supplements. */
export function PillIcon() {
  return (
    <Icon>
      <path d="m10.5 20.5 10-10a4.95 4.95 0 0 0-7-7l-10 10a4.95 4.95 0 0 0 7 7zM8.5 8.5l7 7" />
    </Icon>
  );
}

/** A running shoe: a run. */
export function ShoeIcon() {
  return (
    <Icon>
      <path d="M2.5 16V8l3.5 1 1.5-3h3l2.5 4.2 5.6 1.3a3 3 0 0 1 2.4 2.9V16zM2.5 16v2.5h19V16M9.5 9.8l1.7-.9M10.8 12l1.7-.9" />
    </Icon>
  );
}

/** A trophy: a personal record. */
export function TrophyIcon() {
  return (
    <Icon>
      <path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0zM7.5 6H5v1a3.5 3.5 0 0 0 3 3.4M16.5 6H19v1a3.5 3.5 0 0 1-3 3.4M12 13.5V17M8.5 20.5h7M10 17h4v3.5h-4z" />
    </Icon>
  );
}

export function ChevronUpIcon() {
  return (
    <Icon>
      <path d="m6 15 6-6 6 6" />
    </Icon>
  );
}

/**
 * A football: a followed team's games (Calendar). A picture rather than a line icon: black
 * and white on any theme, in an outline of a gray that shows on a light page and a dark one.
 */
export function BallIcon() {
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="15" fill="#fff" />
      {/* The pentagon in the middle, then the five at its edge, from the top round. */}
      <path
        fill="#18181b"
        d="M16 10.3 21.4 14.2 19.4 20.6H12.6L10.6 14.2ZM16 5.4 20.3 4.2 19.9 1.5A15 15 0 0 0 12.1 1.5L11.7 4.2ZM26.1 12.7 28.6 16.4 31 15.2A15 15 0 0 0 28.6 7.8L25.9 8.2ZM22.3 24.6 19.5 28.1 21.4 30A15 15 0 0 0 27.7 25.4L26.4 23ZM9.7 24.6 5.6 23 4.3 25.4A15 15 0 0 0 10.6 30L12.5 28.1ZM5.9 12.7 6.1 8.2 3.4 7.8A15 15 0 0 0 1 15.2L3.4 16.4Z"
      />
      {/* The seams between them. */}
      <path
        stroke="#18181b"
        strokeWidth="1.2"
        strokeLinecap="round"
        d="M16 10.3V5.4M21.4 14.2 26.1 12.7M19.4 20.6 22.3 24.6M12.6 20.6 9.7 24.6M10.6 14.2 5.9 12.7"
      />
      <circle cx="16" cy="16" r="15" fill="none" stroke="#71717a" />
    </svg>
  );
}

export function ThumbUpIcon({ filled = false }: { filled?: boolean }) {
  return (
    <Icon filled={filled}>
      <path d="M7 11v9H4v-9zM7 11l4-8a2.5 2.5 0 0 1 2.5 2.8L13 9h5.2a2 2 0 0 1 2 2.4l-1.4 7a2 2 0 0 1-2 1.6H7" />
    </Icon>
  );
}

export function ThumbDownIcon({ filled = false }: { filled?: boolean }) {
  return (
    <Icon filled={filled}>
      <path d="M17 13V4h3v9zM17 13l-4 8a2.5 2.5 0 0 1-2.5-2.8L11 15H5.8a2 2 0 0 1-2-2.4l1.4-7a2 2 0 0 1 2-1.6H17" />
    </Icon>
  );
}

export function EyeOffIcon() {
  return (
    <Icon>
      <path d="M4 4l16 16M9.9 5.2A9.7 9.7 0 0 1 12 5c5.5 0 9 7 9 7a16 16 0 0 1-2.7 3.5M6.5 6.9A15.6 15.6 0 0 0 3 12s3.5 7 9 7a9.3 9.3 0 0 0 4.5-1.2M10 10a2.8 2.8 0 0 0 4 4" />
    </Icon>
  );
}

// A flame: days in a row (Fitness).
export function FlameIcon() {
  return (
    <Icon>
      <path d="M12 3c.6 3.2 5.5 5.4 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2 .9-3.4 2-4.5.3 1.4.9 2.2 1.8 2.6C10 8.6 10.5 5.5 12 3Z" />
    </Icon>
  );
}

// A moon: a rest day (Fitness).
export function MoonIcon() {
  return (
    <Icon>
      <path d="M20 14.2A8.5 8.5 0 1 1 9.8 4a6.7 6.7 0 0 0 10.2 10.2Z" />
    </Icon>
  );
}

// A target: a goal (Fitness).
export function TargetIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12h.01" strokeWidth="3" />
    </Icon>
  );
}

// A flag: a race (Fitness).
export function FlagIcon() {
  return (
    <Icon>
      <path d="M6 21V4M6 4.500c4-2 7.5 2 12.5 0v9c-5 2-8.5-2-12.5 0" />
    </Icon>
  );
}

// Two footsteps: steps walked (Fitness).
export function StepsIcon() {
  return (
    <Icon>
      <path d="M8 3.500c1.8 0 2.8 1.8 2.8 4.2 0 1.5-.5 2.5-.7 3.800H5.800C5.5 10 5 9 5 7.5 5 5.2 6.2 3.5 8 3.500ZM6 14.500h4c0 1.7-.6 3-2 3s-2-1.3-2-3Z" />
      <path d="M16.3 7c1.8 0 2.9 1.6 2.9 3.8 0 1.5-.5 2.5-.8 4.200h-4.200c-.2-1.5-.7-2.5-.7-4C13.5 8.8 14.5 7 16.3 7ZM14.3 18h4c0 1.6-.6 2.8-2 2.800s-2-1.2-2-2.800Z" />
    </Icon>
  );
}

// A medal: a milestone reached (Fitness).
export function MedalIcon() {
  return (
    <Icon>
      <circle cx="12" cy="15" r="5.5" />
      <path d="M9.5 10 6 3.500M14.5 10 18 3.500M10 3.500l2 4 2-4" />
    </Icon>
  );
}

/** A party popper: a cheer (Trackers). */
export function CheerIcon() {
  return (
    <Icon>
      <path d="M6.5 11 3.500 20.500 13 17.500M6.500 11c1-1 3.200 0 4.900 1.700s2.600 3.900 1.600 4.800M13 9.500c.2-1.500 1-2.300 2.300-2.300 1.200 0 1.800-.8 1.700-2 0-1 .6-1.600 1.500-1.700M11 3.500c.9 1.200.8 2.400-.2 3.500M20.500 13c-1.400-.8-2.600-.6-3.500.5M15 3.500h.01M20.500 8.500h.01M18.500 18.500h.01" />
    </Icon>
  );
}

/** A cloud with a line through it: no connection. */
export function OfflineIcon() {
  return (
    <Icon>
      <path d="M8.5 6.6A6 6 0 0 1 17.6 10a4 4 0 0 1 2.7 6.6M17 18H7.5A4.5 4.5 0 0 1 6 9.3M4 4l16 16" />
    </Icon>
  );
}

/** Something went wrong. */
export function ProblemIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v4.5M12 16h.01" />
    </Icon>
  );
}
