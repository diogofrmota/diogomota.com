"use client";
import dynamic from "next/dynamic";
import { useId, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { CloseIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import dialogStyles from "@/components/trackers/Dialog.module.css";
import { useAppView } from "@/hooks/useAppView";
import { parseTitleKey } from "@/lib/show-types";
import type { SharedBook } from "@/lib/social-types";
import type { Theme } from "@/lib/themes";
import type { SocialApp } from "./social-data";

type Host = { userId: string; version: string; theme: Theme; friendBooks?: readonly SharedBook[] };

/** The panels couldn't be loaded: no connection, or the site was updated since the page opened. */
function Unavailable() {
  const id = useId();
  const { panels, closePanel } = useAppView();
  if (!panels.length) return null;
  return (
    <Dialog className={`${dialogStyles.dialog} ${dialogStyles.menuDialog}`} aria-labelledby={id} onClose={closePanel}>
      <div className={dialogStyles.dialogBody}>
        <div className={dialogStyles.dialogHeader}>
          <h2 id={id}>Couldn&rsquo;t open this</h2>
          <button type="button" className={dialogStyles.close} aria-label="Close" onClick={closePanel}>
            <CloseIcon />
          </button>
        </div>
        <p className={ui.muted}>Check your connection, then reload the page.</p>
      </div>
    </Dialog>
  );
}
const orUnavailable = () => ({ default: Unavailable });

// Each with its app's data, loaded only once something of it is opened.
const ShowsHost = dynamic<Host>(() => import("@/components/shows/PanelsHost").catch(orUnavailable), { ssr: false });
const BooksHost = dynamic<Host>(() => import("./FriendBook").catch(orUnavailable), { ssr: false });

/** Which app a panel is of: "title:tv:1396" is Shows', "work:OL893414W" Books'. */
export function panelApp(panel: string | undefined): SocialApp | null {
  const [kind, id = ""] = (panel ?? "").split(/:(.*)/);
  if (kind === "title" || (kind === "actions" && parseTitleKey(id))) return "shows";
  return ["book", "work", "friend-book", "actions"].includes(kind) ? "books" : null;
}

/**
 * The panels of a profile that aren't those of the app it is in: a title and a
 * book open over it, and closing one is back on it. A friend's profile is a page
 * of its own, so both are here; yours, in Shows, has only Books' to add.
 */
export function ProfilePanels({ of, ...host }: Host & { of: readonly SocialApp[] }) {
  const { panels } = useAppView();
  const app = panelApp(panels.at(-1));
  // Once opened they stay: what was changed in one is still being saved after it closes, with its Undo.
  const [used, setUsed] = useState<readonly SocialApp[]>([]);
  if (app && of.includes(app) && !used.includes(app)) setUsed([...used, app]);
  return (
    <>
      {used.includes("shows") && <ShowsHost {...host} />}
      {used.includes("books") && <BooksHost {...host} />}
    </>
  );
}
