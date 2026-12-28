// A week or a year as a picture to show to others (RecapDialog.tsx). It is drawn on
// this device and goes nowhere until it is shared; the body weight and the
// supplements are never in what it is made from (lib/fitness-recap.ts).

/** Fitness's colors on black (Fitness.module.css): a canvas can't read the page's. */
const inks = {
  days: "#4cd98a",
  lifting: "#8a90ff",
  running: "#00e0e0",
  steps: "#fe79ac",
  record: "#ffad4f",
} as const;

export type PictureStat = { label: string; value: string; ink: keyof typeof inks };

const width = 1080;
const height = 1350;
const edge = 80;
const gap = 32;
const family = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';

/** The picture: what it is of, and up to six numbers. Null where the browser can't draw one. */
export function recapPicture({
  title,
  subtitle,
  stats,
}: {
  title: string;
  subtitle: string;
  stats: readonly PictureStat[];
}): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d");
  if (!c) return Promise.resolve(null);

  /** A line of text, made smaller until it fits. */
  function write(text: string, x: number, y: number, room: number, size: number, weight: number, color: string) {
    let now = size;
    do c!.font = `${weight} ${now}px ${family}`;
    while (c!.measureText(text).width > room && (now -= 2) > 20);
    c!.fillStyle = color;
    c!.fillText(text, x, y, room);
  }

  c.fillStyle = "#000";
  c.fillRect(0, 0, width, height);
  const glow = c.createRadialGradient(width, 0, 0, width, 0, 1100);
  glow.addColorStop(0, "rgb(86 68 246 / 0.55)");
  glow.addColorStop(1, "rgb(86 68 246 / 0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, width, height);

  write("Fitness", edge, 140, 600, 44, 600, inks.lifting);
  write(title, edge, 262, width - 2 * edge, 112, 700, "#fff");
  write(subtitle, edge, 330, width - 2 * edge, 40, 500, "#b4b4bd");

  const shown = stats.slice(0, 6);
  const rows = Math.ceil(shown.length / 2);
  const card = { width: (width - 2 * edge - gap) / 2, height: Math.min(300, (1210 - 390 - (rows - 1) * gap) / rows) };
  shown.forEach(({ label, value, ink }, i) => {
    // The last one of an odd number takes the whole line.
    const alone = i === shown.length - 1 && i % 2 === 0;
    const x = edge + (i % 2) * (card.width + gap);
    const y = 390 + Math.floor(i / 2) * (card.height + gap);
    const wide = alone ? width - 2 * edge : card.width;
    c.fillStyle = "#1c1c1f";
    c.beginPath();
    c.roundRect(x, y, wide, card.height, 48);
    c.fill();
    write(value, x + 40, y + card.height / 2 + 22, wide - 80, 88, 700, inks[ink]);
    write(label, x + 40, y + card.height / 2 + 82, wide - 80, 36, 500, "#d5d5dc");
  });

  write(window.location.host, edge, 1286, 600, 34, 500, "#8b8b96");
  return new Promise((done) => canvas.toBlob(done, "image/png"));
}

/** Hands a picture to the device's share sheet, or saves it where there is none. False when the share sheet was closed. */
export async function sharePicture(picture: Blob, name: string, title: string): Promise<"shared" | "saved" | null> {
  const file = new File([picture], name, { type: picture.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (error) {
      if ((error as Error).name === "AbortError") return null;
      // Not allowed to: saved instead.
    }
  }
  const url = URL.createObjectURL(picture);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
}
