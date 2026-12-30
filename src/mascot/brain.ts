import type { MonthTheme } from "@/lib/months";
import { drawDog, drawToy, headAnchor, type Expression } from "./draw";
import { Floor } from "./floor";
import { BODIES, GAITS, cloneBody, cycleLength, easeBody, gaitBody, type Body, type Posture, type V } from "./rig";
import { drawTurning, isProfile } from "./turn";

// The dog's mind and muscles. It watches the pointer, decides what to do, and
// moves the skeleton in rig.ts to match. Positions are in canvas pixels; `scale`
// converts from skeleton units.

type Mode =
  | "idle"
  | "stroll"
  | "follow"
  | "tease"
  | "chase"
  | "carry"
  | "offer"
  | "pet"
  | "belly"
  | "sit"
  | "lie"
  | "sleep"
  | "sniff"
  | "scratch"
  | "stretch"
  | "shake"
  | "spin"
  | "howl"
  | "zoom"
  | "butterfly"
  | "bark";

interface Particle extends V {
  vx: number;
  vy: number;
  age: number;
  life: number;
  text: string;
  color: string;
}

/** The stage, in canvas pixels. */
export interface World {
  width: number;
  height: number;
  /** Where his paws rest. */
  ground: number;
  /** Text baseline of the floor. */
  line: number;
  /** The ends of the menu's column: his home. He only leaves it for the toy. */
  left: number;
  right: number;
  scale: number;
}

const GRAVITY = 760;
const SPRITE_W = 140;
const SPRITE_H = 120;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const approach = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

export class Dog {
  x: number;
  lift = 0;
  mode: Mode = "idle";

  private vx = 0;
  private vy = 0;
  private face: 1 | -1 = -1;
  /** Which way he's turned: 0 right, a quarter turn toward the viewer, a half turn left. */
  private yaw = Math.PI;
  private turning = false;
  private posture: Posture = "stand";
  private body: Body = cloneBody(BODIES.stand);
  private phase = 0;
  private roll = 0;
  private float = 0;

  private time = 0;
  private t = 0;
  private wait = 1.5;
  private goal: { x: number; speed: number } | null = null;
  private laps = 0;
  private keepAway = false;
  private behind = 0;
  private nextJump = 0;

  private petTime = 0;
  private sincePet = 99;
  private love = 0;
  private stroke = 0;
  private petSpot: "head" | "back" | "rump" = "head";
  private excitement = 0.3;
  private heat = 0;

  private head = 0;
  private jaw = 0;
  private tongue = 0;
  private bark = 0;
  private blink = 2;
  private ear = 0;
  private earV = 0;
  private wagPhase = 0;
  private tailAngle = 0.35;
  private glance: V = { x: 0, y: 0 };
  private glanceIn = 0;

  private toy = { x: 0, y: 0, vx: 0, vy: 0, spin: 0, state: "free" as "free" | "held" | "mouth", fresh: false, wet: false, surfaced: -9 };
  private floor: Floor;
  private pointer = { x: 0, y: 0, vx: 0, vy: 0, known: false, still: 0, speed: 0 };
  private fly: V = { x: 0, y: 0 };
  private flyScare = 0;
  private particles: Particle[] = [];
  private sprite = document.createElement("canvas");

  constructor(
    private world: World,
    private theme: MonthTheme,
  ) {
    this.sprite.width = SPRITE_W;
    this.sprite.height = SPRITE_H;
    this.floor = new Floor(world.left, world.right, world.width, world.ground);
    this.x = this.spot01(0.72);
    this.toy.x = this.spot01(0.56);
    this.toy.y = world.ground - this.toyRadius;
  }

  private get scale() {
    return this.world.scale;
  }

  private get ground() {
    return this.world.ground;
  }

  /** A point along his home, from 0 (left end) to 1 (right end). */
  private spot01(t: number) {
    return this.world.left + (this.world.right - this.world.left) * t;
  }

  private get middle() {
    return this.spot01(0.5);
  }

  // ---- What the page tells the dog -------------------------------------------------

  resize(world: World) {
    const old = this.world;
    const stretch = (world.right - world.left) / (old.right - old.left || 1);
    const map = (x: number) => world.left + (x - old.left) * stretch;
    this.x = map(this.x);
    this.toy.x = map(this.toy.x);
    this.toy.y += world.ground - old.ground;
    if (this.goal) this.goal.x = map(this.goal.x);
    this.world = world;
    Object.assign(this.floor, { left: world.left, right: world.right, width: world.width, ground: world.ground });
  }

  setTheme(theme: MonthTheme) {
    if (theme === this.theme) return;
    this.theme = theme;
    // A shake, as if the new outfit just landed on him.
    if (this.mode !== "tease" && this.mode !== "chase" && this.mode !== "carry") this.start("shake", 0.7);
  }

  /** A calm pose for people who turned motion off. */
  settle() {
    this.posture = "sit";
    this.body = cloneBody(BODIES.sit);
    this.jaw = 0.3;
    this.tongue = 0.7;
    this.face = -1;
    this.yaw = Math.PI * 0.7;
  }

  movePointer(x: number, y: number, dt: number) {
    const p = this.pointer;
    if (p.known && dt > 0) {
      const k = clamp(dt * 18, 0.1, 1);
      p.vx += ((x - p.x) / dt - p.vx) * k;
      p.vy += ((y - p.y) / dt - p.vy) * k;
      p.speed = Math.hypot(p.vx, p.vy);
      if (this.over(x, y)) this.stroke += Math.hypot(x - p.x, y - p.y);
    }
    p.x = x;
    p.y = y;
    p.known = true;
    p.still = 0;
  }

  /** The pointer left the page. */
  losePointer() {
    this.pointer.known = false;
    if (this.toy.state === "held") this.release();
  }

  /** What is at a point. `slop` is how far outside the toy still counts as touching it. */
  hit(x: number, y: number, slop = 11): "toy" | "dog" | null {
    if (this.toy.state === "free" && Math.hypot(x - this.toy.x, y - this.toy.y) < this.toyRadius + slop) return "toy";
    return this.over(x, y) ? "dog" : null;
  }

  press(x: number, y: number, slop?: number) {
    this.movePointer(x, y, 0);
    this.pointer.vx = this.pointer.vy = 0;
    const target = this.hit(x, y, slop);
    if (target === "toy") {
      this.toy.state = "held";
      this.start("tease");
    } else if (target === "dog") {
      this.boop();
    } else if (y > this.ground) {
      return;
    } else if (this.toy.state === "free") {
      this.tossTo(x, y);
    } else {
      this.start("carry", 5);
    }
  }

  release() {
    if (this.toy.state !== "held") return;
    const p = this.pointer;
    const quick = p.still < 0.12 ? 1 : 0;
    Object.assign(this.toy, {
      state: "free",
      fresh: true,
      wet: this.toy.y > this.ground - this.toyRadius * 0.4,
      vx: clamp(p.vx * quick, -950, 950),
      vy: clamp(p.vy * quick, -750, 600),
    });
  }

  get floorY() {
    return this.world.ground;
  }

  get holding() {
    return this.toy.state === "held";
  }

  // ---- Geometry --------------------------------------------------------------------

  private get toyRadius() {
    return (this.theme.look.toy === "beachball" ? 6.5 : 4.2) * this.scale;
  }

  /** Skeleton point to canvas point. */
  private place(p: V): V {
    const flip = this.roll > 0.5;
    const y = flip ? -p.y - 17 : p.y;
    return { x: this.x + p.x * Math.cos(this.yaw) * this.scale, y: this.ground - this.lift - this.float + y * this.scale };
  }

  private mouth(): V {
    const h = headAnchor(this.body);
    const reach = 11;
    const drop = 5;
    return this.place({
      x: h.x + Math.cos(this.head) * reach - Math.sin(this.head) * drop,
      y: h.y + Math.sin(this.head) * reach + Math.cos(this.head) * drop,
    });
  }

  private over(x: number, y: number) {
    const s = this.scale;
    const head = this.place(headAnchor(this.body));
    if (Math.hypot(x - head.x, y - head.y) < 12 * s) return true;
    const a = this.place(this.body.hip);
    const b = this.place(this.body.shoulder);
    const t = clamp(((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (Math.hypot(b.x - a.x, b.y - a.y) ** 2 || 1), 0, 1);
    return Math.hypot(x - a.x - (b.x - a.x) * t, y - a.y - (b.y - a.y) * t) < 13 * s;
  }

  private get airborne() {
    return this.lift > 0 || this.vy > 0;
  }

  // ---- Small actions ---------------------------------------------------------------

  private start(mode: Mode, wait = 0) {
    if (this.toy.state === "mouth" && mode !== "carry") this.drop();
    this.mode = mode;
    this.t = 0;
    this.wait = wait;
    this.goal = null;
    this.behind = 0;
  }

  /** Where he may stand. `roam` lets him leave home, but never the screen. */
  private reach(x: number, roam = false) {
    const s = this.scale;
    const edge = 50 * s;
    const { left, right, width } = this.world;
    return roam ? clamp(x, edge, width - edge) : clamp(x, Math.max(edge, left + 22 * s), Math.min(width - edge, right - 22 * s));
  }

  private get away() {
    return Math.abs(this.reach(this.x) - this.x) > 6;
  }

  private go(x: number, speed: "walk" | "trot" | "run", roam = false) {
    const base = { walk: 30, trot: 78, run: 210 }[speed] * this.scale;
    const pace = this.theme.quirk === "waddle" ? 0.62 : 1;
    this.goal = { x: this.reach(x, roam), speed: base * pace };
  }

  private jump(height: number) {
    if (this.airborne) return;
    this.vy = Math.sqrt(2 * GRAVITY * height * this.scale);
  }

  private say(text: string, color = "#f5f5f7", at = this.mouth()) {
    this.particles.push({ x: at.x + this.face * 8, y: at.y - 14, vx: this.face * 6, vy: -16, age: 0, life: 0.9, text, color });
  }

  private woof() {
    this.bark = 0.22;
    this.say(this.theme.quirk === "spooky" ? "boo!" : "woof!");
  }

  private hearts(n = 1) {
    const at = this.place(headAnchor(this.body));
    for (let i = 0; i < n; i++) {
      this.particles.push({ x: at.x + rand(-12, 12), y: at.y - 12, vx: rand(-8, 8), vy: rand(-34, -20), age: 0, life: 1.3, text: "<3", color: "#ff5c7f" });
    }
  }

  private boop() {
    const sleeping = this.mode === "sleep";
    this.start("bark", 0.6);
    this.excitement = 1;
    if (sleeping) this.say("!", "#ffd60a");
    else this.woof();
    this.jump(sleeping ? 16 : 9);
  }

  /** A splash right in front of him. */
  private startle() {
    this.excitement = 1;
    this.say("!", "#ffd60a");
    this.jump(13);
    this.vx = -this.face * 60 * this.scale;
  }

  private grab() {
    this.toy.state = "mouth";
    this.toy.fresh = false;
    this.excitement = 1;
  }

  private drop() {
    const m = this.mouth();
    Object.assign(this.toy, { state: "free", fresh: false, wet: false, x: m.x, y: m.y, vx: this.face * 26, vy: -30 });
  }

  private tossTo(x: number, y: number) {
    const time = 0.45 + Math.hypot(x - this.toy.x, y - this.toy.y) / 900;
    this.toy.vx = (x - this.toy.x) / time;
    this.toy.vy = (y - this.toy.y) / time - 0.5 * GRAVITY * time;
    this.toy.fresh = true;
    this.toy.wet = false;
  }

  // ---- Deciding what to do ---------------------------------------------------------

  /** Picks something to do when nobody is playing with him. */
  private improvise() {
    const { quirk } = this.theme;
    const odds: [Mode, number][] = [
      ["stroll", 9],
      ["sit", 2.5],
      ["lie", 2],
      ["sniff", quirk === "alert" ? 6 : 2],
      ["scratch", 1],
      ["stretch", 1],
      ["shake", quirk === "soggy" ? 7 : 0.6],
      ["spin", quirk === "jig" ? 6 : 0.4],
      ["howl", quirk === "spooky" ? 4 : 0],
      ["zoom", quirk === "zoomies" ? 5 : 0.3],
      ["butterfly", quirk === "butterfly" ? 7 : 0],
      ["sleep", quirk === "sleepy" ? 7 : this.pointer.still > 25 ? 3 : 0.2],
      ["chase", this.toy.state === "free" ? 1.2 : 0],
    ];
    if (quirk === "pant" || quirk === "waddle") odds[2][1] = 5;
    let roll = Math.random() * odds.reduce((sum, [, n]) => sum + n, 0);
    const next = odds.find(([, n]) => (roll -= n) <= 0)?.[0] ?? "stroll";
    const length: Partial<Record<Mode, [number, number]>> = {
      stroll: [20, 20],
      sit: [2.5, 5],
      lie: [4, 9],
      sleep: [10, 22],
      sniff: [3, 5],
      scratch: [1.6, 2.6],
      stretch: [1.6, 2],
      shake: [0.7, 0.9],
      spin: [1.1, 1.6],
      howl: [2.4, 3],
      zoom: [8, 8],
      butterfly: [6, 10],
    };
    this.start(next, rand(...(length[next] ?? [6, 8])));
    if (next === "stroll") this.go(this.elsewhere(), Math.random() < 0.3 || quirk === "prance" ? "trot" : "walk");
    if (next === "sniff") this.go(this.x + rand(-90, 90), "walk");
    if (next === "zoom") this.laps = 4;
  }

  /** Somewhere worth walking to: at least a quarter of the yard away. */
  private elsewhere() {
    const spots = Array.from({ length: 8 }, () => this.spot01(rand(0.04, 0.96)));
    return spots.find((x) => Math.abs(x - this.x) > (this.world.right - this.world.left) * 0.25) ?? spots[0];
  }

  /** True while the pointer is somewhere he'd care about. */
  private get interested() {
    const p = this.pointer;
    return p.known && p.still < (this.theme.quirk === "cuddle" ? 12 : 5);
  }

  private think(dt: number) {
    const s = this.scale;
    const p = this.pointer;
    const toy = this.toy;
    this.t += dt;

    // Petting beats everything except a game in progress.
    const petted = p.known && toy.state !== "held" && this.over(p.x, p.y) && p.still < 0.3 && p.speed > 8;
    if (petted) {
      this.petTime += dt;
      this.sincePet = 0;
      this.love = Math.min(1, this.love + dt * 0.22);
    } else {
      this.sincePet += dt;
      if (this.sincePet > 1.5) {
        this.petTime = 0;
        this.love = Math.max(0, this.love - dt * 0.08);
      }
    }

    if (this.airborne) return;

    if (toy.state === "held" && this.mode !== "tease") this.start("tease");
    else if (toy.fresh && toy.state === "free" && this.mode !== "chase") this.start("chase", 15);
    else if (petted && this.petTime > 0.18 && !["pet", "belly", "chase", "tease"].includes(this.mode)) this.start("pet");

    const near = (x: number, gap: number) => Math.abs(x - this.x) < gap * s;
    const done = () => this.t > this.wait;

    switch (this.mode) {
      case "idle":
        this.posture = "stand";
        if (this.away) {
          // Nothing out here to stay for.
          this.start("stroll", 12);
          this.go(this.x < this.middle ? this.spot01(0.12) : this.spot01(0.88), "trot");
        } else if (this.interested && this.t > 0.25) this.start("follow");
        else if (done()) this.improvise();
        break;

      case "stroll":
        this.posture = "stand";
        if (this.interested && this.t > 1 && !this.away) this.start("follow");
        else if (!this.goal || done()) this.start("idle", rand(0.6, 2.2));
        break;

      case "follow": {
        if (!this.interested) {
          this.start("idle", 1);
          break;
        }
        const gap = Math.abs(p.x - this.x);
        const loose = this.goal ? 34 : this.theme.quirk === "cuddle" ? 42 : 62;
        const beside = p.x - Math.sign(p.x - this.x) * 27 * s;
        if (gap > loose * s && Math.abs(this.reach(beside) - this.x) > 9 * s) {
          this.posture = "stand";
          this.go(beside, gap > 230 ? "run" : gap > 95 ? "trot" : "walk");
          this.nextJump = this.time + rand(0.8, 1.6);
          this.t = 0;
          break;
        }
        if (this.goal) break;
        const above = this.ground - p.y;
        if (p.speed > 1300 && p.still < 0.1 && this.t > 0.5) {
          // You're clearly in the mood to play.
          this.excitement = 1;
          this.posture = "bow";
          if (this.time > this.nextJump) {
            this.woof();
            this.nextJump = this.time + 1.6;
          }
        } else if (above > 62 * s && above < 170 && near(p.x, 45) && p.still < 1.2) {
          this.posture = "rear";
          if (this.time > this.nextJump) {
            this.jump(rand(12, 24));
            this.nextJump = this.time + rand(1.2, 2.6);
          }
        } else if (above < -12) {
          // Peering down at the menu.
          this.posture = this.t > 0.9 ? "lie" : "stand";
        } else {
          this.posture = this.t > 1.3 ? "sit" : "stand";
        }
        break;
      }

      case "tease": {
        if (toy.state !== "held") {
          this.start("idle", 0.4);
          break;
        }
        this.excitement = 1;
        const height = (this.ground - toy.y) / s;
        const mouth = this.mouth();
        const beside = toy.x - Math.sign(toy.x - this.x) * 26 * s;
        if (!near(toy.x, this.goal ? 34 : 50) && Math.abs(this.reach(beside, true) - this.x) > 6 * s) {
          this.posture = "stand";
          this.go(beside, near(toy.x, 130) ? "trot" : "run", true);
        } else if (!this.goal && height < 0) {
          // It's under the floor! Dig!
          this.posture = "sniff";
          if (this.time > this.nextJump) {
            this.woof();
            this.floor.ripple(this.mouth().x, 2);
            this.nextJump = this.time + rand(1.2, 2);
          }
        } else if (!this.goal) {
          this.posture = height < 24 ? "bow" : height < 40 ? "stand" : "rear";
          if (this.time > this.nextJump && height > 24) {
            this.jump(clamp(height - 42, 7, 46));
            this.nextJump = this.time + rand(0.7, 1.3);
          } else if (this.time > this.nextJump && height < 24) {
            this.woof();
            this.nextJump = this.time + rand(1.4, 2.2);
          }
        }
        if (Math.hypot(mouth.x - toy.x, mouth.y - toy.y) < 9 * s && height > 0 && this.t > 0.7) this.steal();
        break;
      }

      case "chase": {
        if (toy.state !== "free" || done()) {
          this.start("idle", 1);
          break;
        }
        const mouth = this.mouth();
        const side = Math.sign(toy.x - this.x) || this.face;
        const low = Math.abs(this.ground - toy.y) < 14 * s;
        const sunk = toy.y > this.ground + 4;
        this.posture = "stand";
        if (Math.abs(toy.x - this.x) > 31 * s || Math.sign(toy.vx) === side) {
          this.go(toy.x - side * 27 * s, near(toy.x, 80) && Math.abs(toy.vx) < 60 ? "trot" : "run", true);
        } else if (Math.abs(toy.x - this.x) < 17 * s && Math.abs(toy.vx) < 40 && low) {
          // Standing on top of it: back off for a clean grab.
          const away = this.x > this.middle ? -1 : 1;
          this.go(toy.x + away * 28 * s, "walk", true);
        } else {
          this.goal = null;
          this.face = side as 1 | -1;
          if (low || sunk) this.posture = "sniff";
        }
        const height = (this.ground - toy.y) / s;
        if (!toy.wet && height > 45 && height < 95 && toy.vy > 0 && near(toy.x, 46) && this.time > this.nextJump) {
          this.jump(clamp(height - 48, 6, 40));
          this.nextJump = this.time + 1;
        }
        // Let it finish bursting out of the floor before going for it.
        const ready = !toy.wet || (!sunk && this.time - toy.surfaced > 1.5);
        if (ready && Math.hypot(mouth.x - toy.x, mouth.y - toy.y) < 12 * s) {
          this.grab();
          this.start("carry", 6);
        }
        break;
      }

      case "carry": {
        this.posture = "stand";
        if (this.keepAway) {
          if (!this.goal && this.t < 0.1) this.go(this.x > this.middle ? this.world.left : this.world.right, "run");
          if (!this.goal || this.t > 2.2) this.keepAway = false;
          break;
        }
        const wanted = p.known && p.still < 9;
        const to = wanted ? p.x - Math.sign(p.x - this.x) * 30 * s : this.middle;
        if (this.t > 0.35 && Math.abs(this.reach(to) - this.x) > 12 * s && !done()) this.go(to, Math.abs(to - this.x) > 200 ? "run" : "trot");
        else if (this.t > 0.5 && !this.goal) this.start(wanted ? "offer" : "lie", wanted ? 7 : 5);
        else if (done()) this.start("idle", 1);
        break;
      }

      case "offer":
        // "Throw it again!"
        this.excitement = 1;
        this.posture = this.t < 1.8 ? "bow" : "sit";
        if (this.t > 2.6 && this.time > this.nextJump) {
          this.woof();
          this.nextJump = this.time + rand(2, 3);
        }
        if (done()) this.start("idle", 0.5);
        break;

      case "pet":
        this.enjoy(petted);
        break;

      case "belly":
        this.posture = "back";
        this.excitement = 0.8;
        if (petted && this.stroke > 34) {
          this.stroke = 0;
          this.hearts();
        }
        if (this.sincePet > 2.4) {
          this.start("lie", 1.2);
          this.love = 0.3;
        }
        break;

      case "sit":
      case "lie":
        this.posture = this.mode;
        if (this.interested && this.t > 1.2 && !near(p.x, 60)) this.start("follow");
        else if (done()) this.start("idle", rand(0.4, 1.4));
        break;

      case "sleep":
        this.posture = "sleep";
        if (Math.floor(this.t / 1.7) !== Math.floor((this.t - dt) / 1.7) && this.t > 1.5) {
          const at = this.place(headAnchor(this.body));
          this.particles.push({ x: at.x, y: at.y - 10, vx: 7 * this.face, vy: -13, age: 0, life: 2.2, text: "z", color: "#aeb8d0" });
        }
        // A wave right beside him wakes him up. Creeping past doesn't.
        if ((p.known && p.still < 0.1 && p.speed > 500 && near(p.x, 80) && Math.abs(p.y - this.ground) < 120) || done()) {
          this.start("stretch", 1.7);
        }
        break;

      case "sniff":
        this.posture = "sniff";
        if (!this.goal && this.t % 1.6 < dt && !done()) this.go(this.x + rand(-60, 60), "walk");
        if (done() || (this.interested && p.still < 0.2 && this.t > 1.5)) this.start("idle", 0.5);
        break;

      case "scratch":
        this.posture = "sit";
        if (done()) this.start("shake", 0.6);
        break;

      case "stretch":
        this.posture = "bow";
        if (done()) this.start("idle", 0.4);
        break;

      case "shake":
        this.posture = this.posture === "lie" || this.posture === "sleep" ? "stand" : this.posture;
        if (this.theme.quirk === "soggy" && Math.random() < dt * 60) {
          const from = this.place({ x: rand(-14, 12), y: -32 });
          this.particles.push({ ...from, vx: rand(-90, 90), vy: rand(-90, -20), age: 0, life: 0.6, text: "'", color: "#8ab4ff" });
        }
        if (done()) this.start("idle", 0.4);
        break;

      case "spin":
        this.posture = "stand";
        this.excitement = 1;
        if (this.t % 0.3 < dt) this.jump(4);
        if (done()) this.start("idle", 0.5);
        break;

      case "howl":
        this.posture = "sit";
        if (this.t % 1.1 < dt) this.say("awooo", "#c4a3f5");
        if (done()) this.start("idle", 0.8);
        break;

      case "zoom":
        this.posture = "stand";
        this.excitement = 1;
        if (!this.goal) {
          if (this.laps-- > 0) this.go(this.x > this.middle ? this.world.left : this.world.right, "run");
          else this.start("stretch", 1.2);
        }
        break;

      case "butterfly": {
        this.posture = "stand";
        this.excitement = 0.9;
        if (this.theme.quirk !== "butterfly" || done()) {
          this.start("idle", 0.6);
        } else if (!near(this.fly.x, 34)) {
          this.go(this.fly.x - Math.sign(this.fly.x - this.x) * 22 * s, "trot");
        } else if (this.time > this.nextJump) {
          this.jump(rand(18, 34));
          this.flyScare = 1;
          this.nextJump = this.time + rand(1.2, 2);
        }
        break;
      }

      case "bark":
        this.posture = "stand";
        if (done()) this.start(this.interested ? "follow" : "idle", 0.5);
        break;
    }
  }

  private steal() {
    this.grab();
    this.keepAway = true;
    this.start("carry", 9);
    this.hearts();
  }

  /** Leaning into a good scratch: the longer it lasts, the more he melts. */
  private enjoy(petted: boolean) {
    const p = this.pointer;
    if (petted) {
      const head = this.place(headAnchor(this.body));
      const along = ((p.x - this.x) * this.face) / this.scale;
      this.petSpot = Math.hypot(p.x - head.x, p.y - head.y) < 14 * this.scale ? "head" : along < -7 ? "rump" : "back";
      if (this.stroke > 42) {
        this.stroke = 0;
        if (Math.random() < (this.theme.quirk === "cuddle" ? 1 : 0.6)) this.hearts(this.theme.quirk === "cuddle" ? 2 : 1);
      }
    }
    this.excitement = 0.85;
    if (this.petTime > 7 || (this.love > 0.92 && this.petTime > 3)) this.start("belly");
    else if (this.petTime > 4.2) this.posture = "lie";
    else if (this.petSpot === "rump" && this.petTime > 0.8) this.posture = "bow";
    else if (this.petTime > 1.4) this.posture = "sit";
    else if (this.posture === "sleep") this.posture = "lie";
    if (this.sincePet > 1.8) this.start(this.posture === "lie" ? "lie" : "idle", 1.6);
  }

  // ---- Physics ---------------------------------------------------------------------

  private move(dt: number) {
    const s = this.scale;
    let want = 0;
    if (this.goal) {
      const dx = this.goal.x - this.x;
      if (Math.abs(dx) < 3 * s) this.goal = null;
      else want = Math.sign(dx) * Math.min(this.goal.speed, Math.abs(dx) * 5 + 14 * s);
    }
    // He has to come around before he can push off.
    want *= clamp(Math.cos(this.yaw) * Math.sign(want) * 1.6, 0, 1);
    if (!this.airborne) this.vx = approach(this.vx, want, want ? 7 : 12, dt);
    if (this.goal) this.face = this.goal.x > this.x ? 1 : -1;
    this.x = this.reach(this.x + this.vx * dt, true);

    if (this.airborne) {
      this.lift += this.vy * dt;
      this.vy -= GRAVITY * dt;
      if (this.lift <= 0) {
        this.lift = 0;
        this.vy = 0;
      }
    }

    this.comeAbout(dt);
    this.roll = approach(this.roll, this.mode === "belly" ? 1 : 0, 8, dt);
    const floats = this.theme.quirk === "spooky" && !this.goal && !["chase", "tease", "belly", "pet"].includes(this.mode);
    this.float = approach(this.float, floats ? (7 + Math.sin(this.time * 2) * 3) * s : 0, 3, dt);
  }

  /** Sitting at a slant, half turned toward you, when he has nothing to face. */
  private get presenting() {
    return this.posture === "sit" && this.mode !== "scratch" && this.mode !== "howl" && this.t > 0.5;
  }

  /** Turns his body toward the way he wants to face, always swinging past the viewer. */
  private comeAbout(dt: number) {
    if (this.mode === "spin") {
      this.yaw = (this.yaw + dt * 11) % (Math.PI * 2);
      this.face = Math.cos(this.yaw) >= 0 ? 1 : -1;
      this.turning = true;
      return;
    }
    const slant = this.presenting ? 0.85 : 0;
    let to = this.face > 0 ? slant : Math.PI - slant;
    // Mid-spin with his back to us, the short way round is the other way.
    if (this.yaw > Math.PI + 0.01) to = this.face > 0 ? Math.PI * 2 : Math.PI;
    const left = to - this.yaw;
    const hurry = ["chase", "tease", "carry", "zoom", "butterfly"].includes(this.mode) ? 15 : 9;
    const step = hurry * dt * (0.4 + 0.6 * Math.abs(Math.sin(this.yaw)));
    this.yaw = Math.abs(left) <= step ? to % (Math.PI * 2) : this.yaw + Math.sign(left) * step;
    this.turning = Math.abs(left) > 0.12 && !this.presenting;
  }

  private moveToy(dt: number) {
    const toy = this.toy;
    const r = this.toyRadius;
    const { width, height } = this.world;
    const inset = r + 17 * this.scale;
    const surface = this.ground - r;
    const before = toy.y;
    if (toy.state === "held") {
      toy.spin += (this.pointer.x - toy.x) * 0.03;
      toy.x = clamp(this.pointer.x, inset, width - inset);
      toy.y = clamp(this.pointer.y, r, height - r);
      if (before < this.ground !== toy.y < this.ground) this.floor.splash(toy.x, clamp(this.pointer.speed / 1400, 0.15, 0.7));
      if (toy.y > this.ground + 14 && Math.random() < dt * (2 + this.pointer.speed / 40)) this.floor.bubble(toy.x, toy.y - r);
      return;
    }
    if (toy.state === "mouth") {
      Object.assign(toy, this.mouth());
      return;
    }
    const depth = toy.y - surface;
    if (toy.wet && depth > 0) {
      // Under the floor it's water: the deeper it is, the harder it's pushed up.
      toy.vy += (-Math.min(depth * 62, 1900) - toy.vy * 3.1) * dt;
      toy.vx = toy.vx * Math.exp(-2.2 * dt) + Math.sin(this.time * 7) * 40 * dt;
      if (depth > 16 && Math.random() < dt * 22) this.floor.bubble(toy.x, toy.y + r);
    } else {
      toy.vy += GRAVITY * dt;
    }
    toy.x += toy.vx * dt;
    toy.y += toy.vy * dt;
    toy.spin += (toy.vx * dt) / r;
    if (toy.x < inset || toy.x > width - inset) {
      toy.x = clamp(toy.x, inset, width - inset);
      toy.vx *= -0.6;
    }
    if (toy.wet) {
      if (toy.y > height - r) {
        toy.y = height - r;
        toy.vy = Math.min(toy.vy, 0);
      }
      // Breaking the surface, either way.
      if (before > this.ground && toy.y <= this.ground) {
        const power = clamp(-toy.vy / 520, 0.1, 1);
        if (this.time - toy.surfaced > 2) {
          toy.surfaced = this.time;
          if (power > 0.45 && Math.abs(toy.x - this.x) < 70 * this.scale) this.startle();
        }
        this.floor.splash(toy.x, power);
      }
      else if (before < surface && toy.y >= surface) this.floor.splash(toy.x, clamp(toy.vy / 1100, 0.03, 0.4));
      if (Math.abs(toy.y - surface) < 1.5 && Math.abs(toy.vy) < 16) {
        toy.wet = false;
        toy.y = surface;
        toy.vy = 0;
      }
    } else if (toy.y > surface) {
      toy.y = surface;
      toy.vy = Math.abs(toy.vy) > 45 ? -toy.vy * (this.theme.look.toy === "beachball" ? 0.75 : 0.56) : 0;
      toy.vx *= Math.exp(-2.6 * dt) * (toy.vy ? 0.92 : 1);
      if (Math.abs(toy.vx) < 3) toy.vx = 0;
    }
  }

  // ---- Animation -------------------------------------------------------------------

  /** What he's looking at, or null to look around. */
  private focus(): V | null {
    if (this.mode === "sleep" || this.mode === "howl") return null;
    if (this.mode === "tease" || this.mode === "chase") return this.toy;
    if (this.mode === "butterfly") return this.fly;
    if (this.mode === "offer" && this.t < 0.9) return this.toy;
    if (this.pointer.known && this.pointer.still < 10) return this.pointer;
    return null;
  }

  private animate(dt: number) {
    const s = this.scale;
    const speed = Math.abs(this.vx) / s;
    const { quirk } = this.theme;

    // Body: a gait when moving, otherwise the pose for what he's doing.
    let target: Body = BODIES[this.posture];
    let rate = this.posture === "stand" ? 9 : 7;
    let feetRate = 14;
    if (this.airborne) {
      target = this.posture === "rear" ? BODIES.rear : BODIES.leap;
      rate = 16;
      feetRate = 18;
    } else if (speed > 5 || (this.turning && this.posture !== "bow")) {
      const gait = speed > 125 ? GAITS.run : speed > 46 ? GAITS.trot : GAITS.walk;
      // Turning on the spot still takes a few steps.
      this.phase += (Math.max(speed, this.turning ? 34 : 0) * dt) / cycleLength(gait);
      target = gaitBody(gait, this.phase, quirk === "prance" ? 1.9 : 1);
      if (this.posture === "sniff") {
        target.neck = BODIES.sniff.neck;
        target.shoulder.y = BODIES.sniff.shoulder.y;
      }
      rate = 22;
      feetRate = 45;
    }
    easeBody(this.body, target, 1 - Math.exp(-rate * dt), 1 - Math.exp(-feetRate * dt));

    if (this.mode === "scratch" && this.t > 0.5) {
      this.body.feet[2] = { x: 5 + Math.sin(this.time * 34) * 1.6, y: -21 + Math.cos(this.time * 34) * 3 };
      this.body.flat = 0;
    }
    if (this.mode === "tease" && this.posture === "sniff" && speed < 5) {
      // Paws at the floor, one then the other.
      for (const i of [0, 1] as const) {
        const dig = Math.sin(this.time * 20 + i * Math.PI);
        this.body.feet[i].y = -Math.max(0, dig) * 6;
        this.body.feet[i].x += dig * 0.9;
      }
      if (Math.random() < dt * 7) this.floor.ripple(this.mouth().x, 1.8);
    }
    if (this.mode === "belly" && this.sincePet < 0.4) this.body.feet[2].y += Math.sin(this.time * 30) * 2.2;
    if (this.mode === "pet" && this.sincePet < 0.4 && this.petSpot === "back" && this.posture === "sit") {
      this.body.feet[2].y = -Math.abs(Math.sin(this.time * 26)) * 3.5;
    }

    // Head: tracks whatever has his attention.
    const focus = this.focus();
    const at = this.place(headAnchor(this.body));
    let aim = 0.05;
    if (focus) {
      const dx = (focus.x - at.x) * this.face;
      aim = clamp(Math.atan2(focus.y - at.y, Math.max(dx, 10)), -1.1, 0.95);
      const still = speed < 5 && !this.airborne && this.mode !== "belly" && this.mode !== "pet" && this.mode !== "spin" && !this.turning;
      this.behind = still && dx < -14 * s ? this.behind + dt : 0;
      if (this.behind > 0.3) {
        this.face = -this.face as 1 | -1;
        this.behind = 0;
      }
    } else {
      this.glanceIn -= dt;
      if (this.glanceIn < 0) {
        this.glanceIn = rand(0.8, 2.8);
        this.glance = { x: rand(-1, 1), y: rand(-0.35, 0.3) };
      }
      aim = this.glance.y;
    }
    if (this.posture === "sniff") aim = 0.95 + Math.sin(this.time * 9) * 0.12;
    if (this.mode === "sleep") aim = 0.2;
    if (this.mode === "howl") aim = -1.05;
    if (this.mode === "stretch") aim = -0.35;
    if (this.mode === "scratch") aim = -0.5;
    if (this.mode === "carry") aim = clamp(aim, -0.4, 0.2);
    if (this.mode === "pet") aim = this.petSpot === "head" ? -0.45 + Math.sin(this.time * 5) * 0.12 : -0.2;
    if (this.mode === "belly") aim = 0.2;
    this.head = approach(this.head, aim, this.mode === "sleep" ? 3 : 11, dt);

    // Mood shows in the tail, mouth and ears.
    const resting = this.mode === "sleep" ? 0 : quirk === "sleepy" ? 0.12 : 0.28;
    this.excitement = approach(this.excitement, this.mode === "follow" ? 0.65 : resting, 0.9, dt);
    this.wagPhase += dt * (5 + this.excitement * 17);
    const low = this.posture === "lie" || this.posture === "sleep";
    const carriage = low ? 0.05 : this.posture === "bow" ? 0.75 : this.posture === "sit" ? 0.1 : speed > 125 ? 0.05 : 0.25 + this.excitement * 0.45;
    this.tailAngle = approach(this.tailAngle, carriage, 6, dt);

    this.heat = clamp(this.heat + (speed > 100 ? dt * 0.35 : -dt * 0.09), 0, 1);
    const pants = quirk === "pant" || this.heat > 0.25;
    const canPant = pants && this.mode !== "sleep" && this.mode !== "belly" && this.mode !== "carry" && this.posture !== "sniff";
    this.bark = Math.max(0, this.bark - dt);
    let jaw = canPant ? 0.3 + Math.sin(this.time * 15) * 0.09 : 0.02;
    if (this.bark > 0) jaw = 0.62;
    else if (this.mode === "carry") jaw = 0.3;
    else if (this.mode === "howl") jaw = 0.42;
    else if (this.mode === "stretch" && this.t > 0.5 && this.t < 1.3) jaw = 0.7;
    else if (this.mode === "tease" && this.airborne) jaw = 0.55;
    this.jaw = approach(this.jaw, jaw, 24, dt);
    this.tongue = approach(this.tongue, canPant ? 0.85 + Math.sin(this.time * 15) * 0.15 : 0, 9, dt);

    // Ears are floppy: a loose spring dragged by his movement.
    const shaking = this.mode === "shake" ? Math.sin(this.time * 48) * 1.1 : 0;
    const drag = clamp(speed / 260, 0, 0.7) + clamp(-this.vy / 500, -0.5, 0.9) + Math.sin(this.phase * Math.PI * 4) * clamp(speed / 300, 0, 0.3);
    this.earV += ((drag + shaking - this.ear) * 190 - this.earV * 13) * dt;
    this.ear += this.earV * dt;

    this.blink -= dt;
    if (this.blink < -0.12) this.blink = rand(1.6, 5);

    for (const q of this.particles) {
      q.age += dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.text === "'") q.vy += 320 * dt;
    }
    this.particles = this.particles.filter((q) => q.age < q.life);

    this.flyScare = Math.max(0, this.flyScare - dt * 0.7);
    this.fly = {
      x: this.spot01(0.5 + 0.42 * Math.sin(this.time * 0.37)),
      y: this.ground - (52 + Math.sin(this.time * 1.7) * 12 + this.flyScare * 38) * s,
    };
  }

  update(dt: number) {
    this.time += dt;
    this.pointer.still += dt;
    if (this.pointer.still > 0.08) this.pointer.speed *= Math.exp(-9 * dt);
    this.think(dt);
    this.move(dt);
    this.moveToy(dt);
    this.animate(dt);
    // The floor appears a little ahead of whatever is heading there.
    const s = this.scale;
    this.floor.warm(this.x + this.vx * 0.16, (this.lift > 0 ? 24 : 38) * s, dt);
    if (this.toy.state === "free" && this.toy.y < this.ground) {
      const height = this.ground - this.toy.y;
      if (height < 90) this.floor.warm(this.toy.x + this.toy.vx * 0.05, 26 - height * 0.12, dt);
    }
    this.floor.update(dt);
  }

  // ---- Painting --------------------------------------------------------------------

  private expression(): Expression {
    const { quirk } = this.theme;
    const blissful = (this.mode === "pet" && this.sincePet < 0.8) || this.mode === "belly";
    const body = cloneBody(this.body);
    // The neck follows the head a little, so looking up lifts the whole front.
    if (this.posture !== "sniff" && this.mode !== "sleep" && this.mode !== "belly") body.neck += clamp(this.head, -1, 0.8) * 0.32;
    const wagging = this.excitement * (this.mode === "sleep" ? 0 : 1);
    return {
      body,
      head: this.head,
      jaw: this.jaw,
      tongue: this.tongue,
      eye:
        this.mode === "sleep" || (this.mode === "stretch" && this.t > 0.5) || this.mode === "howl"
          ? "closed"
          : blissful
            ? quirk === "cuddle"
              ? "heart"
              : "happy"
            : this.blink < 0
              ? "closed"
              : "open",
      gaze: { x: clamp(((this.pointer.x - this.x) * this.face) / 120, -1, 1), y: clamp((this.pointer.y - this.ground + 40) / 80, -1, 1) },
      ear: this.ear + (blissful ? 0.35 : 0),
      earUp: quirk === "alert" ? 1 : this.mode === "tease" || this.mode === "offer" || this.mode === "butterfly" ? 0.7 : 0,
      tail: { angle: this.tailAngle, wag: Math.sin(this.wagPhase) * (0.12 + wagging * 0.95), curl: 0.11 },
      breath: Math.sin(this.time * (this.heat > 0.25 ? 9 : 2.2)),
    };
  }

  /** Paints the scene. `ctx` is expected to be scaled to CSS pixels. */
  draw(ctx: CanvasRenderingContext2D) {
    const s = this.scale;
    const { quirk, look } = this.theme;
    const r = this.toyRadius;

    // The dog and toy are drawn small and hard-edged first, so they come out as pixel art.
    const c = this.sprite.getContext("2d", { willReadFrequently: true });
    if (!c) return;
    const stamp = (x: number, y: number, paint: () => void) => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, SPRITE_W, SPRITE_H);
      c.translate(SPRITE_W / 2, SPRITE_H - 12);
      paint();
      const image = c.getImageData(0, 0, SPRITE_W, SPRITE_H);
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 120 ? 255 : 0;
      c.putImageData(image, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.sprite, Math.round(x - SPRITE_W / 2), Math.round(y - SPRITE_H + 12));
    };

    let shiver = 0;
    if (quirk === "shiver" && Math.abs(this.vx) < 5 && this.time % 2.2 < 1.1) shiver = Math.sin(this.time * 70) * 0.8;
    if (this.mode === "shake") shiver = Math.sin(this.time * 48) * 1.3;

    const paintToy = () => stamp(this.toy.x, this.toy.y, () => drawToy(c, look.toy, r, this.toy.spin));
    this.floor.draw(ctx, this.world.line, this.theme.accent);
    const sunk = this.toy.state !== "mouth" && this.toy.y > this.ground + r;
    if (sunk) this.floor.murk(ctx, this.toy.x, this.toy.y, r, this.theme.accent);
    if (this.toy.state === "free") paintToy();

    if (quirk === "spooky" && this.float > 1) {
      ctx.fillStyle = "rgba(142, 91, 217, 0.35)";
      ctx.beginPath();
      ctx.ellipse(this.x, this.ground, 20 * s - this.float * 0.6, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.world.width, this.ground + 1);
    ctx.clip();
    stamp(this.x + shiver, this.ground - this.lift - this.float, () => {
      const profile = isProfile(this.yaw) || this.roll > 0.02;
      const way = Math.cos(this.yaw) >= 0 ? 1 : -1;
      const tumble = Math.cos(Math.PI * this.roll);
      const upright = Math.sign(tumble || 1) * Math.max(0.4, Math.abs(tumble));
      const carrying = this.toy.state === "mouth" ? (k: CanvasRenderingContext2D) => drawToy(k, look.toy, r / s, 0) : undefined;
      let lean = 0;
      if (quirk === "waddle" && Math.abs(this.vx) > 5) lean = Math.sin(this.phase * Math.PI * 2) * 0.07;
      if (this.airborne && this.posture !== "rear") lean = clamp(-this.vy / 1400, -0.25, 0.25);
      c.translate(0, -17 * s * ((1 - upright) / 2));
      if (profile) {
        c.scale(way * s, upright * s);
        c.rotate(lean);
        drawDog(c, this.expression(), look, carrying);
      } else {
        c.scale(s, s);
        c.rotate(lean * Math.cos(this.yaw));
        // His head gets there first.
        const lead = this.turning ? Math.sin(this.yaw) * 0.55 * this.face * -1 : 0;
        drawTurning(c, this.expression(), look, this.yaw, this.yaw + lead, carrying);
      }
    });
    ctx.restore();

    if (this.toy.state === "held") paintToy();

    if (quirk === "butterfly") {
      const flap = Math.abs(Math.sin(this.time * 16));
      ctx.fillStyle = "#ff9ff3";
      for (const side of [-1, 1]) {
        ctx.fillRect(Math.round(this.fly.x + (side < 0 ? -1 - 4 * flap : 1)), Math.round(this.fly.y - 3), Math.ceil(4 * flap), 3);
        ctx.fillRect(Math.round(this.fly.x + (side < 0 ? -1 - 3 * flap : 1)), Math.round(this.fly.y), Math.ceil(3 * flap), 2);
      }
      ctx.fillStyle = "#f5f5f7";
      ctx.fillRect(Math.round(this.fly.x) - 1, Math.round(this.fly.y) - 3, 2, 6);
    }

    ctx.font = 'bold 12px "JetBrains Mono", monospace';
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "center";
    for (const q of this.particles) {
      ctx.globalAlpha = clamp((1 - q.age / q.life) * 2, 0, 1);
      ctx.fillStyle = q.color;
      ctx.fillText(q.text, clamp(q.x, 20, this.world.width - 20), q.y);
    }
    ctx.globalAlpha = 1;
  }
}
