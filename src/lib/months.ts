// Monthly themes for the landing page: how the dog looks and behaves, an accent
// color and what drifts through the background. The visitor's own clock picks the
// month. Preview any month with ?month=1 to ?month=12.

import type { Coat } from "@/mascot/draw";

export type Motion = "fall" | "rain" | "rise" | "twinkle" | "meteors" | "fly" | "fireworks";

/** What the dog likes to do that month when left alone. See src/mascot/brain.ts. */
export type Quirk =
  | "shiver"
  | "cuddle"
  | "jig"
  | "soggy"
  | "butterfly"
  | "pant"
  | "zoomies"
  | "sleepy"
  | "alert"
  | "spooky"
  | "waddle"
  | "prance";

/** Coat, clothes and toy. Drawn in src/mascot/draw.ts. */
export interface DogLook {
  coat?: Partial<Coat>;
  ear?: string;
  nose?: string;
  eyeGlow?: string;
  hat?: "beanie" | "leprechaun" | "sou'wester" | "flowers" | "uncle-sam" | "ranger" | "cap" | "leaves" | "witch" | "santa";
  glasses?: "sun";
  /** Replaces the plain collar. */
  neck?: "scarf" | "bow" | "bandana" | "turtleneck";
  neckColor?: string;
  raincoat?: boolean;
  sweater?: boolean;
  backpack?: boolean;
  fangs?: boolean;
  blush?: boolean;
  snow?: boolean;
  /** Extra belly. */
  round?: number;
  toy: "snowball" | "heart" | "coin" | "tennis" | "beachball" | "baseball" | "stick" | "football" | "drumstick" | "pumpkin" | "ornament";
}

export interface MonthTheme {
  name: string;
  /** Describes the dog's outfit to screen readers. */
  outfit: string;
  /** Used for the selected link. Must stay readable behind black text. */
  accent: string;
  quirk: Quirk;
  look: DogLook;
  backdrop: { motion: Motion; glyphs: string[]; colors: string[] };
}

export const MONTHS: MonthTheme[] = [
  {
    name: "January",
    outfit: "a beanie and scarf, dusted with snow",
    accent: "#9bd8ff",
    // Shivers when he stops moving.
    quirk: "shiver",
    look: { hat: "beanie", neck: "scarf", snow: true, nose: "#4a5f8f", toy: "snowball" },
    backdrop: { motion: "fall", glyphs: ["*", ".", "+", "."], colors: ["#ffffff", "#9bd8ff"] },
  },
  {
    name: "February",
    outfit: "a red bow tie",
    accent: "#ff7a9c",
    // Wants to be next to the pointer, and gives extra hearts.
    quirk: "cuddle",
    look: { neck: "bow", blush: true, toy: "heart" },
    backdrop: { motion: "rise", glyphs: ["<3", "<3", "."], colors: ["#ff4d79", "#ffb3c6"] },
  },
  {
    name: "March",
    outfit: "a leprechaun hat",
    accent: "#5ee08a",
    // Spins and dances.
    quirk: "jig",
    look: { hat: "leprechaun", neck: "bandana", neckColor: "#1f8f43", ear: "#5f8f3a", toy: "coin" },
    backdrop: { motion: "fall", glyphs: ["%", "&", "."], colors: ["#34c759", "#ffd60a"] },
  },
  {
    name: "April",
    outfit: "a yellow raincoat and hat, soaking wet",
    accent: "#8ab4ff",
    // Keeps shaking off the rain.
    quirk: "soggy",
    look: {
      hat: "sou'wester",
      raincoat: true,
      coat: { base: "#a8702f", light: "#c48e4c", cream: "#dcbd8c", dark: "#75481c", far: "#6a4119", ear: "#85521f" },
      toy: "tennis",
    },
    backdrop: { motion: "rain", glyphs: ["|", "|", "'"], colors: ["#5b8def", "#8ab4ff"] },
  },
  {
    name: "May",
    outfit: "a flower crown",
    accent: "#ff9ff3",
    // Chases a butterfly.
    quirk: "butterfly",
    look: { hat: "flowers", neckColor: "#d65db1", toy: "tennis" },
    backdrop: { motion: "fall", glyphs: ["'", ",", "o", "."], colors: ["#ff9ff3", "#ffffff", "#ffd60a"] },
  },
  {
    name: "June",
    outfit: "sunglasses",
    accent: "#ffd60a",
    // Pants in the heat and flops down a lot.
    quirk: "pant",
    look: {
      glasses: "sun",
      neck: "bandana",
      neckColor: "#22a6b3",
      coat: { base: "#dba04f", light: "#f4c67d", cream: "#fde9c4", dark: "#a86d2e" },
      toy: "beachball",
    },
    backdrop: { motion: "twinkle", glyphs: ["+", ".", "*"], colors: ["#ffd60a", "#ff9f43"] },
  },
  {
    name: "July",
    outfit: "a stars-and-stripes top hat",
    accent: "#ff6b61",
    // Gets the zoomies.
    quirk: "zoomies",
    look: { hat: "uncle-sam", neck: "bandana", neckColor: "#2f5fd0", toy: "baseball" },
    backdrop: { motion: "fireworks", glyphs: ["*", "+", "."], colors: ["#ff453a", "#ffffff", "#5b8def"] },
  },
  {
    name: "August",
    outfit: "a ranger hat",
    accent: "#ffb340",
    // Naps whenever he gets the chance.
    quirk: "sleepy",
    look: { hat: "ranger", neck: "bandana", neckColor: "#d9541e", toy: "stick" },
    backdrop: { motion: "meteors", glyphs: [".", ".", "+"], colors: ["#ffffff", "#ffe8b0"] },
  },
  {
    name: "September",
    outfit: "a red ball cap and a school backpack",
    accent: "#f0a04b",
    // Ears up, sniffing everything out.
    quirk: "alert",
    look: { hat: "cap", backpack: true, neckColor: "#f2b134", toy: "football" },
    backdrop: { motion: "fall", glyphs: ["&", "%", ","], colors: ["#e8833a", "#ffcc4d", "#7fb069"] },
  },
  {
    name: "October",
    outfit: "a witch hat, with fangs and glowing eyes",
    accent: "#ff9f43",
    // Floats, and howls at the moon.
    quirk: "spooky",
    look: { hat: "witch", fangs: true, eyeGlow: "#ffe14d", ear: "#6a4a8f", neckColor: "#5b34a0", toy: "pumpkin" },
    backdrop: { motion: "fly", glyphs: ["^v^", "-v-"], colors: ["#a970ff", "#8e8e93"] },
  },
  {
    name: "November",
    outfit: "a knitted autumn sweater and a crown of leaves, round from dinner",
    accent: "#ff9d5c",
    // Slow and waddling after dinner.
    quirk: "waddle",
    look: { hat: "leaves", sweater: true, neck: "turtleneck", round: 2.6, toy: "drumstick" },
    backdrop: { motion: "fall", glyphs: ["&", "%", "~"], colors: ["#ff6b35", "#b9774a", "#ffcc4d"] },
  },
  {
    name: "December",
    outfit: "a Santa hat, with a glowing red nose",
    accent: "#ff7b72",
    // Prances with high steps.
    quirk: "prance",
    look: { hat: "santa", neckColor: "#1f8f43", nose: "#ff3b30", toy: "ornament" },
    backdrop: { motion: "fall", glyphs: ["*", ".", "."], colors: ["#ffffff", "#d6ecff"] },
  },
];

/** Index into MONTHS for today, or for the ?month= preview. */
export const currentMonthIndex = (): number => {
  const preview = Number(new URLSearchParams(window.location.search).get("month"));
  return MONTHS[preview - 1] ? preview - 1 : new Date().getMonth();
};
