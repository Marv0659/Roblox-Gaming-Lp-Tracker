"use client";

import { useState, type ComponentType } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ChevronDown, Menu, Swords, Trophy, UserRound } from "lucide-react";
import { Popover } from "radix-ui";
import { cn } from "@/lib/utils";
import { SyncAllButton } from "@/app/(dashboard)/players/sync-all-button";
import { ThemeToggle } from "@/components/theme-toggle";

function StairsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M4 20v-5h5v-5h5V5h6" />
    </svg>
  );
}

/** Main sections. A section with several pages shows them as a second row of tabs. */
const SECTIONS: { label: string; icon: ComponentType<{ className?: string }>; pages: { href: string; label: string }[]; also?: string }[] = [
  {
    label: "Ladder",
    icon: StairsIcon,
    pages: [
      { href: "/dashboard", label: "Ladder" },
      { href: "/throne", label: "Throne" },
    ],
  },
  { label: "Games", icon: Swords, pages: [{ href: "/games", label: "Games" }], also: "/matches" },
  {
    label: "Players",
    icon: UserRound,
    pages: [
      { href: "/players", label: "Everyone" },
      { href: "/duos", label: "Duos" },
      { href: "/rivals", label: "Rivals" },
    ],
  },
  {
    label: "Recap",
    icon: Activity,
    pages: [
      { href: "/session-recap", label: "Tonight" },
      { href: "/recap", label: "This week" },
      { href: "/ranked-wrapped", label: "Ranked Wrapped" },
    ],
  },
  {
    label: "Awards",
    icon: Trophy,
    pages: [
      { href: "/hall-of-fame", label: "Hall of fame" },
      { href: "/hall-of-shame", label: "Hall of shame" },
      { href: "/champion-trust", label: "Champion trust" },
    ],
  },
];

/** Where a section's main link goes: "This week" rather than "Tonight", which is often empty. */
const sectionHref = (s: (typeof SECTIONS)[number]) => (s.label === "Recap" ? "/recap" : s.pages[0].href);

const isUnder = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

const inSection = (pathname: string, s: (typeof SECTIONS)[number]) =>
  s.pages.some((p) => isUnder(pathname, p.href)) || (s.also != null && isUnder(pathname, s.also));

function Logo() {
  return (
    <span className="relative mr-4 pt-1.5 text-[22px] leading-none font-black tracking-[-0.035em]">
      Dethrone
      {/* The same crown as app/icon.svg. */}
      <svg viewBox="0 0 64 64" className="absolute -top-1 -right-4 size-5 rotate-[24deg]" aria-hidden>
        <path d="M8 50L4 18l16 12L32 10l12 20 16-12-4 32a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="var(--tier-gold)" />
        <path d="M17 44h30" stroke="#0b1020" strokeWidth="5" strokeLinecap="round" />
      </svg>
    </span>
  );
}

function AppMenu({ lastSyncLabel, playersLabel }: { lastSyncLabel: string; playersLabel: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const item = "flex min-h-11 items-center rounded-xl px-3 text-[15px] font-semibold hover:bg-surface-2";
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`Menu. ${lastSyncLabel}`}
        className="ml-auto flex size-11 items-center justify-center gap-2.5 rounded-full bg-card text-[15px] font-semibold md:w-auto md:px-4"
      >
        <span className="hidden md:inline">{lastSyncLabel}</span>
        <ChevronDown className="hidden size-4 md:block" aria-hidden />
        <Menu className="size-5 md:hidden" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={16}
          className="z-50 flex w-[min(320px,calc(100vw-32px))] flex-col gap-1 rounded-3xl border border-border bg-popover p-3 text-popover-foreground shadow-xl"
        >
          <p className="px-3 pt-1 pb-2 text-sm text-muted-foreground">
            {lastSyncLabel} · {playersLabel}
          </p>
          <SyncAllButton className="mb-1 h-11 w-full rounded-full border-0 bg-foreground text-background hover:bg-foreground/90 hover:text-background" />
          <Link href="/players#add" onClick={close} className={item}>
            Add a player
          </Link>
          <Link href="/settings" onClick={close} className={item}>
            Settings and sync log
          </Link>
          <div className="mt-1">
            <ThemeToggle />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function AppHeader({ lastSyncLabel, playersLabel }: { lastSyncLabel: string; playersLabel: string }) {
  const pathname = usePathname();
  const section = SECTIONS.find((s) => inSection(pathname, s));
  const tabs = section && section.pages.length > 1 && section.pages.some((p) => p.href === pathname) ? section.pages : null;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6">
      <header className="flex items-center gap-5 pt-4">
        <Link href="/dashboard" className="flex min-h-11 items-center">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden gap-1 rounded-full bg-card p-1 md:flex">
          {SECTIONS.map((s) => {
            const active = s === section;
            return (
              <Link
                key={s.label}
                href={sectionHref(s)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center rounded-full px-4 text-[15px] font-semibold transition-colors",
                  active ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>
        <AppMenu lastSyncLabel={lastSyncLabel} playersLabel={playersLabel} />
      </header>
      {tabs && (
        <nav aria-label={section!.label} className="-mx-4 mt-4 flex gap-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {tabs.map((p) => {
            const active = p.href === pathname;
            return (
              <Link
                key={p.href}
                href={p.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center border-b-2 text-[15px] font-semibold whitespace-nowrap transition-colors",
                  active ? "border-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {p.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

/** Phone-only bottom navigation. */
export function MobileTabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),12px)] z-30 grid grid-cols-5 rounded-[28px] border border-border bg-surface-2 p-1 md:hidden"
    >
      {SECTIONS.map((s) => {
        const active = inSection(pathname, s);
        return (
          <Link
            key={s.label}
            href={sectionHref(s)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-3xl text-xs font-semibold",
              active ? "bg-foreground text-background" : "text-muted-foreground"
            )}
          >
            <s.icon className="size-5" aria-hidden />
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}
