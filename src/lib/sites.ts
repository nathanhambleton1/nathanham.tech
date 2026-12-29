// Single source of truth for every site hosted under nathanham.tech.
//
// The home screen at "/" lists the "main" group; the header and footer on other
// pages list everything. App.tsx mounts each site at its `path`. To add a new site: add its route in App.tsx and an entry
// here — nothing else needs to know about it.

import type { LucideIcon } from "lucide-react";
import { Briefcase, Beer, Plane, Wallet } from "lucide-react";

export type SiteGroup = "main" | "tools";

export interface Site {
  /** Route the site is mounted at (no trailing slash). */
  path: string;
  name: string;
  icon: LucideIcon;
  group: SiteGroup;
  /** Asks for the password before opening. See UnlockProvider. */
  locked?: boolean;
}

export const SITES: Site[] = [
  {
    path: "/drunk",
    name: "Games",
    icon: Beer,
    group: "main",
  },
  {
    path: "/portfolio",
    name: "Portfolio",
    icon: Briefcase,
    group: "main",
  },
  {
    path: "/travel",
    name: "Travel",
    icon: Plane,
    group: "main",
  },
  {
    path: "/finance",
    name: "Finance",
    icon: Wallet,
    group: "tools",
    locked: true,
  },
];

export const SITE_GROUPS: { key: SiteGroup; label: string }[] = [
  { key: "main", label: "Sites" },
  { key: "tools", label: "Tools" },
];

export const DEFAULT_TITLE = "Nathan Hambleton";

export const SOCIAL_LINKS: { name: string; href: string }[] = [
  { name: "GitHub", href: "https://github.com/nathanhambleton1" },
  { name: "LinkedIn", href: "https://www.linkedin.com/in/nathanhambleton/" },
  { name: "TikTok", href: "https://www.tiktok.com/@nathan_ham" },
];
