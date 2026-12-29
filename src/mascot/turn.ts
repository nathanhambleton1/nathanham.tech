import { GOLDEN, HEAD, KNIT, PACK, dot, drawHat, drawPack, hair, headAnchor, lerp, limb, noise, ribbing, type Coat, type Ctx, type Expression } from "./draw";
import { joint, type V } from "./rig";
import type { DogLook } from "@/lib/months";

// The dog from any angle, for when he turns around. draw.ts paints his profile;
// this builds him as solid parts in 3D, spins them, and paints them back to
// front, so his face, chest and far side really swing into view.
//
// yaw 0 faces right, a quarter turn faces the viewer, a half turn faces left.
// z runs across his body, positive toward the viewer when he faces right.

interface Spot extends V {
  /** Distance toward the viewer. */
  depth: number;
}

const QUARTER = Math.PI / 2;

export const drawTurning = (
  c: Ctx,
  e: Expression,
  look: DogLook,
  yaw: number,
  headYaw: number,
  carry?: (c: Ctx) => void,
) => {
  const coat: Coat = { ...GOLDEN, ...look.coat };
  const { hip, shoulder, feet, flat } = e.body;
  const parts: { depth: number; paint: () => void }[] = [];
  const add = (depth: number, paint: () => void) => parts.push({ depth, paint });

  const spin = (x: number, y: number, z: number, angle = yaw): Spot => ({
    x: x * Math.cos(angle) - z * Math.sin(angle),
    y,
    depth: x * Math.sin(angle) + z * Math.cos(angle),
  });
  const side = Math.cos(yaw);
  const front = Math.sin(yaw);
  c.lineCap = "round";
  c.lineJoin = "round";

  // ---- Legs ----
  feet.forEach((foot, i) => {
    const fore = i < 2;
    // Near and far swap at the moment they look alike: when he's end-on.
    const z = (i % 2 === 0 ? 1 : -1) * (side < 0 ? -1 : 1) * (fore ? 4 : 4.6);
    let top: V;
    let mid: V;
    let low: V;
    if (fore) {
      top = { x: shoulder.x, y: shoulder.y + 4 };
      low = { x: foot.x - 0.3, y: foot.y - 2.4 };
      mid = joint(top, low, 10.5, 11.5, 1);
      mid.y = Math.min(mid.y, -2.4);
    } else {
      top = { x: hip.x, y: hip.y + 2.5 };
      low = { x: foot.x - 3.1 - flat * 4.6, y: foot.y - 8 + flat * 5.8 };
      mid = joint(top, low, 10.5, 10.5, -1);
      mid.y = Math.min(mid.y, -3.5);
    }
    const a = spin(top.x, top.y, z * 0.85);
    const b = spin(mid.x, mid.y, z * 1.1);
    const d = spin(low.x, low.y, z);
    const p = spin(foot.x, foot.y, z);
    const toe = spin(foot.x + 2.2, foot.y, z);
    const far = z * side < -2;
    const color = far ? coat.far : coat.base;
    add((a.depth + p.depth) / 2 - (fore ? 0 : 1), () => {
      limb(c, a, b, fore ? 4.2 : 6.2, fore ? 2.9 : 3.6, color);
      limb(c, b, d, fore ? 2.7 : 3.5, 2, color);
      limb(c, d, { x: p.x, y: p.y - 1.8 }, 2, 1.9, far ? color : coat.light);
      for (let k = 0; k < 6; k++) {
        const q = lerp(b, d, k / 6);
        hair(c, q.x - side * 1.6, q.y, -2.2 * side, 2.6, far ? coat.dark : k % 2 ? coat.cream : coat.light);
      }
      if (fore && look.sweater) {
        const cuff = lerp(a, b, 0.8);
        limb(c, a, cuff, 4.8, 3.7, far ? KNIT.shade : KNIT.main);
        if (!far) ribbing(c, a, cuff, 3.9);
      }
      dot(c, (p.x + toe.x) / 2, p.y - 1.6, 2.4 + Math.abs(side) * 0.7, 1.8, far ? coat.base : coat.light);
      c.fillStyle = coat.dark;
      for (const n of [-0.9, 0.7]) c.fillRect(toe.x + n, p.y - 1.3, 0.6, 1.1);
    });
  });

  // ---- Tail ----
  {
    let x = hip.x - 6;
    let y = hip.y - 3.5;
    let angle = e.tail.angle;
    const chain: Spot[] = [spin(x, y, 0)];
    for (let k = 0; k < 7; k++) {
      x -= Math.cos(angle) * 3;
      y -= Math.sin(angle) * 3;
      angle += e.tail.curl;
      // Seen end-on, a wag swings from side to side.
      chain.push(spin(x, y, e.tail.wag * (k + 1) * 1.1));
    }
    add(chain[3].depth, () => {
      chain.slice(1).forEach((q, k) => limb(c, chain[k], q, 2.4 - k * 0.1, 2.3 - k * 0.12, coat.base));
      chain.slice(1).forEach((q, k) => {
        const length = 3 + Math.sin(((k + 1) / 8) * Math.PI) * 4.5;
        for (let j = 0; j < 4; j++) {
          const from = lerp(chain[k], q, j / 4);
          hair(c, from.x, from.y + 0.6, side * -1.2 + (noise(k * 4 + j) - 0.5) * 2, length * 0.9, [coat.light, coat.base, coat.cream, coat.light][j], 1.5);
        }
      });
    });
  }

  // ---- Torso: a row of overlapping barrels ----
  {
    const round = (look.round ?? 0) * 0.6 + e.breath * 0.4;
    const barrels = [-0.12, 0.12, 0.36, 0.6, 0.84, 1.06].map((t, k) => {
      const at = lerp(hip, shoulder, t);
      return { ...spin(at.x, at.y + 0.8, 0), r: [7, 7.4 + round * 0.4, 7.2 + round, 7.6 + round, 8.4, 8][k] };
    });
    const order = front >= 0 ? barrels : [...barrels].reverse();
    const width = 1 - Math.abs(front) * 0.06;
    const middle = barrels[2].depth;
    add(middle, () => {
      for (const b of order) dot(c, b.x, b.y, b.r * width, b.r + 0.4, coat.base);
      for (const b of order) dot(c, b.x, b.y - b.r * 0.42, b.r * 0.72, b.r * 0.5, coat.light);
      if (look.raincoat) {
        for (const b of order.slice(1, 5)) dot(c, b.x, b.y - 1.4, b.r * width + 0.6, b.r - 0.6, "#f5c518");
        for (const b of order.slice(1, 5)) dot(c, b.x, b.y - b.r * 0.6, b.r * 0.5, 1.2, "#ffe27a");
      }
      if (look.sweater) {
        for (const b of order) if (b !== barrels[0]) dot(c, b.x, b.y, b.r * width + 0.5, b.r + 0.7, KNIT.main);
        for (const b of order) if (b !== barrels[0]) dot(c, b.x, b.y - b.r * 0.45, b.r * 0.66, b.r * 0.42, KNIT.light);
        // Stripes are hoops round his body; only the near half of each shows.
        const hoops: [number, string][] = [[0.02, KNIT.trim], [0.26, KNIT.trim], [0.42, KNIT.accent], [0.58, KNIT.trim]];
        for (const [t, color] of hoops) {
          const at = lerp(hip, shoulder, t);
          c.strokeStyle = color;
          c.lineWidth = 1.4;
          c.beginPath();
          for (let k = 0; k <= 12; k++) {
            const a = (k / 12) * Math.PI;
            const q = spin(at.x + (k % 2 && color === KNIT.trim ? 1.3 : 0), at.y + 0.8 - Math.cos(a) * 8.2, Math.sin(a) * 7.8 * (side < 0 ? -1 : 1));
            c.lineTo(q.x, q.y);
          }
          c.stroke();
        }
      }
      // Fur is fixed to the body, so it travels around him as he turns.
      for (let k = 0; k < 110; k++) {
        const t = noise(k) * 1.2 - 0.1;
        const around = noise(k + 200) * Math.PI * 2;
        const at = lerp(hip, shoulder, t);
        const q = spin(at.x, at.y + 0.8 - Math.cos(around) * 7.4, Math.sin(around) * 7.2);
        if (look.sweater && t > 0) continue;
        if (Math.sin(around) * side < 0.1 || (look.raincoat && t > 0.1 && t < 0.9)) continue;
        c.globalAlpha = 0.6;
        hair(c, q.x, q.y, -2.6 * side, 1.6, noise(k + 90) > 0.5 - Math.cos(around) * 0.25 ? coat.light : coat.dark, 0.8);
      }
      c.globalAlpha = 1;
      if (look.snow) for (const b of order) dot(c, b.x, b.y - b.r + 0.4, 2.2, 0.8, "#ffffff");
    });

    // The pale bib on his chest, the first thing you see head-on.
    const chest = spin(shoulder.x + 6, shoulder.y + 1, 0);
    if (look.backpack) {
      const at = lerp(hip, shoulder, 0.66);
      const pack = spin(at.x, at.y - 10, 0);
      const w = 13 * Math.abs(side) + 11 * Math.abs(front);
      // Behind his head from the front, over his back from behind.
      add(middle + (front >= 0 ? 0.3 : 4), () => drawPack(c, pack.x - w / 2, pack.y - 5.5, w, 11.5));
      if (front > 0) {
        add(chest.depth + 0.8, () => {
          c.strokeStyle = PACK.dark;
          c.lineWidth = 1.7;
          for (const z of [-5, 5]) {
            const a = spin(shoulder.x - 1, shoulder.y - 7, z);
            const b = spin(shoulder.x + 5, shoulder.y + 1, z);
            const d = spin(shoulder.x + 1, shoulder.y + 8, z);
            c.beginPath();
            c.moveTo(a.x, a.y);
            c.quadraticCurveTo(b.x, b.y, d.x, d.y);
            c.stroke();
          }
        });
      }
    }
    if (look.sweater && front > -0.2) {
      add(chest.depth + 0.5, () => {
        dot(c, chest.x, chest.y + 0.5, 3 + front * 4.4, 8, KNIT.main);
        dot(c, chest.x, chest.y - 2, 2 + front * 2.6, 3.4, KNIT.light);
      });
    } else if (front > -0.2) {
      add(chest.depth + 0.5, () => {
        dot(c, chest.x, chest.y + 0.5, 3 + front * 4, 7.6, coat.light);
        for (let k = 0; k < 26; k++) {
          const across = (noise(k) - 0.5) * (3 + front * 11);
          const y = shoulder.y - 6 + noise(k + 40) * 12;
          hair(c, chest.x + across, y, across * 0.12, 3.8, k % 3 ? coat.cream : coat.light, 1.4);
        }
      });
    } else {
      // Heading away: the rump and its pale trousers.
      const rump = spin(hip.x - 5, hip.y + 3, 0);
      add(rump.depth + 0.5, () => {
        for (let k = 0; k < 18; k++) {
          const across = (noise(k) - 0.5) * -front * 13;
          hair(c, rump.x + across, rump.y - 2 + noise(k + 40) * 7, across * 0.1, 3.8, k % 2 ? coat.cream : coat.light, 1.3);
        }
      });
    }
  }

  // ---- Neck and collar ----
  const anchor = headAnchor(e.body);
  const head = spin(anchor.x, anchor.y, 0);
  const base = spin(shoulder.x + 2, shoulder.y - 2, 0);
  add((head.depth + base.depth) / 2 + 0.2, () => {
    limb(c, base, head, 7.2, 5, coat.base);
    for (let k = 0; k < 20; k++) {
      const q = lerp(base, head, noise(k) * 0.8);
      const across = (noise(k + 20) - 0.5) * 11;
      hair(c, q.x + across, q.y + 1, -side, 3.2, front > 0.3 ? (k % 3 ? coat.cream : coat.light) : k % 2 ? coat.light : coat.dark, 1);
    }
    const mid = lerp(base, head, 0.5);
    const bib = spin(5.2, 0, 0);
    const color = look.neckColor ?? (look.neck === "bow" ? "#a3122f" : "#c8322b");
    const band = (width: number, paint: string) => {
      c.strokeStyle = paint;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(mid.x - 5.8, mid.y - 1 - side * 2);
      c.quadraticCurveTo(mid.x + bib.x * 0.3, mid.y + 2 + front * 2.4, mid.x + 5.8, mid.y - 1 + side * 2);
      c.stroke();
    };
    const x = mid.x + bib.x;
    const y = mid.y + 2.6;
    if (look.neck === "turtleneck") {
      limb(c, base, lerp(base, head, 0.3), 7.8, 6.8, KNIT.main);
      band(4.4, KNIT.trim);
      band(1, "#d3b98a");
      return;
    }
    if (look.neck === "scarf") {
      band(4.2, "#3d6fe0");
      band(1.2, "#dfeaff");
      if (front > -0.3) {
        limb(c, { x, y }, { x: x - 1.2, y: y + 8 }, 2, 2.4, "#2f58bd");
        c.fillStyle = "#dfeaff";
        c.fillRect(x - 3.6, y + 7.4, 4.8, 1.2);
      }
      return;
    }
    band(look.neck === "bandana" ? 2.2 : 1.7, color);
    if (front < -0.3) return;
    const spread = 2 + Math.max(0, front) * 3;
    c.fillStyle = look.neck === "bow" ? "#ff3b5c" : color;
    if (look.neck === "bandana") {
      c.beginPath();
      c.moveTo(x - spread, y - 1);
      c.lineTo(x + spread, y - 1);
      c.lineTo(x, y + 6.6);
      c.fill();
    } else if (look.neck === "bow") {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - spread, y - 2.6);
      c.lineTo(x - spread, y + 2.6);
      c.lineTo(x, y);
      c.lineTo(x + spread, y - 2.6);
      c.lineTo(x + spread, y + 2.6);
      c.fill();
      dot(c, x, y, 1.1, 1.1, "#c81e3f");
    } else {
      dot(c, x, y + 1.6, 1.4, 1.4, "#ffd35a");
    }
  });

  // ---- Head, turning a little ahead of the body ----
  {
    const cos = Math.cos(e.head);
    const sin = Math.sin(e.head);
    const at = (x: number, y: number, z: number): Spot => {
      const q = spin((x * cos - y * sin) * HEAD, (x * sin + y * cos) * HEAD, z * HEAD, headYaw);
      return { x: head.x + q.x, y: head.y + q.y, depth: q.depth };
    };
    const toward = Math.sin(headYaw);
    const profile = Math.cos(headYaw);
    const face: typeof parts = [];
    const part = (depth: number, paint: () => void) => face.push({ depth, paint });
    const S = HEAD;

    part(0, () => {
      const skull = at(0, -0.2, 0);
      dot(c, skull.x, skull.y, 5.6 * S, 5.4 * S, coat.base);
      const crown = at(1, -2.6, 0);
      dot(c, crown.x, crown.y, 4 * S, 2.6 * S, coat.light);
      const jowl = at(1.8, 1.8, 0);
      dot(c, jowl.x, jowl.y, 4.6 * S, 3.4 * S, coat.light);
    });

    for (const z of [1, -1]) {
      const root = at(-1.6, -3.2, z * 4.4);
      const swing = e.ear * 2.6;
      const tip = at(-1.8 - swing, 5.6 - e.earUp * 5, z * (5.7 + Math.abs(e.ear)));
      part(root.depth, () => {
        limb(c, root, tip, 2.1, 2.7, look.ear ?? coat.ear);
        for (let k = 0; k < 5; k++) hair(c, root.x - 1.2 + k * 0.6, root.y + 1 + noise(k) * 3, (tip.x - root.x) * 0.4, 3.4, k % 2 ? coat.dark : coat.light, 0.6);
        if (look.snow) dot(c, root.x, root.y - 1.4, 2, 0.8, "#ffffff");
      });

      const eye = at(4, -1.5, z * 2.9);
      if (eye.depth > 1.1) {
        part(eye.depth + 0.6, () => {
          const w = 0.72 + 0.28 * Math.min(1, eye.depth / 4);
          if (e.eye === "open") {
            dot(c, eye.x, eye.y, 1.9 * w, 1.7, coat.dark);
            dot(c, eye.x, eye.y, 1.5 * w, 1.45, look.eyeGlow ?? "#23130a");
            dot(c, eye.x + 0.35, eye.y - 0.5, 0.5, 0.5, look.eyeGlow ? "#23130a" : "#ffffff");
          } else if (e.eye === "heart") {
            dot(c, eye.x, eye.y, 1.7 * w, 1.5, "#ff2d55");
          } else {
            c.strokeStyle = "#3a2110";
            c.lineWidth = 0.9;
            c.beginPath();
            if (e.eye === "happy") c.arc(eye.x, eye.y + 0.6, 1.5 * w, Math.PI * 1.1, Math.PI * 1.9);
            else c.arc(eye.x, eye.y - 0.6, 1.5 * w, Math.PI * 0.1, Math.PI * 0.9);
            c.stroke();
          }
          if (look.glasses === "sun") {
            c.fillStyle = "#15151b";
            c.fillRect(eye.x - 2.6 * w, eye.y - 2, 5.2 * w, 3.8);
            c.fillStyle = "#6f7f9e";
            c.fillRect(eye.x - 1.8 * w, eye.y - 1.5, 1.6 * w, 0.8);
          }
          if (look.blush) {
            const cheek = at(3.6, 1.4, z * 3.6);
            c.globalAlpha = 0.6;
            dot(c, cheek.x, cheek.y, 1.6, 1, "#ff7d8f");
            c.globalAlpha = 1;
          }
        });
      }
    }

    // Muzzle, mouth and nose stay one piece so the smile never comes apart.
    const root = at(3.6, 1.1, 0);
    const tip = at(9.4, 1, 0);
    part(tip.depth, () => {
      const chin = at(8, 4.2 + e.jaw * 5, 0);
      if (e.jaw > 0.12) {
        limb(c, at(3, 3.4, 0), chin, 2.6, 2, coat.light);
        const gap = at(8.2, 3.2 + e.jaw * 2, 0);
        dot(c, gap.x, gap.y, 2.4, 1.2 + e.jaw * 1.6, "#4a1f1c");
        if (e.tongue > 0.05) dot(c, gap.x + profile * 0.8, gap.y + 1 + e.tongue * 1.6, 1.7, 1 + e.tongue * 2, "#ef7f93");
      }
      limb(c, root, tip, 4 * S * 0.95, 2.9 * S, coat.light);
      const lip = at(8.6, 2, 0);
      dot(c, lip.x, lip.y, 2.9 * S, 1.9 * S, coat.cream);
      if (toward > 0.25) {
        // Head-on: the split lip under his nose.
        c.strokeStyle = coat.dark;
        c.lineWidth = 0.7;
        const cleft = at(10.6, 1, 0);
        c.beginPath();
        c.moveTo(cleft.x, cleft.y);
        c.lineTo(cleft.x, cleft.y + 1.6);
        c.moveTo(cleft.x - 2.4 * toward, cleft.y + 2.4);
        c.quadraticCurveTo(cleft.x, cleft.y + 1.4, cleft.x + 2.4 * toward, cleft.y + 2.4);
        c.stroke();
      }
      if (look.fangs) {
        const fang = at(8.6, 3.4, 0);
        c.fillStyle = "#ffffff";
        for (const n of toward > 0.3 ? [-1.6, 1] : [0]) c.fillRect(fang.x + n, fang.y - 0.4, 0.9, 2);
      }
      const nose = at(11.3, -0.8, 0);
      dot(c, nose.x, nose.y, 1.8 + Math.max(0, toward) * 0.3, 1.5, look.nose ?? "#2b1b16");
      dot(c, nose.x - 0.3, nose.y - 0.7, 0.6, 0.4, "rgba(255,255,255,0.55)");
      if (carry) {
        const grip = at(9.6, 4.4, 0);
        c.save();
        c.translate(grip.x, grip.y);
        carry(c);
        c.restore();
      }
    });

    add(head.depth + 1.5, () => {
      face.sort((a, b) => a.depth - b.depth).forEach((f) => f.paint());
      if (look.glasses && toward > 0.4) {
        const bridge = at(5, -1.7, 0);
        c.fillStyle = "#0c0c10";
        c.fillRect(bridge.x - 1.2, bridge.y - 0.4, 2.4, 0.8);
      }
      c.save();
      c.translate(head.x, head.y);
      c.scale((profile < 0 ? -1 : 1) * S, S);
      c.rotate(e.head * Math.abs(profile));
      drawHat(c, look, Math.abs(profile));
      c.restore();
    });
  }

  parts.sort((a, b) => a.depth - b.depth).forEach((p) => p.paint());
};

/** True when he's close enough to side-on for the profile painting. */
export const isProfile = (yaw: number) => Math.abs(Math.sin(yaw)) < Math.sin(QUARTER * 0.09);
