import { joint, type Body, type V } from "./rig";
import type { DogLook } from "@/lib/months";

// Paints the dog from its skeleton: layered fur, feathering and shading, the
// month's coat and clothes, and the toy.

export interface Expression {
  body: Body;
  /** Head tilt in radians: 0 is level, negative looks up. */
  head: number;
  jaw: number;
  tongue: number;
  eye: "open" | "closed" | "happy" | "heart";
  /** Pupil highlight offset, -1 to 1. */
  gaze: V;
  /** Ear swing in radians, plus how far they are pricked up (0 to 1). */
  ear: number;
  earUp: number;
  tail: { angle: number; wag: number; curl: number };
  breath: number;
}

export interface Coat {
  base: string;
  light: string;
  cream: string;
  dark: string;
  far: string;
  ear: string;
}

export const GOLDEN: Coat = {
  base: "#d3913f",
  light: "#ecb566",
  cream: "#f8dfb2",
  dark: "#9c6226",
  far: "#8a5521",
  ear: "#b06c2a",
};

/** November's sweater. */
export const KNIT = { main: "#b5432a", light: "#d2603f", shade: "#7e2b1b", trim: "#f3dfb8", accent: "#e39a32" };

export type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
export const HEAD = 1.14;
export const lerp = (a: V, b: V, t: number): V => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// Same "random" fur every frame, so it doesn't crawl.
export const noise = (i: number) => {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

export const dot = (c: Ctx, x: number, y: number, rx: number, ry = rx, color?: string, rot = 0) => {
  if (color) c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.fill();
};

/** A limb: two circles and the skin between them. */
export const limb = (c: Ctx, a: V, b: V, ra: number, rb: number, color: string) => {
  const n = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
  const cos = Math.cos(n);
  const sin = Math.sin(n);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(a.x + cos * ra, a.y + sin * ra);
  c.lineTo(b.x + cos * rb, b.y + sin * rb);
  c.lineTo(b.x - cos * rb, b.y - sin * rb);
  c.lineTo(a.x - cos * ra, a.y - sin * ra);
  c.fill();
  dot(c, a.x, a.y, ra);
  dot(c, b.x, b.y, rb);
};

export const hair = (c: Ctx, x: number, y: number, dx: number, dy: number, color: string, width = 1) => {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + dx * 0.6, y + dy * 0.3, x + dx, y + dy);
  c.stroke();
};

const paw = (c: Ctx, foot: V, color: string, toe: string) => {
  dot(c, foot.x + 1.1, foot.y - 1.6, 3, 1.75, color);
  c.fillStyle = toe;
  c.fillRect(foot.x + 1.4, foot.y - 1.3, 0.6, 1.1);
  c.fillRect(foot.x + 2.8, foot.y - 1.4, 0.6, 1.1);
};

/** The cream cuff across the end of a sleeve. */
export const ribbing = (c: Ctx, from: V, end: V, reach: number) => {
  const across = Math.atan2(end.y - from.y, end.x - from.x) + Math.PI / 2;
  c.strokeStyle = KNIT.trim;
  c.lineWidth = 2;
  c.lineCap = "butt";
  c.beginPath();
  c.moveTo(end.x - Math.cos(across) * reach, end.y + 1.4 - Math.sin(across) * reach);
  c.lineTo(end.x + Math.cos(across) * reach, end.y + 1.4 + Math.sin(across) * reach);
  c.stroke();
  c.lineCap = "round";
};

const frontLeg = (c: Ctx, body: Body, i: 0 | 1, coat: Coat, look: DogLook) => {
  const near = i === 0;
  const top = { x: body.shoulder.x + (near ? -0.5 : 1.5), y: body.shoulder.y + 4 };
  const foot = body.feet[i];
  const wrist = { x: foot.x - 0.3, y: foot.y - 2.4 };
  const elbow = joint(top, wrist, 10.5, 11.5, 1);
  elbow.y = Math.min(elbow.y, -2.4);
  const color = near ? coat.base : coat.far;
  limb(c, top, elbow, near ? 4.4 : 3.6, 2.9, color);
  limb(c, elbow, wrist, 2.7, 1.9, color);
  // Feathering down the back of the leg.
  for (let k = 0; k < 6; k++) {
    const p = lerp(elbow, wrist, k / 7);
    hair(c, p.x - 1.4, p.y, -2.6 + k * 0.25, 2.6, near ? (k % 2 ? coat.cream : coat.light) : coat.dark);
  }
  if (near) {
    limb(c, lerp(elbow, wrist, 0.1), wrist, 1, 0.8, coat.light);
    dot(c, top.x + 0.8, top.y + 0.4, 2.6, 4, coat.light, 0.35);
    for (let k = 0; k < 6; k++) hair(c, top.x - 2.5 + noise(k + 3) * 5, top.y - 3 + noise(k + 13) * 7, -1.4, 2, k % 2 ? coat.dark : coat.base, 0.7);
  }
  if (look.sweater) {
    const cuff = lerp(top, elbow, 0.8);
    limb(c, top, cuff, near ? 5 : 4.1, 3.7, near ? KNIT.main : KNIT.shade);
    if (near) ribbing(c, top, cuff, 3.9);
    if (near) dot(c, top.x + 0.6, top.y - 0.6, 2.4, 3, KNIT.light, 0.3);
  }
  paw(c, foot, near ? coat.light : coat.base, coat.dark);
};

const hindLeg = (c: Ctx, body: Body, i: 2 | 3, coat: Coat) => {
  const near = i === 2;
  const top = { x: body.hip.x + (near ? -1 : 1.5), y: body.hip.y + 2.5 };
  const foot = body.feet[i];
  const toe = { x: foot.x - 0.5, y: foot.y - 1.8 };
  const hock = { x: toe.x - 2.6 - body.flat * 4.6, y: toe.y - 6.2 + body.flat * 5.8 };
  const knee = joint(top, hock, 10.5, 10.5, -1);
  knee.y = Math.min(knee.y, -3.5);
  const color = near ? coat.base : coat.far;
  limb(c, top, knee, near ? 6.6 : 5, 3.6, color);
  limb(c, knee, hock, 3.5, 2, color);
  limb(c, hock, toe, 1.9, 1.8, near ? coat.light : color);
  // The "trousers": long pale fur rooted along the back edge of the bent leg.
  for (let k = 0; k < 10; k++) {
    const thigh = k < 6;
    const from = thigh ? top : knee;
    const to = thigh ? knee : hock;
    const t = thigh ? 0.1 + k * 0.13 : 0.2 + (k - 6) * 0.2;
    const p = lerp(from, to, t);
    const run = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2;
    const r = (thigh ? lerp({ x: near ? 6.6 : 5, y: 0 }, { x: 3.6, y: 0 }, t) : lerp({ x: 3.5, y: 0 }, { x: 2, y: 0 }, t)).x - 1;
    hair(c, p.x + Math.cos(run) * r, p.y + Math.sin(run) * r, -1.8, 2.4, near ? (k % 2 ? coat.cream : coat.light) : coat.dark);
  }
  if (near) {
    const mid = lerp(top, knee, 0.35);
    dot(c, mid.x + 0.6, mid.y - 1.2, 3.6, 2.6, coat.light, Math.atan2(knee.y - top.y, knee.x - top.x));
    for (let k = 0; k < 7; k++) {
      hair(c, mid.x - 2.5 + noise(k) * 6, mid.y - 3 + noise(k + 9) * 6, -1.6, 1.8, k % 2 ? coat.dark : coat.base, 0.7);
    }
  }
  paw(c, foot, near ? coat.light : coat.base, coat.dark);
};

const drawTail = (c: Ctx, e: Expression, axis: number, coat: Coat) => {
  const { hip } = e.body;
  let p = {
    x: hip.x + Math.cos(axis) * -6 + Math.sin(axis) * 4,
    y: hip.y + Math.sin(axis) * -6 - Math.cos(axis) * 4,
  };

  let angle = Math.PI + e.tail.angle + e.tail.wag * 0.4;
  const points: V[] = [p];
  for (let k = 0; k < 7; k++) {
    p = { x: p.x + Math.cos(angle) * 3.1, y: p.y + Math.sin(angle) * 3.1 };
    points.push(p);
    angle += e.tail.curl + e.tail.wag * 0.09;
  }
  points.slice(1).forEach((q, k) => limb(c, points[k], q, 2.3 - k * 0.1, 2.2 - k * 0.12, coat.base));
  // The plume hangs from the underside.
  points.slice(1).forEach((q, k) => {
    const length = 3 + Math.sin(((k + 1) / 8) * Math.PI) * 4.5;
    for (let j = 0; j < 4; j++) {
      const from = lerp(points[k], q, j / 4);
      const color = [coat.light, coat.base, coat.cream, coat.light][j];
      hair(c, from.x, from.y + 0.6, -1.8 + noise(k * 4 + j) * 1.6, length * (0.75 + noise(k * 4 + j + 50) * 0.35), color, 1.5);
    }
  });
  points.slice(1).forEach((q, k) => limb(c, points[k], q, 0.9, 0.8, coat.light));
};

const torsoPath = (c: Ctx, half: number, belly: number) => {
  const a = -half;
  const b = half;
  c.beginPath();
  c.moveTo(a - 7, 1);
  c.bezierCurveTo(a - 7, -7, a - 2, -8.2, a + 3, -7.6);
  c.bezierCurveTo(-2, -6.4, 3, -6.6, b - 2, -8);
  c.bezierCurveTo(b + 5, -9, b + 9, -4, b + 8, 2);
  c.bezierCurveTo(b + 7.5, 8, b + 2, 10, b - 4, 9.4 + belly * 0.5);
  c.bezierCurveTo(0, 8.6 + belly, a + 8, 6.6 + belly, a + 2, 7);
  c.bezierCurveTo(a - 4, 8, a - 7, 6, a - 7, 1);
  c.closePath();
};

/** September's school bag. */
export const PACK = { main: "#2f66c9", light: "#5b8fec", dark: "#1d3f85", pocket: "#f2b134" };

export const drawPack = (c: Ctx, x: number, y: number, w: number, h: number) => {
  const box = (bx: number, by: number, bw: number, bh: number, radius: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(bx, by, bw, bh, radius);
    c.fill();
  };
  c.strokeStyle = PACK.dark;
  c.lineWidth = 1.1;
  c.beginPath();
  c.arc(x + w / 2, y + 0.4, 1.9, Math.PI, 0);
  c.stroke();
  box(x, y, w, h, 3, PACK.main);
  box(x + 1, y + 0.8, w - 2, 2, 1, PACK.light);
  c.fillStyle = PACK.dark;
  c.fillRect(x + 0.6, y + 4, w - 1.2, 0.9);
  box(x + 1.8, y + 5.6, w - 3.6, h - 6.6, 1.2, PACK.pocket);
  c.fillStyle = "#b87a12";
  c.fillRect(x + 1.8, y + 7, w - 3.6, 0.7);
};

const drawTorso = (c: Ctx, e: Expression, axis: number, coat: Coat, look: DogLook) => {
  const { hip, shoulder } = e.body;
  const half = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y) / 2;
  const belly = (look.round ?? 0) + e.breath * 0.7;

  const room = Math.max(0, -Math.max(hip.y, shoulder.y) - 8.5);

  c.save();
  c.translate((hip.x + shoulder.x) / 2, (hip.y + shoulder.y) / 2);
  c.rotate(axis);

  // Belly feathering sits behind the body.
  for (let k = 0; k < 13; k++) {
    const x = half - 1 - (k / 12) * (half * 2 - 3);
    hair(c, x, 7 + belly * 0.8, -1.8, Math.min(room, 3.4 + noise(k) * 1.6), k % 3 ? coat.light : coat.cream, 1.2);
  }

  const shade = c.createLinearGradient(0, -9, 0, 10);
  shade.addColorStop(0, coat.light);
  shade.addColorStop(0.35, coat.base);
  shade.addColorStop(0.8, coat.base);
  shade.addColorStop(1, coat.dark);
  torsoPath(c, half, belly);
  c.fillStyle = shade;
  c.fill();

  c.save();
  c.clip();
  for (let k = 0; k < 64; k++) {
    const x = -half - 6 + noise(k) * (half * 2 + 13);
    const y = -8 + noise(k + 70) * 16;
    const color = noise(k + 140) > 0.45 + y * 0.03 ? coat.light : coat.dark;
    c.globalAlpha = 0.55;
    hair(c, x, y, -2.8, 1.1 + noise(k + 30), color, 0.8);
  }
  c.globalAlpha = 1;
  if (look.raincoat) {
    c.fillStyle = "#f5c518";
    c.fillRect(-half - 4, -10, half * 2 + 7, 15 + belly);
    c.fillStyle = "#c99a08";
    c.fillRect(-half - 4, 3.6 + belly, half * 2 + 7, 1.2);
    c.fillStyle = "#ffe27a";
    c.fillRect(-half, -7.4, half * 2, 1.2);
  }
  if (look.sweater) {
    const from = -half + 1;
    const knit = c.createLinearGradient(0, -9, 0, 10);
    knit.addColorStop(0, KNIT.light);
    knit.addColorStop(0.4, KNIT.main);
    knit.addColorStop(1, KNIT.shade);
    c.fillStyle = knit;
    c.fillRect(from, -12, half * 2 + 12, 26 + belly);
    c.fillStyle = KNIT.trim;
    c.fillRect(from, -12, 1.8, 26 + belly);
    c.lineWidth = 1.2;
    // Two cream zigzags with a gold band between them.
    for (const [at, color] of [[5, KNIT.trim], [12, KNIT.trim]] as const) {
      c.strokeStyle = color;
      c.beginPath();
      for (let y = -11, k = 0; y < 14 + belly; y += 2.2, k++) c.lineTo(from + at + (k % 2 ? 1.6 : 0), y);
      c.stroke();
    }
    c.fillStyle = KNIT.accent;
    c.fillRect(from + 8.6, -12, 1.5, 26 + belly);
  }
  c.restore();
  if (look.backpack) drawPack(c, half - 14, -15.6, 13, 11.5);
  c.restore();
  if (look.sweater) return;

  // Pale ruff down the chest.
  for (let k = 0; k < 11; k++) {
    const t = k / 10;
    const x = shoulder.x + 7.5 - t * 4 + noise(k + 5) * 1.5;
    const y = shoulder.y - 4 + t * 12;
    hair(c, x, y, 0.8 - t * 2, 3.6, k % 3 ? coat.cream : coat.light, 1.5);
  }
};

/** `side` is 1 in profile and falls to 0 as he faces the viewer. */
export const drawHat = (c: Ctx, look: DogLook, side = 1) => {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const shape = (color: string, ...points: number[]) => {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.fill();
  };

  c.save();
  c.translate(-0.8, -4.2);
  c.rotate(-0.12);
  switch (look.hat) {
    case "beanie":
      dot(c, 0, -0.6, 5.2, 4.6, "#3d6fe0");
      dot(c, -0.8, -2.2, 3, 1.8, "#6f97f2");
      rect(-5.6, -0.6, 11.2, 2.4, "#dfeaff");
      for (let k = 0; k < 5; k++) rect(-5 + k * 2.3, -0.6, 0.8, 2.4, "#9db8ee");
      dot(c, 0, -5.8, 1.9, 1.9, "#ffffff");
      break;
    case "leprechaun":
      rect(-4, -7.6, 8, 7.4, "#1f8f43");
      rect(-4, -7.6, 2, 7.4, "#37b45f");
      rect(-4, -2, 8, 1.7, "#17351f");
      rect(-1, -2.3, 2.3, 2.2, "#ffd60a");
      rect(-6.6, -0.4, 13.2, 1.5, "#1a7a39");
      break;
    case "sou'wester":
      dot(c, 0, -0.6, 5, 4.2, "#f5c518");
      shape("#e0ae0c", -8.2, 2.6, -5, -0.6, 6.4, -0.6, 7.6, 1, 5, 1.2, -5, 1.2);
      dot(c, -1, -2.4, 2.6, 1.3, "#ffe27a");
      break;
    case "flowers": {
      const petals = ["#ff7ab8", "#ffd60a", "#ffffff", "#b48bf2", "#ff8f6b"];
      rect(-5.6, 0, 10.6, 1, "#3c9a4c");
      petals.forEach((color, k) => {
        const x = -5 + k * 2.4;
        const y = -0.4 - Math.sin((k / 4) * Math.PI) * 0.9;
        dot(c, x, y, 1.6, 1.6, color);
        dot(c, x, y, 0.6, 0.6, "#e8a317");
      });
      break;
    }
    case "uncle-sam":
      rect(-3.9, -8.6, 7.8, 8.4, "#ffffff");
      for (let k = 0; k < 3; k++) rect(-3.9 + k * 3, -8.6, 1.5, 8.4, "#e0342b");
      rect(-3.9, -2.4, 7.8, 2.2, "#2f5fd0");
      rect(-2.2, -1.8, 0.9, 0.9, "#ffffff");
      rect(1, -1.8, 0.9, 0.9, "#ffffff");
      rect(-6.2, -0.4, 12.4, 1.4, "#2f5fd0");
      break;
    case "ranger":
      shape("#8a6236", -3.8, 0, -3.2, -4.2, -0.6, -5.4, 0.6, -4.8, 2.8, -4.9, 3.8, 0);
      rect(-3.9, -1.7, 7.7, 1.4, "#4a2f17");
      dot(c, 0, 0.3, 8, 1.3, "#a5784a");
      break;
    case "cap": {
      // A ball cap, with the brim swinging out front.
      const reach = 5.4 * side;
      c.translate(0, (side - 1) * 1.6);
      shape("#a8231d", 1.5 - (1 - side) * 5, -0.8, 4.4 + reach, 0, 4.6 + reach, 1.3, 1 - (1 - side) * 5, 1.4);
      dot(c, 0, -0.4, 5.3, 4.8, "#d5342b");
      dot(c, -1, -2.4, 3, 1.9, "#ef6157");
      rect(-5.3, 0.4, 10.4, 1.2, "#a8231d");
      dot(c, 0, -5, 0.9, 0.7, "#ffffff");
      rect(2.2 * side - 1.1, -2.7, 2.4, 2.2, "#ffffff");
      break;
    }
    case "leaves": {
      // A crown of fallen leaves, each a small three-lobed maple.
      const colors = ["#c8372d", "#f0a030", "#e0701f", "#ffd05a", "#c8372d"];
      rect(-5.4, 0.2, 10.4, 1, "#6b4320");
      colors.forEach((color, k) => {
        const x = -5 + k * 2.4;
        const y = -0.8 - Math.sin((k / 4) * Math.PI) * 1.1;
        const tilt = (k - 2) * 0.28;
        dot(c, x, y - 1.3, 1, 2, color, tilt);
        dot(c, x - 1.2, y - 0.2, 1.5, 0.9, color, tilt + 0.5);
        dot(c, x + 1.2, y - 0.2, 1.5, 0.9, color, tilt - 0.5);
      });
      break;
    }
    case "witch":
      shape("#5b34a0", -4.6, 0, -1.8, -7, -4.4, -11.4, 0.6, -9, 4.4, 0);
      shape("#7c51c8", -1.8, -7, -4.4, -11.4, 0.2, -9, 0.6, -5);
      rect(-4.4, -2, 8.7, 1.7, "#ff9f0a");
      rect(-0.6, -2.3, 2.2, 2.2, "#ffd60a");
      dot(c, 0, 0.3, 8, 1.3, "#4a2885");
      break;
    case "santa":
      shape("#d42a2a", -4.8, 0, -3.4, -4.6, 0.4, -6.4, -5.4, -7, -8.4, -2.4, -7, -1.6);
      shape("#d42a2a", -4.8, 0, -3, -5, 0.6, -6.4, 4.8, 0);
      shape("#ee5148", -2.4, -4.4, 0.4, -5.8, 2.2, -2.6, 0.4, -2.4);
      rect(-5.6, -0.9, 11.2, 2.3, "#ffffff");
      dot(c, -8, -1.6, 1.8, 1.8, "#ffffff");
      break;
  }
  c.restore();
};

/** Where the head sits, given the neck. */
export const headAnchor = (body: Body): V => ({
  x: body.shoulder.x + 4 + Math.cos(body.neck) * 11,
  y: body.shoulder.y - 4 + Math.sin(body.neck) * 11,
});

const drawHead = (c: Ctx, e: Expression, coat: Coat, look: DogLook, carry?: (c: Ctx) => void) => {
  const at = headAnchor(e.body);
  c.save();
  c.translate(at.x, at.y);
  c.rotate(e.head);
  c.scale(HEAD, HEAD);

  // Far ear peeks out behind the skull.
  dot(c, 0.8, -3.6 - e.earUp * 2, 2.4, 2.8, coat.far, -0.4);

  // Lower jaw, hinged at the back of the mouth.
  c.save();
  c.translate(1.5, 2.6);
  c.rotate(e.jaw);
  c.fillStyle = "#4a1f1c";
  c.beginPath();
  c.moveTo(0, -1.6);
  c.lineTo(8.6, -1);
  c.lineTo(8.4, 0.6);
  c.lineTo(0, 1.2);
  c.fill();
  c.fillStyle = coat.light;
  c.beginPath();
  c.moveTo(-1, 0.2);
  c.quadraticCurveTo(5, 0.6, 8.6, 0);
  c.quadraticCurveTo(9.2, 1.4, 7.6, 2);
  c.quadraticCurveTo(3, 3, -2, 2.8);
  c.fill();
  if (e.tongue > 0.05) {
    c.fillStyle = "#ef7f93";
    c.beginPath();
    c.moveTo(4.4, -0.6);
    c.lineTo(8.2, -0.5);
    c.quadraticCurveTo(9.4, 0.6 + e.tongue * 2.5, 8, 0.8 + e.tongue * 4.6);
    c.quadraticCurveTo(6, 1 + e.tongue * 4, 5.4, 0.2);
    c.fill();
  }
  c.restore();

  // Skull.
  const fur = c.createLinearGradient(0, -6, 0, 6);
  fur.addColorStop(0, coat.light);
  fur.addColorStop(0.6, coat.base);
  fur.addColorStop(1, coat.light);
  c.fillStyle = fur;
  dot(c, 0, -0.2, 5.6, 5.3);
  dot(c, 1.6, 1.6, 4.4, 3.4);

  // Muzzle, with the pale mask goldens have.
  c.fillStyle = coat.light;
  c.beginPath();
  c.moveTo(3, -4.2);
  c.quadraticCurveTo(5, -2.4, 7, -2.2);
  c.lineTo(10.4, -2);
  c.quadraticCurveTo(12.4, -1.2, 12, 1.4);
  c.quadraticCurveTo(11.4, 3.7, 9, 3.7);
  c.quadraticCurveTo(5, 4.3, 1.6, 4.8);
  c.closePath();
  c.fill();
  c.fillStyle = coat.cream;
  c.beginPath();
  c.moveTo(5, 0.4);
  c.quadraticCurveTo(9, -0.4, 11.8, 0.6);
  c.quadraticCurveTo(11.6, 3.6, 9, 3.6);
  c.quadraticCurveTo(6, 4.1, 3.4, 4.1);
  c.closePath();
  c.fill();
  c.strokeStyle = coat.dark;
  c.lineWidth = 0.7;
  c.beginPath();
  c.moveTo(11, 2.8);
  c.quadraticCurveTo(7, 3.9, 3.4, 3);
  c.stroke();

  dot(c, 11.4, -1, 1.8, 1.5, look.nose ?? "#2b1b16");
  dot(c, 11.1, -1.7, 0.6, 0.4, "rgba(255,255,255,0.55)");

  if (look.fangs) {
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.moveTo(7.6, 2.8);
    c.lineTo(9, 2.8);
    c.lineTo(8.4, 5.2);
    c.fill();
  }
  if (look.blush) {
    c.globalAlpha = 0.6;
    dot(c, 4, 1.4, 1.7, 1.1, "#ff7d8f");
    c.globalAlpha = 1;
  }

  // Eye and brow.
  dot(c, 3.2, -3.9, 1.3, 0.6, coat.light, 0.3);
  if (e.eye === "heart") {
    dot(c, 3, -2, 1, 1, "#ff2d55");
    dot(c, 4.7, -2, 1, 1, "#ff2d55");
    c.fillStyle = "#ff2d55";
    c.beginPath();
    c.moveTo(2, -1.6);
    c.lineTo(5.7, -1.6);
    c.lineTo(3.85, 0.7);
    c.fill();
  } else if (e.eye === "open") {
    dot(c, 3.7, -1.5, 1.8, 1.6, coat.dark);
    dot(c, 3.8, -1.5, 1.4, 1.4, look.eyeGlow ?? "#23130a");
    dot(c, 4.1 + e.gaze.x * 0.5, -1.9 + e.gaze.y * 0.4, 0.5, 0.5, look.eyeGlow ? "#23130a" : "#ffffff");
  } else {
    c.strokeStyle = "#3a2110";
    c.lineWidth = 0.9;
    c.beginPath();
    if (e.eye === "happy") c.arc(3.8, -1, 1.5, Math.PI * 1.1, Math.PI * 1.9);
    else c.arc(3.8, -2.2, 1.5, Math.PI * 0.1, Math.PI * 0.9);
    c.stroke();
  }

  if (look.glasses) {
    c.lineWidth = 0.8;
    c.strokeStyle = "#0c0c10";
    c.beginPath();
    c.moveTo(2, -2);
    c.lineTo(-3, -2.6);
    c.stroke();
    c.fillStyle = "#15151b";
    c.fillRect(1.8, -3.5, 4.8, 3.6);
    c.fillStyle = "#6f7f9e";
    c.fillRect(2.4, -3, 1.6, 0.8);
  }

  // Near ear: a soft flap that swings from the top of the skull.
  c.save();
  c.translate(-1.8, -3);
  c.rotate(e.ear - e.earUp * 0.55);
  c.fillStyle = look.ear ?? coat.ear;
  c.beginPath();
  c.moveTo(1.8, -1.2);
  c.quadraticCurveTo(3, 3, 2, 6.6);
  c.quadraticCurveTo(0.6, 9, -1.6, 7.8);
  c.quadraticCurveTo(-4.4, 5, -2.8, 0);
  c.quadraticCurveTo(-1, -2.4, 1.8, -1.2);
  c.fill();
  c.globalAlpha = 0.7;
  for (let k = 0; k < 6; k++) hair(c, -1.8 + k * 0.7, 0.4 + noise(k) * 3, -0.6, 3.4, k % 2 ? coat.dark : coat.light, 0.7);
  c.globalAlpha = 1;
  if (look.snow) dot(c, -0.6, -0.6, 2, 0.8, "#ffffff");
  c.restore();

  drawHat(c, look);

  if (carry) {
    c.translate(9.6, 4.4);
    c.scale(1 / HEAD, 1 / HEAD);
    c.rotate(-e.head);
    carry(c);
  }
  c.restore();
};

const drawNeck = (c: Ctx, e: Expression, coat: Coat, look: DogLook) => {
  const base = { x: e.body.shoulder.x + 2, y: e.body.shoulder.y - 2 };
  const head = headAnchor(e.body);
  limb(c, base, head, 7.2, 4.8, coat.base);
  const across = Math.atan2(head.y - base.y, head.x - base.x) + Math.PI / 2;
  const front = { x: Math.cos(across), y: Math.sin(across) };
  for (let k = 0; k < 12; k++) {
    const p = lerp(base, head, 0.05 + noise(k) * 0.75);
    const side = -4 + noise(k + 20) * 9.5;
    hair(c, p.x + front.x * side, p.y + front.y * side, -1.2, 3.2, side > 1.5 ? coat.cream : k % 2 ? coat.light : coat.dark, 1);
  }

  // Collar, or whatever the month swaps in for it.
  const mid = lerp(base, head, 0.52);
  const band = (width: number, color: string, reach = 5.8) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(mid.x - front.x * reach, mid.y - front.y * reach);
    c.lineTo(mid.x + front.x * reach, mid.y + front.y * reach);
    c.stroke();
  };
  const low = { x: mid.x + front.x * 5.4, y: mid.y + front.y * 5.4 };
  if (look.neck === "scarf") {
    band(4.2, "#3d6fe0", 6.2);
    band(1.2, "#dfeaff", 6.2);
    limb(c, low, { x: low.x - 1.5, y: low.y + 8 }, 2, 2.3, "#2f58bd");
    c.fillStyle = "#dfeaff";
    c.fillRect(low.x - 3.8, low.y + 7.4, 4.6, 1.2);
  } else if (look.neck === "turtleneck") {
    const roll = lerp(base, head, 0.3);
    limb(c, base, roll, 7.8, 6.8, KNIT.main);
    band(4.4, KNIT.trim, 5.6);
    band(1, "#d3b98a", 5.6);
  } else if (look.neck === "bow") {
    band(1.6, "#a3122f");
    c.fillStyle = "#ff3b5c";
    c.beginPath();
    c.moveTo(low.x, low.y);
    c.lineTo(low.x + 3.6, low.y - 3);
    c.lineTo(low.x + 3.8, low.y + 2.4);
    c.lineTo(low.x, low.y);
    c.lineTo(low.x - 3, low.y + 3.8);
    c.lineTo(low.x + 1.6, low.y + 4.6);
    c.fill();
    dot(c, low.x, low.y, 1.1, 1.1, "#c81e3f");
  } else if (look.neck === "bandana") {
    band(2, look.neckColor ?? "#d42a2a");
    c.fillStyle = look.neckColor ?? "#d42a2a";
    c.beginPath();
    c.moveTo(mid.x + front.x * 1, mid.y + front.y * 1);
    c.lineTo(low.x + 1.6, low.y - 0.6);
    c.lineTo(low.x - 1.2, low.y + 7);
    c.fill();
  } else {
    band(1.7, look.neckColor ?? "#c8322b");
    dot(c, low.x, low.y + 1.2, 1.4, 1.4, "#ffd35a");
  }
};

export const drawDog = (c: Ctx, e: Expression, look: DogLook, carry?: (c: Ctx) => void) => {
  const coat: Coat = { ...GOLDEN, ...look.coat };
  const { hip, shoulder } = e.body;
  const axis = Math.atan2(shoulder.y - hip.y, shoulder.x - hip.x);
  c.lineCap = "round";
  c.lineJoin = "round";
  hindLeg(c, e.body, 3, coat);
  frontLeg(c, e.body, 1, coat, look);
  drawTail(c, e, axis, coat);
  drawTorso(c, e, axis, coat, look);
  hindLeg(c, e.body, 2, coat);
  frontLeg(c, e.body, 0, coat, look);
  if (look.backpack) {
    // The strap goes over his shoulder, on top of the leg.
    c.save();
    c.translate(shoulder.x, shoulder.y);
    c.rotate(axis);
    c.strokeStyle = PACK.dark;
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-3, -7);
    c.quadraticCurveTo(4.5, -2, 2.5, 4);
    c.quadraticCurveTo(0, 8, -6, 7.4);
    c.stroke();
    c.restore();
  }
  drawNeck(c, e, coat, look);
  drawHead(c, e, coat, look, carry);
  if (look.snow) {
    const back = lerp(hip, shoulder, 0.5);
    for (let k = 0; k < 6; k++) dot(c, back.x - 8 + k * 3, back.y - 7 + noise(k) * 0.8, 1.6, 0.8, "#ffffff");
  }
};

/** Draws the month's toy centered on the origin. `r` is its radius. */
export const drawToy = (c: Ctx, kind: DogLook["toy"], r: number, spin: number) => {
  c.save();
  if (kind !== "pumpkin") c.rotate(spin);
  const ball = (color: string, shine: string) => {
    dot(c, 0, 0, r, r, color);
    dot(c, -r * 0.35, -r * 0.4, r * 0.35, r * 0.25, shine);
  };
  switch (kind) {
    case "snowball":
      ball("#dcecff", "#ffffff");
      break;
    case "heart":
      c.fillStyle = "#ff3b5c";
      dot(c, -r * 0.45, -r * 0.3, r * 0.6);
      dot(c, r * 0.45, -r * 0.3, r * 0.6);
      c.beginPath();
      c.moveTo(-r, -r * 0.05);
      c.lineTo(r, -r * 0.05);
      c.lineTo(0, r * 1.1);
      c.fill();
      dot(c, -r * 0.5, -r * 0.45, r * 0.22, r * 0.18, "#ffc0cb");
      break;
    case "coin":
      ball("#f0b90b", "#fff1a8");
      dot(c, 0, 0, r * 0.6, r * 0.6, "#ffd84d");
      break;
    case "beachball":
      ball("#ffffff", "#ffffff");
      ["#e0342b", "#ffd60a", "#2f7de0"].forEach((color, k) => {
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, r, (k * TAU) / 3, (k * TAU) / 3 + TAU / 6);
        c.fill();
      });
      break;
    case "baseball":
      ball("#f4f1ea", "#ffffff");
      c.strokeStyle = "#e0342b";
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(-r * 1.1, 0, r, -0.8, 0.8);
      c.moveTo(r * 0.35, r * 0.75);
      c.arc(r * 1.1, 0, r, Math.PI - 0.8, Math.PI + 0.8);
      c.stroke();
      break;
    case "stick":
      c.strokeStyle = "#7a5230";
      c.lineWidth = r * 0.6;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(-r * 1.8, 0);
      c.lineTo(r * 1.8, 0);
      c.moveTo(r * 0.4, 0);
      c.lineTo(r, -r * 0.9);
      c.stroke();
      break;
    case "football":
      dot(c, 0, 0, r * 1.5, r * 0.9, "#8a4a22");
      dot(c, -r * 0.2, -r * 0.35, r * 0.8, r * 0.28, "#b4713f");
      c.fillStyle = "#ffffff";
      c.fillRect(-r * 1.05, -r * 0.6, 0.9, r * 1.2);
      c.fillRect(r * 0.85, -r * 0.6, 0.9, r * 1.2);
      c.fillRect(-r * 0.45, -0.5, r * 0.9, 0.9);
      for (const k of [-0.35, 0, 0.35]) c.fillRect(k * r - 0.3, -1.4, 0.7, 2.6);
      break;
    case "drumstick":
      c.strokeStyle = "#f6ead2";
      c.lineWidth = r * 0.45;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(r * 1.5, 0);
      c.stroke();
      dot(c, r * 1.6, -r * 0.25, r * 0.32, r * 0.32, "#f6ead2");
      dot(c, r * 1.6, r * 0.25, r * 0.32, r * 0.32, "#ffffff");
      dot(c, -r * 0.35, 0, r * 1.15, r * 0.88, "#a8571f");
      dot(c, r * 0.5, 0, r * 0.6, r * 0.5, "#a8571f");
      dot(c, -r * 0.6, -r * 0.3, r * 0.6, r * 0.3, "#d98b45");
      break;
    case "pumpkin":
      dot(c, 0, 0, r * 1.15, r * 0.95, "#f0811a");
      dot(c, 0, 0, r * 0.5, r * 0.95, "#ff9f3a");
      c.fillStyle = "#3f8f3a";
      c.fillRect(-0.7, -r * 1.4, 1.5, r * 0.6);
      break;
    case "ornament":
      ball("#d42a2a", "#ff9d92");
      c.fillStyle = "#ffd35a";
      c.fillRect(-1, -r * 1.3, 2, r * 0.4);
      break;
    default:
      ball("#cde03b", "#f0fa94");
      c.strokeStyle = "#ffffff";
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(-r, 0, r * 1.05, -0.9, 0.9);
      c.stroke();
  }
  c.restore();
};
