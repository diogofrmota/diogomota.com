"use client";
import Image from "next/image";
import { useState } from "react";
import attributionStyles from "@/components/trackers/Attribution.module.css";
import styles from "./TmdbAttribution.module.css";

// What TMDB's terms ask of every app that uses its data and posters
// (themoviedb.org/api-terms-of-use): its logo, less prominent than the app's
// own name, and that the app isn't endorsed by it. The logo file is TMDB's own,
// unchanged. At the bottom of Discover and of a title's panel.
export function TmdbAttribution() {
  // Offline before it was ever loaded: its name instead of a broken picture.
  const [failed, setFailed] = useState(false);
  return (
    <footer className={attributionStyles.attribution}>
      <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer" className={styles.tmdbLink}>
        {failed ? (
          "TMDB"
        ) : (
          <Image src="/logos/tmdb.svg" alt="TMDB" width={62} height={8} onError={() => setFailed(true)} />
        )}
      </a>
      <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    </footer>
  );
}
