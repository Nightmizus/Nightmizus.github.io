import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import Game from "./game";

export const metadata: Metadata = {
  title: "Complexweeper",
  description:
    "A minesweeper game with four complex-valued mines. Clues show the magnitude of their sum: k√n.",
};

const rules: ReactNode[] = [
  <>
    Mines have four complex values: <span>+1</span>, <span>−1</span>, <span>+i</span>, and <span>−i</span>.
    The four counters show remaining mines of each type (mines minus flags).
  </>,
  <>
    Each clue shows the <strong>magnitude of the sum</strong> of adjacent mines, |z|, simplified to k√n.
    For example: 1+i → √2, 2+2i → 2√2, and 3+0i → 3.
  </>,
  <>Cells with no adjacent mines are blank and automatically reveal nearby empty cells.</>,
  <>
    A clue can show 0 when adjacent mines cancel out, such as +1 and −1. A zero does not expand,
    so it is not a safe cell.
  </>,
  <>Right-click to cycle flags (+1 → −1 → +i → −i → clear). Any flag prevents a cell from opening.</>,
  <>
    Click an open clue to reveal its unflagged neighbors when the squared magnitude of adjacent flags
    matches N = k²·n. Flags do not have to match the actual mine types.
  </>,
  <>Reveal every safe cell to win. Your first click is safe; a 3×3 area is protected.</>,
];

const diagram: { text: string; center?: boolean }[] = [
  { text: "" },
  { text: "+1" },
  { text: "" },
  { text: "" },
  { text: "√2", center: true },
  { text: "+i" },
  { text: "" },
  { text: "" },
  { text: "" },
];

const controls: [string, string][] = [
  ["Left-click", "Reveal a cell, or click an open clue to check its neighbors."],
  ["Right-click", "Cycle through +1, −1, +i, and −i flags. Long-press on touchscreens."],
  ["Counters", "Show the remaining count for each mine type."],
  ["Timer", "Starts on your first move. Best times are saved in this browser."],
];

export default function ComplexweeperPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-8">
        <p className="font-(--mono) text-[10px] tracking-[0.35em] text-(--text-faint)">
          [ COMPLEXWEEPER ]
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Complexweeper</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-(--text-muted)">
          A minesweeper game with four kinds of mines: +1, −1, +i, and −i. Each clue shows the
          magnitude of their sum, simplified to k√n.
        </p>
      </header>

      <main>
        <Game />
      </main>

      <section className="mt-12 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-(--line) bg-(--panel) p-5">
          <h2 className="font-(--mono) text-[11px] tracking-[0.3em] text-(--green-soft)">RULES</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-(--text-muted)">
            {rules.map((rule, index) => (
              <li key={index}>{rule}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-(--line) bg-(--panel) p-5">
          <h2 className="font-(--mono) text-[11px] tracking-[0.3em] text-(--green-soft)">EXAMPLE</h2>
          <div className="mt-4 flex items-center gap-6">
            <div
              className="grid gap-px rounded-md border border-(--line-strong) bg-(--line-strong) p-px"
              style={{ gridTemplateColumns: "repeat(3, 44px)" }}
              aria-hidden
            >
              {diagram.map((cell, index) => (
                <div
                  key={index}
                  className={`flex items-center justify-center font-(--mono) text-sm font-bold ${
                    cell.center ? "border border-(--green)" : ""
                  } ${cell.center ? "bg-(--panel2)" : "bg-(--panel)"}`}
                  style={{ width: 44, height: 44 }}
                >
                  {cell.text}
                </div>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-(--text-muted)">
              Above: +1. Right: +i.
              <br />→ Sum: 1+i
              <br />→ Magnitude: √2
              <br />
              <br />
              Above: +1. Below: −1.
              <br />→ Sum: 0
            </p>
          </div>
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-(--line) bg-(--panel) p-5">
        <h2 className="font-(--mono) text-[11px] tracking-[0.3em] text-(--green-soft)">CONTROLS</h2>
        <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm text-(--text-muted) sm:grid-cols-2">
          {controls.map(([key, desc]) => (
            <div key={key} className="flex gap-3">
              <dt className="shrink-0 font-(--mono) text-(--text)">{key}</dt>
              <dd>{desc}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="mt-10 text-center">
        <Link
          href="/"
          className="font-(--mono) text-xs tracking-widest text-(--text-faint) transition-colors hover:text-(--green-soft)"
        >
          &lt;- Home
        </Link>
      </footer>
    </div>
  );
}
