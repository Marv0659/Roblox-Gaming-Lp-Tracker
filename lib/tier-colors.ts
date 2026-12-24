/** Tailwind text color class for ranked tier (leaderboard, profile, etc.). */
export function tierColor(tier: string): string {
  const colors: Record<string, string> = {
    IRON: "text-tier-iron",
    BRONZE: "text-tier-bronze",
    SILVER: "text-tier-silver",
    GOLD: "text-tier-gold",
    PLATINUM: "text-tier-platinum",
    EMERALD: "text-tier-emerald",
    DIAMOND: "text-tier-diamond",
    MASTER: "text-tier-master",
    GRANDMASTER: "text-tier-grandmaster",
    CHALLENGER: "text-tier-challenger",
  };
  return colors[tier] ?? "text-muted-foreground";
}

/** Tailwind bg color class (semi-transparent) used for decorative glow blobs per tier. */
export function tierGlowClass(tier: string): string {
  const glows: Record<string, string> = {
    IRON: "bg-zinc-500/10",
    BRONZE: "bg-amber-700/10",
    SILVER: "bg-zinc-300/10",
    GOLD: "bg-yellow-500/10",
    PLATINUM: "bg-sky-400/10",
    EMERALD: "bg-emerald-500/10",
    DIAMOND: "bg-cyan-400/10",
    MASTER: "bg-purple-400/15",
    GRANDMASTER: "bg-red-400/15",
    CHALLENGER: "bg-amber-400/20",
  };
  return glows[tier] ?? "";
}

/** Text on a solid tier colour, in both light and dark mode. */
export const TIER_INK = "#0b1020";

const TIER_HEX: Record<string, string> = {
  IRON: "#a3a3a3",
  BRONZE: "#cf8f66",
  SILVER: "#a9b6cf",
  GOLD: "#f2c34f",
  PLATINUM: "#52c9c4",
  EMERALD: "#4fd394",
  DIAMOND: "#8ea6ff",
  MASTER: "#c792ff",
  GRANDMASTER: "#ff8a8a",
  CHALLENGER: "#ffd98a",
};

/** Solid tier colour (bars, chart lines). */
export function tierHex(tier: string): string {
  return TIER_HEX[tier] ?? "#7d8590";
}
