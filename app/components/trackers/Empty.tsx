import { Button } from "@/components/common/ui";
import discoverStyles from "./Discover.module.css";
import viewStyles from "./View.module.css";

// Nothing to show, however it came to that: a section's one line (EmptyNote), a
// search's or a list's (EmptyState), a whole library's (Welcome), and one that
// didn't load (LoadFailed).

/** A section, or a search, with nothing in it: an icon, one line and the way on. */
export function EmptyNote({
  icon,
  role,
  children,
}: {
  icon: React.ReactNode;
  role?: "status";
  children: React.ReactNode;
}) {
  return (
    <p className={`${viewStyles.empty} ${viewStyles.emptyNote}`} role={role}>
      {icon}
      <span>{children}</span>
    </p>
  );
}

/** A library with nothing in it: what goes there, and its first step (then any other way in). */
export function Welcome({
  icon,
  heading,
  actions,
  children,
}: {
  icon: React.ReactNode;
  heading: string;
  actions: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={viewStyles.welcome}>
      <span className={viewStyles.welcomeIcon}>{icon}</span>
      <h2>{heading}</h2>
      <p>{children}</p>
      <div className={viewStyles.offerButtons}>{actions}</div>
    </div>
  );
}

/**
 * Nothing here (yet): an icon, one line, what to do about it. With `status`,
 * the line is said by screen readers as it comes (a search that found nothing).
 */
export function EmptyState({
  icon,
  text,
  hint,
  status = false,
  children,
}: {
  icon: React.ReactNode;
  text: string;
  hint?: string;
  status?: boolean;
  /** One action. */
  children?: React.ReactNode;
}) {
  return (
    <div className={discoverStyles.empty}>
      <span className={discoverStyles.emptyIcon} aria-hidden="true">
        {icon}
      </span>
      <p className={discoverStyles.emptyText} role={status ? "status" : undefined}>
        {text}
      </p>
      {hint && <p className={discoverStyles.emptyHint}>{hint}</p>}
      {children}
    </div>
  );
}

/** A library that couldn't be loaded, with nothing of it kept on this device: why, and Retry. */
export function LoadFailed({
  icon,
  message,
  onRetry,
}: {
  icon: React.ReactNode;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className={viewStyles.loadFailed} role="alert">
      {icon}
      <p>{message}</p>
      <Button onClick={onRetry}>Retry</Button>
    </div>
  );
}
