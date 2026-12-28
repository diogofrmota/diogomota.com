"use client";
import { PickDialog, type PickLimit } from "@/components/trackers/PickDialog";
import { airedEpisodes, statusChange, titleKey, today, type LibraryItem, type MediaType } from "@/lib/show-types";
import { lengthFacts } from "./facts";
import { useLibrary } from "./library";
import { useOpenTitle, useShowsType } from "./shows-data";
import { Poster } from "./TitleGrid";

const limits: Record<MediaType, readonly PickLimit[]> = {
  movie: [
    { label: "Any length", most: null },
    { label: "Up to 1h 30m", most: 90 },
    { label: "Up to 2h", most: 120 },
  ],
  tv: [
    { label: "Any length", most: null },
    { label: "Up to 30m", most: 30 },
    { label: "Up to 45m", most: 45 },
  ],
};

/** Not out yet: nothing to start tonight. */
const isOut = (item: LibraryItem) =>
  item.type === "tv"
    ? !item.episodesPerSeason?.length || airedEpisodes(item) > 0
    : !item.year || item.year <= Number(today().slice(0, 4));

/** Pick for me, of the planned movies or TV shows of the tab. */
export function PickTitle() {
  const library = useLibrary();
  const type = useShowsType();
  const openTitle = useOpenTitle();
  if (!library.items) return null;
  const planned = library.items.filter(
    (item) => item.type === type && item.library.status === "planned" && isOut(item),
  );
  const start = (item: LibraryItem) => {
    library.change(item, statusChange(item, "watching"));
    library.undo.schedule({
      label: `Watching “${item.title}”`,
      // Done already: nothing is left for when the Undo goes.
      commit: () => {},
      onUndo: () => library.change(item, { status: "planned" }),
    });
  };
  return (
    <PickDialog
      picks={planned.map((item) => ({
        key: titleKey(item),
        title: item.title,
        facts: [item.year, lengthFacts(item)].filter(Boolean).join(" · "),
        picture: <Poster title={item} sizes="160px" />,
        size: (type === "movie" ? item.runtime : item.episodeRuntime) ?? null,
        open: () => openTitle(item),
        start: () => start(item),
      }))}
      limits={limits[type]}
      limitsLabel={type === "movie" ? "How long you have" : "How long an episode is"}
      startLabel="Start watching"
    />
  );
}
