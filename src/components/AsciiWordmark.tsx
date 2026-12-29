import { useEffect, useMemo, useRef } from "react";
import { drawGrid, fitColumns } from "@/lib/asciiFont";

// A page's name drawn in terminal characters. It resolves out of static once
// on load, then sits still until the pointer passes over it.

/** Light to dense, the usual ASCII shading ramp. */
const RAMP = ".:-=+*#%@";
const SOLID = "#";
const INTRO_MS = 1100;
const POINTER_RADIUS = 9;

const randomChar = () => RAMP[Math.floor(Math.random() * RAMP.length)];

/** `lines` must keep the same identity between renders, or the intro replays. */
const AsciiWordmark = ({ lines }: { lines: string[] }) => {
  const ref = useRef<HTMLPreElement>(null);
  const grid = useMemo(() => drawGrid(lines), [lines]);
  const cols = grid[0].length;
  const art = grid.join("\n");

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let lastDraw = 0;
    let heat = 0;
    let pointer = { x: 0, y: 0 };
    const start = performance.now();

    const draw = (now: number) => {
      const intro = (now - start) / INTRO_MS;
      if (intro >= 1 && heat < 0.05) {
        el.textContent = art;
        frame = 0;
        return;
      }
      frame = requestAnimationFrame(draw);
      if (now - lastDraw < 40) return;
      lastDraw = now;

      el.textContent = grid.map((line, y) =>
        [...line]
          .map((ch, x) => {
            const lit = ch !== " ";
            // Intro: static clears from left to right with a ragged edge.
            if (intro < 1 && x / cols > intro * 1.4 - Math.random() * 0.4) {
              return lit || Math.random() < 0.12 ? randomChar() : " ";
            }
            const near = 1 - Math.hypot((x - pointer.x) / 2, y - pointer.y) / POINTER_RADIUS;
            if (heat > 0 && near > 0 && Math.random() < near * heat) {
              return lit ? randomChar() : Math.random() < 0.35 ? RAMP[Math.floor(near * 4)] : " ";
            }
            return lit ? SOLID : " ";
          })
          .join(""),
      ).join("\n");
      heat *= 0.93;
    };

    const onMove = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      pointer = {
        x: ((event.clientX - box.left) / box.width) * cols,
        y: ((event.clientY - box.top) / box.height) * grid.length,
      };
      heat = 1;
      if (!frame) frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    el.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
    };
  }, [grid, cols, art]);

  return (
    <h1 aria-label={lines.join("")} className="[container-type:inline-size]">
      {/* Sized so the full width of the art always fits its column. */}
      <pre
        ref={ref}
        aria-hidden
        className="w-max select-none font-mono font-bold leading-[1.08] text-[#f5f5f7]"
        style={{ fontSize: fitColumns(cols) }}
      >
        {art}
      </pre>
    </h1>
  );
};

export default AsciiWordmark;
