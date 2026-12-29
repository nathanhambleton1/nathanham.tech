// The dog's skeleton. Units are roughly one screen pixel, y points down, the
// ground is y = 0 and the dog faces right. The renderer mirrors it to face left.

export interface V {
  x: number;
  y: number;
}

export interface Body {
  hip: V;
  shoulder: V;
  /** Near front, far front, near hind, far hind. */
  feet: [V, V, V, V];
  /** 0: standing on the toes. 1: the whole hind foot rests on the ground. */
  flat: number;
  /** Neck direction in radians: 0 is straight ahead, negative is up. */
  neck: number;
}

const v = (x: number, y: number): V => ({ x, y });

export const BODIES = {
  stand: { hip: v(-12, -26), shoulder: v(11, -26.5), feet: [v(12, 0), v(15, 0), v(-16, 0), v(-12, 0)], flat: 0, neck: -0.95 },
  sit: { hip: v(-9, -10), shoulder: v(5, -26), feet: [v(9, 0), v(12, 0), v(0, 0), v(3, 0)], flat: 1, neck: -1.1 },
  lie: { hip: v(-13, -8.5), shoulder: v(10, -10), feet: [v(23, 0), v(26, 0), v(-3, 0), v(0, 0)], flat: 1, neck: -0.9 },
  sleep: { hip: v(-13, -8.5), shoulder: v(10, -8.5), feet: [v(23, 0), v(26, 0), v(-3, 0), v(0, 0)], flat: 1, neck: 0.12 },
  bow: { hip: v(-12, -26), shoulder: v(8, -12), feet: [v(21, 0), v(24, 0), v(-15, 0), v(-11, 0)], flat: 0, neck: -0.6 },
  rear: { hip: v(-7, -21), shoulder: v(3, -41), feet: [v(14, -34), v(15, -30), v(-9, 0), v(-4, 0)], flat: 0.4, neck: -1.1 },
  sniff: { hip: v(-12, -26), shoulder: v(11, -23.5), feet: [v(10, 0), v(15, 0), v(-16, 0), v(-12, 0)], flat: 0, neck: 0.75 },
  leap: { hip: v(-12, -25), shoulder: v(11, -28), feet: [v(23, -12), v(26, -15), v(-22, -6), v(-19, -4)], flat: 0, neck: -0.8 },
  /** Drawn upside down, so these are the legs folded in the air. */
  back: { hip: v(-12, -9), shoulder: v(10, -9), feet: [v(14, 7), v(17, 5), v(-10, 10), v(-6, 8)], flat: 0, neck: -0.25 },
} satisfies Record<string, Body>;

export type Posture = keyof typeof BODIES;

export const cloneBody = (b: Body): Body => ({
  hip: { ...b.hip },
  shoulder: { ...b.shoulder },
  feet: b.feet.map((f) => ({ ...f })) as Body["feet"],
  flat: b.flat,
  neck: b.neck,
});

const ease = (from: number, to: number, k: number) => from + (to - from) * k;
const easeV = (from: V, to: V, k: number) => {
  from.x = ease(from.x, to.x, k);
  from.y = ease(from.y, to.y, k);
};

/** Moves `body` part of the way to `target`. */
export const easeBody = (body: Body, target: Body, k: number, feetK = k) => {
  easeV(body.hip, target.hip, k);
  easeV(body.shoulder, target.shoulder, k);
  body.feet.forEach((f, i) => easeV(f, target.feet[i], feetK));
  body.flat = ease(body.flat, target.flat, k);
  body.neck = ease(body.neck, target.neck, k);
};

/** Two-bone joint position between `a` and `b`. `bend` picks which side it folds to. */
export const joint = (a: V, b: V, l1: number, l2: number, bend: 1 | -1): V => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.min(Math.max(Math.hypot(dx, dy), 0.01), l1 + l2 - 0.05);
  const angle = Math.atan2(dy, dx);
  const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const off = Math.acos(Math.min(1, Math.max(-1, cos)));
  return { x: a.x + Math.cos(angle + bend * off) * l1, y: a.y + Math.sin(angle + bend * off) * l1 };
};

export interface Gait {
  /** Where each foot is in the cycle: near front, far front, near hind, far hind. */
  offsets: [number, number, number, number];
  /** Fraction of the cycle a foot stays planted. */
  duty: number;
  stride: number;
  lift: number;
  bounce: number;
  pitch: number;
}

export const GAITS = {
  walk: { offsets: [0.25, 0.75, 0, 0.5], duty: 0.62, stride: 13, lift: 3.2, bounce: 0.5, pitch: 0 },
  trot: { offsets: [0, 0.5, 0.5, 0], duty: 0.5, stride: 18, lift: 5, bounce: 1.4, pitch: 0 },
  run: { offsets: [0.5, 0.6, 0, 0.1], duty: 0.34, stride: 28, lift: 7, bounce: 2.6, pitch: 3 },
} satisfies Record<string, Gait>;

/** Ground covered in one cycle, so planted feet don't slide. */
export const cycleLength = (g: Gait) => g.stride / g.duty;

/** The body part-way through a stride. */
export const gaitBody = (g: Gait, phase: number, lift = 1): Body => {
  const b = cloneBody(BODIES.stand);
  const beat = Math.PI * 2 * phase;
  const bounce = Math.sin(beat * (g === GAITS.run ? 1 : 2)) * g.bounce;
  b.hip.y += bounce + Math.sin(beat + 0.6) * g.pitch * 0.5;
  b.shoulder.y += bounce - Math.sin(beat + 0.6) * g.pitch * 0.5;
  b.feet.forEach((foot, i) => {
    const p = (((phase + g.offsets[i]) % 1) + 1) % 1;
    if (p < g.duty) {
      foot.x += g.stride * (0.5 - p / g.duty);
    } else {
      const s = (p - g.duty) / (1 - g.duty);
      const smooth = s * s * (3 - 2 * s);
      foot.x += g.stride * (smooth - 0.5);
      foot.y -= Math.sin(Math.PI * s) * g.lift * lift;
    }
  });
  if (g === GAITS.run) b.neck = -0.6;
  return b;
};
