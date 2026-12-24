/** Address of a match-up. Apart from lib/rivals.ts, which can't be loaded in the browser. */
export function rivalsHref({ a, b, flex }: { a?: string; b?: string; flex?: boolean }): string {
  const sp = new URLSearchParams();
  if (a) sp.set("a", a);
  if (b) sp.set("b", b);
  if (a || b || flex) sp.set("queue", flex ? "flex" : "solo");
  const qs = sp.toString();
  return qs ? `/rivals?${qs}` : "/rivals";
}
