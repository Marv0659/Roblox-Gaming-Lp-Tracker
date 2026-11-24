"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

function subscribe(cb: () => void) {
  const observer = new MutationObserver(cb);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const getSnapshot = () => document.documentElement.classList.contains("dark");
const getServerSnapshot = () => true;

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function set(next: boolean) {
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
  }

  const base = "flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors";
  const on = "bg-sidebar-accent text-sidebar-foreground";
  const off = "text-muted-foreground hover:text-foreground";

  return (
    <div role="group" aria-label="Colour theme" className="flex gap-1 rounded-lg border border-sidebar-border p-1">
      <button type="button" aria-pressed={!dark} onClick={() => set(false)} className={`${base} ${!dark ? on : off}`}>
        <Sun className="size-3.5" aria-hidden /> Light
      </button>
      <button type="button" aria-pressed={dark} onClick={() => set(true)} className={`${base} ${dark ? on : off}`}>
        <Moon className="size-3.5" aria-hidden /> Dark
      </button>
    </div>
  );
}
