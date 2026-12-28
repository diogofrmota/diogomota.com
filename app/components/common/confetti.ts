import { overEverything, reducedMotion } from "./motion";

// Confetti over the whole screen, for the few things that deserve it: a movie, a show or a
// book finished, a goal reached, the day's tasks all done (docs/decisions/0048). Drawn on a
// canvas over everything, which takes no taps and goes by itself; nothing with reduced
// motion. What was reached is always said in words too (each app's Celebrations).

/** What it is made of, besides paper: popcorn for a movie, stars for a show, pages for a book, sparks for a workout. */
export type Pieces = "paper" | "popcorn" | "stars" | "pages" | "sparks";

/** Bright on Light and on Dark alike. */
const colors = ["#ff2d6f", "#ff8a00", "#ffc400", "#12c26b", "#1e9bff", "#8b5cff"];
const golds = ["#ffd447", "#ffb300", "#fff0a8", "#e89400"];
/** One in so many is golden: a small surprise, now and then. */
const goldenOneIn = 12;

const lastsMs = 3600;
/** Over its last part it fades, whatever is still in the air. */
const fadesMs = 700;

type Piece = {
  draw: (context: CanvasRenderingContext2D) => void;
  x: number;
  y: number;
  /** Pixels a second. */
  vx: number;
  vy: number;
  turn: number;
  spin: number;
  /** Paper flips as it falls: how far round it is, and how fast. */
  flip: number;
  flips: number;
  /** How much of its way sideways it sways. */
  sway: number;
  /** Seconds before it is thrown. */
  wait: number;
};

const between = (from: number, to: number) => from + Math.random() * (to - from);
const oneOf = <T>(all: readonly T[]) => all[Math.floor(Math.random() * all.length)];

function paper(color: string): Piece["draw"] {
  const [w, h] = oneOf([
    [10, 6],
    [7, 12],
    [4, 16],
    [9, 9],
  ]);
  const round = Math.random() < 0.2;
  return (context) => {
    context.fillStyle = color;
    if (!round) return context.fillRect(-w / 2, -h / 2, w, h);
    context.beginPath();
    context.arc(0, 0, 5, 0, 2 * Math.PI);
    context.fill();
  };
}

function star(color: string, size: number, points = 5): Piece["draw"] {
  const inner = points === 4 ? 0.32 : 0.45;
  return (context) => {
    context.fillStyle = color;
    context.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const [far, angle] = [size * (i % 2 ? inner : 1), (i * Math.PI) / points - Math.PI / 2];
      context.lineTo(Math.cos(angle) * far, Math.sin(angle) * far);
    }
    context.fill();
  };
}

function popcorn(): Piece["draw"] {
  const puffs = [
    [-4, -2, 5],
    [4, -3, 5.5],
    [0, 4, 5],
    [0, -1, 4.5],
  ] as const;
  return (context) => {
    // A darker edge, so it shows on a light page too.
    for (const [fill, more] of [
      ["#d9a441", 1.2],
      ["#fff3cf", 0],
    ] as const) {
      context.fillStyle = fill;
      for (const [x, y, r] of puffs) {
        context.beginPath();
        context.arc(x, y, r + more, 0, 2 * Math.PI);
        context.fill();
      }
    }
    context.fillStyle = "#f2b632";
    context.beginPath();
    context.arc(0, 1, 2, 0, 2 * Math.PI);
    context.fill();
  };
}

function page(): Piece["draw"] {
  return (context) => {
    context.fillStyle = "#fffdf6";
    context.strokeStyle = "#8a8172";
    context.lineWidth = 1;
    context.fillRect(-7, -9, 14, 18);
    context.strokeRect(-7, -9, 14, 18);
    for (const y of [-5, -1.5, 2, 5.5]) {
      context.beginPath();
      context.moveTo(-4, y);
      context.lineTo(y > 5 ? 1 : 4, y);
      context.stroke();
    }
  };
}

/** One piece's look: mostly paper, with a third of what this is about. */
function lookOf(pieces: Pieces, golden: boolean): Piece["draw"] {
  const color = oneOf(golden ? golds : colors);
  if (golden) return Math.random() < 0.5 ? star(color, between(6, 10)) : paper(color);
  if (pieces === "paper" || Math.random() > 0.36) return paper(color);
  if (pieces === "popcorn") return popcorn();
  if (pieces === "pages") return page();
  return pieces === "stars" ? star(color, between(6, 10)) : star(color, between(7, 12), 4);
}

let inTheAir: HTMLCanvasElement | null = null;

/**
 * Throws confetti from both sides of the bottom of the screen, up over it. One at a time:
 * while some is in the air, no more is thrown.
 */
export function throwConfetti(pieces: Pieces = "paper") {
  if (reducedMotion() || document.hidden || inTheAir) return;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;
  const [width, height] = [window.innerWidth, window.innerHeight];
  // Sharp enough at twice the pixels; more only costs a phone its battery.
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.dataset.testid = "confetti";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = `position:fixed;inset:0;width:${width}px;height:${height}px;max-width:none;max-height:none;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;`;
  overEverything(canvas);
  inTheAir = canvas;

  const golden = Math.random() * goldenOneIn < 1;
  const gravity = 1150;
  // High enough to cross most of the screen: what it takes to rise that far.
  const up = Math.sqrt(2 * gravity * height * 0.95) * 1.25;
  const all = Array.from({ length: Math.round(Math.min(170, 90 + width / 12)) }, (_, i): Piece => {
    const left = i % 2 === 0;
    return {
      draw: lookOf(pieces, golden),
      x: left ? -10 : width + 10,
      y: height * 0.92,
      vx: (left ? 1 : -1) * between(0.12, 1.15) * Math.min(width, 1100) * 0.95,
      vy: -up * between(0.55, 1.05),
      turn: between(0, 2 * Math.PI),
      spin: between(-6, 6),
      flip: between(0, 2 * Math.PI),
      flips: between(5, 13),
      sway: between(10, 38),
      wait: between(0, 0.28),
    };
  });

  const over = () => {
    canvas.remove();
    if (inTheAir === canvas) inTheAir = null;
  };
  let started = 0;
  let last = 0;
  function frame(now: number) {
    started ||= now;
    // A slow frame doesn't throw them across the screen.
    const step = Math.min(0.034, last ? (now - last) / 1000 : 0.016);
    last = now;
    const gone = now - started;
    if (gone >= lastsMs || !canvas.isConnected) return over();
    context!.setTransform(scale, 0, 0, scale, 0, 0);
    context!.clearRect(0, 0, width, height);
    context!.globalAlpha = Math.min(1, (lastsMs - gone) / fadesMs);
    let falling = false;
    for (const piece of all) {
      if (gone / 1000 < piece.wait) {
        falling = true;
        continue;
      }
      // The air slows it, and it falls no faster than paper does.
      piece.vx *= 1 - 1.5 * step;
      piece.vy = Math.min(300, piece.vy * (1 - 1.15 * step) + gravity * step);
      piece.x += piece.vx * step;
      piece.y += piece.vy * step;
      piece.turn += piece.spin * step;
      piece.flip += piece.flips * step;
      if (piece.y > height + 24 && piece.vy > 0) continue;
      falling = true;
      context!.save();
      context!.translate(piece.x + Math.sin(piece.flip / 2) * piece.sway * 0.5, piece.y);
      context!.rotate(piece.turn);
      context!.scale(1, 0.25 + 0.75 * Math.abs(Math.cos(piece.flip)));
      piece.draw(context!);
      context!.restore();
    }
    if (falling) requestAnimationFrame(frame);
    else over();
  }
  requestAnimationFrame(frame);
  // A page put away draws no frames: it isn't left there for when it is back.
  setTimeout(over, lastsMs + 1000);
}

/**
 * A few sparks out of `element`, for the small things done many times a day (a task
 * ticked, a goal of the day met): over in under half a second, and nothing moves for it.
 */
export function sparkle(element: Element | null | undefined, color?: string) {
  if (!element || reducedMotion()) return;
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const place = document.createElement("div");
  place.setAttribute("aria-hidden", "true");
  place.dataset.testid = "sparkle";
  place.style.cssText = `position:fixed;inset:auto;left:${box.left + box.width / 2}px;top:${box.top + box.height / 2}px;width:0;height:0;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;`;
  overEverything(place);
  const count = 9;
  const far = Math.max(box.width, box.height) / 2;
  const from = Math.random() * 360;
  const thrown = Array.from({ length: count }, (_, i) => {
    const dot = document.createElement("span");
    const size = i % 2 ? 5 : 7;
    dot.style.cssText = `position:absolute;left:${-size / 2}px;top:${-size / 2}px;width:${size}px;height:${size}px;border-radius:50%;background:${i % 3 === 0 && color ? color : colors[i % colors.length]};`;
    place.append(dot);
    const turn = `rotate(${from + (i * 360) / count}deg)`;
    return dot.animate(
      [
        { transform: `${turn} translateX(${far * 0.7}px) scale(0.4)`, opacity: 1 },
        { transform: `${turn} translateX(${far + 11}px) scale(1)`, opacity: 1, offset: 0.45 },
        { transform: `${turn} translateX(${far + 18}px) scale(0)`, opacity: 0.6 },
      ],
      { duration: 440, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" },
    ).finished;
  });
  void Promise.allSettled(thrown).then(() => place.remove());
}
