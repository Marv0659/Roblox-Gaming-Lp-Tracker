import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Formatting must give identical output on the server (Vercel, UTC) and in the browser,
 * or React hydration fails. So every formatter pins both the locale and the time zone.
 */
export const APP_LOCALE = "en-GB"
export const APP_TIME_ZONE = process.env.NEXT_PUBLIC_APP_TIME_ZONE ?? "Europe/Copenhagen"

const numberFormat = new Intl.NumberFormat(APP_LOCALE)
const dateParts = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function toDate(date: Date | string): Date {
  return typeof date === "string" ? new Date(date) : date
}

function parts(date: Date | string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of dateParts.formatToParts(toDate(date))) out[p.type] = p.value
  return out
}

/** Hour of day (0–23) in the app time zone. */
export function appHour(date: Date): number {
  return Number(parts(date).hour)
}

/** App time zone offset from UTC at a given instant, in ms. */
function appOffsetMs(at: number): number {
  const p = parts(new Date(at))
  const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute))
  return local - Math.floor(at / 60_000) * 60_000
}

/** Midnight (app time zone) at the start of the day `date` falls on. */
export function startOfAppDay(date: Date): Date {
  const p = parts(date)
  const midnight = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day))
  // Second pass: the offset at midnight can differ from the first guess on DST days.
  const guess = midnight - appOffsetMs(midnight)
  return new Date(midnight - appOffsetMs(guess))
}

/** 18876 → "18,876" */
export function formatNumber(value: number): string {
  return numberFormat.format(value)
}

/** Format as dd-mm-yyyy. */
export function formatDate(date: Date | string): string {
  const p = parts(date)
  return `${p.day}-${p.month}-${p.year}`
}

/** Format as dd-mm-yyyy, hh:mm. */
export function formatDateTime(date: Date | string): string {
  const p = parts(date)
  return `${p.day}-${p.month}-${p.year}, ${p.hour}:${p.minute}`
}

/** Format as hh:mm. */
export function formatTime(date: Date | string): string {
  const p = parts(date)
  return `${p.hour}:${p.minute}`
}

/** Format as "6 Oct" (fixed month names; ICU versions disagree on "Sep" vs "Sept"). */
export function formatShortDate(date: Date | string): string {
  const p = parts(date)
  return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]}`
}

const LONG_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

/** "Today", "Yesterday", "21 December", or "21 December 2025" for another year. */
export function formatLongDay(date: Date, now: Date = new Date()): string {
  if (formatDate(date) === formatDate(now)) return "Today"
  if (formatDate(date) === formatDate(new Date(startOfAppDay(now).getTime() - 60_000))) return "Yesterday"
  const p = parts(date)
  const day = `${Number(p.day)} ${LONG_MONTHS[Number(p.month) - 1]}`
  return p.year === parts(now).year ? day : `${day} ${p.year}`
}
