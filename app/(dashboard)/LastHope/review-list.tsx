"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChampionIcon, Panel, ResultPill, SectionTitle } from "@/components/lol";
import { Button } from "@/components/ui/button";
import { REVIEW_TAGS } from "@/lib/last-hope/config";
import { saveGameReview } from "@/app/actions/last-hope";
import { cn } from "@/lib/utils";

export interface ReviewGame {
  participantId: string;
  matchRowId: string;
  win: boolean;
  championId: number;
  championName: string;
  opponent: string | null;
  kda: string;
  when: string;
  laneLine: string | null;
  tags: string[];
  note: string;
}

function ReviewRow({ game }: { game: ReviewGame }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<string[]>(game.tags);
  const [note, setNote] = useState(game.note);
  const [pending, setPending] = useState(false);

  const toggle = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  async function save() {
    setPending(true);
    const r = await saveGameReview(game.participantId, tags, note);
    setPending(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Review saved.");
    setOpen(false);
    router.refresh();
  }

  return (
    <li className="flex flex-col gap-3 border-b border-border px-5 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-3">
        <ChampionIcon championId={game.championId} championName={game.championName} className="size-9" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold">
            {game.championName}
            {game.opponent && <span className="font-normal text-muted-foreground"> vs {game.opponent}</span>}
          </span>
          <span className="text-xs text-faint">
            {game.kda} · {game.when}
            {game.laneLine && ` · ${game.laneLine}`}
          </span>
        </div>
        <ResultPill win={game.win} />
        <div className="flex flex-wrap gap-1">
          {game.tags.map((t) => (
            <span key={t} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted-foreground">
              {t}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="rounded-lg border border-input px-3 py-1.5 text-xs font-medium hover:bg-surface-2"
          aria-expanded={open}
        >
          {game.tags.length || game.note ? "Edit review" : "Review"}
        </button>
      </div>
      {open && (
        <div className="flex flex-col gap-3 rounded-xl bg-surface-2 p-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tags">
            {REVIEW_TAGS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tags.includes(t)}
                onClick={() => toggle(t)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs",
                  tags.includes(t)
                    ? "border-brand bg-brand/15 font-semibold text-brand"
                    : "border-input text-muted-foreground hover:text-foreground"
                )}
              >
                {t}
              </button>
            ))}
          </div>
          <textarea
            aria-label="Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={1000}
            placeholder="One thing to do differently next game"
            className="rounded-lg border border-input bg-card px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <Button type="button" onClick={save} disabled={pending} className="h-9 bg-brand px-4 font-semibold text-[#15181d] hover:bg-brand/90">
              {pending ? "Saving…" : "Save"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-9 px-4">
              Cancel
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function ReviewList({ games }: { games: ReviewGame[] }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? games : games.slice(0, 8);
  return (
    <Panel aria-label="Post-game review" className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-4">
        <SectionTitle>Post-game review</SectionTitle>
        <span className="text-xs text-faint">Tag it right after the game, while it is fresh</span>
      </div>
      {games.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">No games yet.</p>
      ) : (
        <ul>
          {shown.map((g) => (
            <ReviewRow key={g.participantId} game={g} />
          ))}
        </ul>
      )}
      {games.length > 8 && (
        <button
          type="button"
          onClick={() => setShowAll((s) => !s)}
          className="w-full border-t border-border py-3 text-sm text-muted-foreground hover:text-foreground"
        >
          {showAll ? "Show fewer" : `Show all ${games.length}`}
        </button>
      )}
    </Panel>
  );
}
