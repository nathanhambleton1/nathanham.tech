import { useEffect, useRef } from "react";
import type { MonthTheme } from "@/lib/months";

// Weather for the month, drawn in characters that snap to a terminal-like grid.

const CELL_W = 9;
const CELL_H = 18;
const FRAME_MS = 70;

interface Particle {
  x: number;
  y: number;
  speed: number;
  phase: number;
  glyph: number;
  color: string;
}

const MonthBackdrop = ({ theme }: { theme: MonthTheme }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const { motion, glyphs, colors } = theme.backdrop;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
    let cols = 0;
    let rows = 0;
    let particles: Particle[] = [];
    let frame = 0;
    let last = 0;
    let t = 0;

    const spawn = (): Particle => ({
      x: Math.random() * cols,
      y: Math.random() * rows,
      speed: 0.5 + Math.random(),
      phase: Math.random() * 100,
      glyph: Math.floor(Math.random() * glyphs.length),
      color: pick(colors),
    });

    const put = (text: string, x: number, y: number, color: string, alpha: number) => {
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = color;
      ctx.fillText(text, Math.round(x) * CELL_W, Math.round(y) * CELL_H);
    };

    const drawParticle = (p: Particle) => {
      const sway = Math.sin(t / 14 + p.phase) * 1.5;
      const glyph = glyphs[p.glyph];
      switch (motion) {
        case "fall":
          p.y = (p.y + p.speed * 0.13) % (rows + 1);
          return put(glyph, p.x + sway, p.y, p.color, 0.25 + p.speed * 0.3);
        case "rain":
          p.y = (p.y + 0.6 + p.speed * 0.5) % (rows + 1);
          return put(glyph, p.x, p.y, p.color, 0.2 + p.speed * 0.25);
        case "rise":
          p.y = p.y < -1 ? rows + 1 : p.y - p.speed * 0.1;
          return put(glyph, p.x + sway, p.y, p.color, 0.2 + p.speed * 0.3);
        case "twinkle":
        case "meteors":
          return put(glyph, p.x, p.y, p.color, 0.3 + 0.35 * Math.sin((t * p.speed) / 12 + p.phase));
        case "fly":
          p.x = p.x > cols + 3 ? -4 : p.x + p.speed * 0.25;
          return put(glyphs[Math.floor(t / 4 + p.phase) % glyphs.length], p.x, p.y + sway, p.color, 0.35 + p.speed * 0.3);
        case "fireworks": {
          // phase counts one burst from launch to fade, then it moves somewhere new.
          p.phase += 0.35;
          if (p.phase > 100) Object.assign(p, spawn(), { phase: 60 + Math.random() * 25 });
          const age = p.phase - 85;
          if (age < 0) return;
          for (let i = 0; i < 12; i++) {
            const angle = (i / 12) * Math.PI * 2;
            for (const reach of [1, 0.6]) {
              const r = Math.sqrt(age) * 2 * p.speed * reach;
              put(glyphs[age < 5 ? 0 : age < 10 ? 1 : 2], p.x + Math.cos(angle) * r * 2, p.y + Math.sin(angle) * r + age * 0.05, p.color, 0.8 - age / 18);
            }
          }
        }
      }
    };

    const drawMeteor = () => {
      const age = t % 70;
      if (age > 22) return;
      const run = Math.floor(t / 70);
      const startX = cols * (0.35 + ((run * 0.37) % 0.6));
      const startY = rows * ((run * 0.23) % 0.3);
      for (let i = 0; i < 7; i++) put(i ? "/" : "*", startX - (age - i) * 1.4, startY + (age - i) * 0.7, colors[1], 0.9 - i * 0.13);
    };

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach(drawParticle);
      if (motion === "meteors" && !still) drawMeteor();
    };

    const resize = () => {
      const scale = window.devicePixelRatio || 1;
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = width * scale;
      canvas.height = height * scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.font = '14px "JetBrains Mono", monospace';
      ctx.textBaseline = "top";
      cols = width / CELL_W;
      rows = height / CELL_H;
      const density = { fall: 45, rain: 22, rise: 70, twinkle: 60, meteors: 40, fly: 300, fireworks: 900 }[motion];
      particles = Array.from({ length: Math.max(4, Math.round((cols * rows) / density)) }, spawn);
      render();
    };

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (now - last < FRAME_MS) return;
      last = now;
      t += 1;
      render();
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    if (!still) frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [theme]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
};

export default MonthBackdrop;
