"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChampionIcon, Panel, ResultPill, SectionTitle } from "@/components/lol";
import { Button } from "@/components/ui/button";
import { REVIEW_TAG_GROUPS, tagTone, type TagTone } from "@/lib/last-hope/config";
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
  score: { overall: number; grade: string; lane: number | null; fights: number | null; farm: number | null };
}

export function gradeTone(grade: string): string {
  return grade === "S" || grade === "A" ? "bg-win-soft text-win" : grade === "B" ? "bg-brand/15 text-brand" : "bg-loss-soft text-loss";
}

function ScoreBadge({ score }: { score: ReviewGame["score"] }) {
  const part = (label: string, v: number | null) => `${label} ${v == null ? "—" : Math.round(v)}`;
  return (
    <span
      className={cn("inline-flex shrink-0 items-baseline gap-1 rounded-md px-2 py-0.5 tabular-nums", gradeTone(score.grade))}
      title={`Performance score · ${part("Lane", score.lane)} · ${part("Fights", score.fights)} · ${part("Farm & vision", score.farm)}`}
    >
      <span className="text-sm font-bold">{Math.round(score.overall)}</span>
      <span className="text-[11px] font-bold">{score.grade}</span>
    </span>
  );
}

const TONE_CHIP: Record<TagTone, { idle: string; on: string; saved: string }> = {
  negative: {
    idle: "border-input text-muted-foreground hover:text-foreground",
    on: "border-loss-solid bg-loss-soft font-semibold text-loss",
    saved: "bg-loss-soft text-loss",
  },
  positive: {
    idle: "border-input text-muted-foreground hover:text-foreground",
    on: "border-win-solid bg-win-soft font-semibold text-win",
    saved: "bg-win-soft text-win",
  },
  neutral: {
    idle: "border-input text-muted-foreground hover:text-foreground",
    on: "border-brand bg-brand/15 font-semibold text-brand",
    saved: "bg-surface-2 text-muted-foreground",
  },
};

export function TagChip({ tag }: { tag: string }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", TONE_CHIP[tagTone(tag)].saved)}>{tag}</span>
  );
}

function ReviewRow({ game }: { game: ReviewGame }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<string[]>(game.tags);
  const [note, setNote] = useState(game.note);
  const [pending, setPending] = useState(false);
  const reviewed = game.tags.length > 0 || !!game.note;

  const toggle = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  function startEdit() {
    setTags(game.tags);
    setNote(game.note);
    setOpen(true);
  }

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
    <li className="flex flex-col gap-2 border-b border-border px-5 py-3 last:border-b-0">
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
        <ScoreBadge score={game.score} />
        <ResultPill win={game.win} />
        <button
          type="button"
          onClick={() => (open ? setOpen(false) : startEdit())}
          className={cn(
            "rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-surface-2",
            reviewed ? "border-input" : "border-brand text-brand"
          )}
          aria-expanded={open}
        >
          {reviewed ? "Edit review" : "Review"}
        </button>
      </div>

      {reviewed && !open && (
        <div className="flex flex-col gap-1.5 pl-12">
          {game.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {game.tags.map((t) => (
                <TagChip key={t} tag={t} />
              ))}
            </div>
          )}
          {game.note && <p className="border-l-2 border-brand/60 pl-2.5 text-sm text-foreground/90">{game.note}</p>}
        </div>
      )}

      {open && (
        <div className="flex flex-col gap-3 rounded-xl bg-surface-2 p-4">
          {REVIEW_TAG_GROUPS.map((group) => (
            <div key={group.tone} className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-faint">{group.label}</span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={group.label}>
                {group.tags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={tags.includes(t)}
                    onClick={() => toggle(t)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs",
                      tags.includes(t) ? TONE_CHIP[group.tone].on : TONE_CHIP[group.tone].idle
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <textarea
            aria-label="Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={1000}
            placeholder="One thing to do differently (or keep doing) next game"
            className="rounded-lg border border-input bg-card px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <Button
              type="button"
              onClick={save}
              disabled={pending}
              className="h-9 bg-brand px-4 font-semibold text-[#15181d] hover:bg-brand/90"
            >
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

type Filter = "all" | "todo" | "done";

export function ReviewList({ games }: { games: ReviewGame[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [showAll, setShowAll] = useState(false);
  const isReviewed = (g: ReviewGame) => g.tags.length > 0 || !!g.note;
  const filtered = games.filter((g) => (filter === "todo" ? !isReviewed(g) : filter === "done" ? isReviewed(g) : true));
  const shown = showAll ? filtered : filtered.slice(0, 8);
  const reviewedCount = games.filter(isReviewed).length;

  return (
    <Panel aria-label="Post-game review" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex flex-col gap-0.5">
          <SectionTitle>Post-game review</SectionTitle>
          <span className="text-xs text-faint">
            {reviewedCount} of {games.length} recent games reviewed · tag it while it is fresh
          </span>
        </div>
        <div role="group" aria-label="Review filter" className="flex gap-1 text-[13px]">
          {(
            [
              ["all", "All"],
              ["todo", "Not reviewed"],
              ["done", "Reviewed"],
            ] as const
          ).map(([f, label]) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-md px-2.5 py-1",
                filter === f ? "bg-foreground font-semibold text-background" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {filtered.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">
          {filter === "done" ? "No reviewed games yet." : filter === "todo" ? "Everything is reviewed. Nice." : "No games yet."}
        </p>
      ) : (
        <ul>
          {shown.map((g) => (
            <ReviewRow key={g.participantId} game={g} />
          ))}
        </ul>
      )}
      {filtered.length > 8 && (
        <button
          type="button"
          onClick={() => setShowAll((s) => !s)}
          className="w-full border-t border-border py-3 text-sm text-muted-foreground hover:text-foreground"
        >
          {showAll ? "Show fewer" : `Show all ${filtered.length}`}
        </button>
      )}
    </Panel>
  );
}
