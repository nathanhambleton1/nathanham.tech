// The floor, drawn in terminal characters. Over the menu it is a solid dashed line.
// Past the ends of that it only exists while something is near it: it glitches into place underfoot and crumbles away again. It also behaves
// like the surface of water when the toy breaks through from below.

const CELL = 9.6;
const STATIC = "#%@*+=:/\\|<>";
const DROPS = [":", ".", "*", "'", "o", "|", "/", "\\", "+"];

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  glyph: string;
  bright: boolean;
  /** Bubbles rise and pop at the surface; droplets fall back to it. */
  bubble: boolean;
}

const hash = (a: number, b = 0, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

export class Floor {
  private time = 0;
  /** How solid each cell is, 0 to 1. Only for cells past the ends of the line. */
  private heat = new Map<number, number>();
  private waves: { x: number; age: number; power: number }[] = [];
  private rings: { x: number; age: number; power: number }[] = [];
  private drops: Drop[] = [];

  constructor(
    /** The ends of the solid line. */
    public left: number,
    public right: number,
    public width: number,
    public ground: number,
  ) {}

  /** Cells are counted from the start of the line. */
  private get cells() {
    return Math.floor((this.right - this.left) / CELL);
  }

  /** Something is standing at `x`: bring the floor up within `reach` of it. */
  warm(x: number, reach: number, dt: number) {
    for (let at = x - reach; at <= x + reach; at += CELL) {
      const i = Math.floor((at - this.left) / CELL);
      if ((i >= 0 && i < this.cells) || at < -CELL || at > this.width + CELL) continue;
      const close = 1 - Math.abs(at - x) / (reach + CELL);
      const now = this.heat.get(i) ?? 0;
      this.heat.set(i, Math.min(1, Math.max(now, now + dt * 9 * (0.25 + close))));
    }
  }

  /** The toy went through the surface at `x`. `power` is roughly 0 to 1. */
  splash(x: number, power: number) {
    this.waves.push({ x, age: 0, power: 4 + power * 12 });
    if (power < 0.12) return;
    this.rings.push({ x, age: 0, power });
    const n = Math.round(8 + power * 34);
    for (let k = 0; k < n; k++) {
      const spread = (k / (n - 1)) * 2 - 1;
      // A crown: tallest at the rim, with a jet up the middle.
      const jet = Math.abs(spread) < 0.18 ? 1.45 : 1;
      this.drops.push({
        x: x + spread * 9,
        y: this.ground - 2,
        vx: spread * (70 + power * 150) * (0.7 + Math.random() * 0.6),
        vy: -(90 + power * 330) * jet * (0.55 + Math.random() * 0.5),
        age: 0,
        life: 1.8,
        glyph: DROPS[Math.floor(Math.random() * DROPS.length)],
        bright: Math.random() < 0.4,
        bubble: false,
      });
    }
  }

  ripple(x: number, power: number) {
    this.waves.push({ x, age: 0, power });
  }

  bubble(x: number, y: number) {
    this.drops.push({
      x: x + (Math.random() - 0.5) * 12,
      y,
      vx: (Math.random() - 0.5) * 22,
      vy: -40 - Math.random() * 60,
      age: 0,
      life: 2.6,
      glyph: Math.random() < 0.4 ? "o" : Math.random() < 0.5 ? "°" : ".",
      bright: Math.random() < 0.5,
      bubble: true,
    });
  }

  /** How far the surface is pushed up (positive) or down at `x`. */
  private height(x: number) {
    let h = 0;
    for (const w of this.waves) {
      const d = Math.abs(x - w.x);
      const front = w.age * 260;
      if (d > front) continue;
      h += w.power * Math.exp(-w.age * 2) * Math.exp(-d / 170) * Math.cos((w.age - d / 260) * 15);
    }
    return h;
  }

  update(dt: number) {
    this.time += dt;
    for (const [i, h] of this.heat) {
      const next = h - dt * 0.85;
      if (next <= 0) this.heat.delete(i);
      else this.heat.set(i, next);
    }
    for (const w of this.waves) w.age += dt;
    // A wave lights up the floor as it passes.
    if (this.waves.length) {
      for (let i = -Math.ceil(this.left / CELL); this.left + i * CELL < this.width; i++) {
        if (i >= 0 && i < this.cells) continue;
        const h = Math.abs(this.height(this.left + (i + 0.5) * CELL));
        if (h > 0.8) this.heat.set(i, Math.max(this.heat.get(i) ?? 0, Math.min(1, h / 4)));
      }
    }
    for (const r of this.rings) r.age += dt;
    this.waves = this.waves.filter((w) => w.age < 2.6).slice(-10);
    this.rings = this.rings.filter((r) => r.age < 0.8);

    const small: number[] = [];
    this.drops = this.drops.filter((d) => {
      d.age += dt;
      if (d.bubble) d.vx += (Math.random() - 0.5) * 160 * dt;
      else d.vy += 760 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const landed = d.bubble ? d.y < this.ground + 6 : d.vy > 0 && d.y > this.ground;
      if (landed && !d.bubble && Math.random() < 0.25) small.push(d.x);
      return !landed && d.age < d.life;
    });
    small.forEach((x) => this.ripple(x, 1.6));
  }

  /** `line` is the text baseline of the floor. */
  draw(ctx: CanvasRenderingContext2D, line: number, accent: string) {
    const beat = Math.floor(this.time * 14);
    const slow = Math.floor(this.time * 7);
    ctx.font = '16px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    for (let i = 0; i < this.cells; i++) {
      const x = this.left + i * CELL;
      const h = this.waves.length ? this.height(x + CELL / 2) : 0;
      if (Math.abs(h) > 0.7) {
        this.crest(ctx, x, line, h, accent);
      } else {
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = "#ffffff";
        ctx.fillText("-", x, line);
      }
    }

    for (const [i, heat] of this.heat) {
      const x = this.left + i * CELL;
      const h = this.height(x + CELL / 2);
      const fall = (1 - heat) * (1 - heat) * 20 * hash(i, 5);
      const settled = heat > 0.72 && hash(i, beat) > 0.1;
      // Now and then a whole slice of it jumps sideways.
      const tear = hash(slow, 3) > 0.72 && hash(Math.floor(i / 4), slow) > 0.6 ? (hash(slow, i) - 0.5) * 9 : 0;

      if (Math.abs(h) > 1.2) {
        this.crest(ctx, x, line, h, accent, heat);
      } else if (settled) {
        ctx.globalAlpha = 0.35 + (1 - heat) * 0.6;
        ctx.fillStyle = "#ffffff";
        ctx.fillText("-", x + tear, line);
      } else {
        const glyph = STATIC[Math.floor(hash(i, beat, 1) * STATIC.length)];
        ctx.globalAlpha = heat * 0.45;
        ctx.fillStyle = "#38e8ff";
        ctx.fillText(glyph, x + tear - 1.5, line + fall);
        ctx.fillStyle = "#ff3d81";
        ctx.fillText(glyph, x + tear + 1.5, line + fall);
        ctx.globalAlpha = heat;
        ctx.fillStyle = hash(i, beat, 2) > 0.7 ? "#ffffff" : accent;
        ctx.fillText(glyph, x + tear, line + fall);
      }

      // Loose code hanging off the underside.
      for (let row = 1; row <= 4; row++) {
        if (hash(i, row, slow) > heat * (0.72 - row * 0.15)) continue;
        ctx.globalAlpha = heat * (0.62 - row * 0.12);
        ctx.fillStyle = hash(i, row, 9) > 0.75 ? "#ffffff" : accent;
        const glyph = STATIC[Math.floor(hash(i, row, beat >> 1) * STATIC.length)];
        ctx.fillText(glyph, x + tear * 0.6, line + row * 13 + fall * (1 + row * 0.4));
      }
    }

    // Shock rings: brackets racing outward from the breach.
    ctx.font = 'bold 16px "JetBrains Mono", monospace';
    for (const r of this.rings) {
      const t = r.age / 0.8;
      for (let k = 0; k < 3; k++) {
        const d = (12 + t * (60 + r.power * 90)) * (1 - k * 0.24);
        ctx.globalAlpha = (1 - t) * (0.9 - k * 0.25);
        ctx.fillStyle = k ? accent : "#ffffff";
        const y = line - 4 - Math.sin(Math.min(1, t * 1.3) * Math.PI) * (14 + r.power * 26) * (1 - k * 0.3);
        ctx.fillText("(", r.x - d - CELL / 2, y);
        ctx.fillText(")", r.x + d - CELL / 2, y);
      }
    }

    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    for (const d of this.drops) {
      ctx.globalAlpha = Math.min(1, (1 - d.age / d.life) * 2) * (d.bubble ? 0.75 : 1);
      ctx.fillStyle = d.bright ? "#ffffff" : accent;
      // Snapped to a grid, like everything else in a terminal.
      ctx.fillText(d.glyph, Math.round(d.x / 4) * 4, Math.round(d.y / 6) * 6);
    }
    ctx.globalAlpha = 1;
  }

  private crest(ctx: CanvasRenderingContext2D, x: number, line: number, h: number, accent: string, alpha = 1) {
    const glyph = h > 7 ? "^" : h > 2.5 ? "~" : h > -2.5 ? "-" : h > -7 ? "~" : "_";
    ctx.globalAlpha = Math.min(1, 0.45 + Math.abs(h) / 9) * alpha;
    ctx.fillStyle = h > 5 ? "#ffffff" : accent;
    ctx.fillText(glyph, x, line - Math.max(-11, h));
  }

  /** The water around a sunken toy. */
  murk(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, accent: string) {
    const slow = Math.floor(this.time * 6);
    ctx.font = '13px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    for (let row = -2; row <= 2; row++) {
      for (let k = -4; k <= 4; k++) {
        const px = x + k * 8 + Math.sin(this.time * 4 + row) * 4;
        const py = y + row * 11 + 4;
        const d = Math.hypot(px - x, py - y);
        if (py < this.ground + 12 || d < r + 4 || d > 40 || hash(k + slow, row, Math.round(x / 24)) > 0.5) continue;
        ctx.globalAlpha = 0.6 * (1 - d / 44);
        ctx.fillText(hash(k, row, slow) > 0.4 ? "~" : "-", px, py);
      }
    }
    ctx.globalAlpha = 1;
  }
}
