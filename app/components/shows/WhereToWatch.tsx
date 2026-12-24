"use client";
import Image from "next/image";
import { useId } from "react";
import { tmdbImageUrl, type WatchProvider, type WhereToWatch as Places } from "@/lib/show-types";
import styles from "./WhereToWatch.module.css";

function Services({ label, services }: { label: string; services: readonly WatchProvider[] }) {
  const id = useId();
  if (!services.length) return null;
  return (
    <div className={styles.way}>
      <h4 id={id}>{label}</h4>
      <ul aria-labelledby={id}>
        {services.map(({ name, logoPath }) => (
          <li key={name}>
            {logoPath ? (
              <Image
                loader={({ src, width }) => tmdbImageUrl(src, width)}
                src={logoPath}
                alt=""
                width={36}
                height={36}
                className={styles.logo}
              />
            ) : (
              <span className={styles.logo} data-letter={name[0]} aria-hidden="true" />
            )}
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Where a title can be watched in Portugal: with a subscription, free, or
 * rented or bought. From JustWatch through TMDB, whose terms ask for its name
 * here. Nothing until TMDB has been asked (`places` null).
 */
export function WhereToWatch({ places }: { places: Places | null | undefined }) {
  const id = useId();
  if (!places) return null;
  const { link, stream, free, rent, buy } = places;
  // The same service usually does both: named once.
  const paid = [...new Map([...rent, ...buy].map((service) => [service.name, service])).values()];
  const nowhere = !stream.length && !free.length && !paid.length;
  return (
    <section className={styles.places} aria-labelledby={id}>
      <h3 id={id}>Where to watch in Portugal</h3>
      {nowhere ? (
        <p className={styles.nowhere}>Not on any service in Portugal right now.</p>
      ) : (
        <div className={styles.ways}>
          <Services label="Stream" services={stream} />
          <Services label="Free" services={free} />
          <Services label="Rent or buy" services={paid} />
        </div>
      )}
      <p className={styles.source}>
        From JustWatch.
        {link && !nowhere && (
          <>
            {" "}
            <a href={link} target="_blank" rel="noopener noreferrer">
              See the links on TMDB
            </a>
          </>
        )}
      </p>
    </section>
  );
}
