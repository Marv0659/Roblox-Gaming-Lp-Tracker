import type { Side } from "@/lib/rivals";

/** One colour per player, away from blue and red, which mean win and loss. */
export const SIDE_COLOR: Record<Side, string> = { a: "var(--brand)", b: "var(--pocket)" };

/** The player's mark: a circle or a diamond, so it doesn't rest on colour alone. */
export function SideMark({ side }: { side: Side }) {
  return (
    <span
      aria-hidden
      className={side === "a" ? "size-2.5 shrink-0 rounded-full" : "size-2.5 shrink-0 rotate-45 rounded-[2px]"}
      style={{ background: SIDE_COLOR[side] }}
    />
  );
}
