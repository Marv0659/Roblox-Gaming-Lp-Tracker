/** Riot's internal champion names that don't become readable by adding spaces. */
const SPECIAL: Record<string, string> = {
  AurelionSol: "Aurelion Sol",
  Belveth: "Bel'Veth",
  Chogath: "Cho'Gath",
  DrMundo: "Dr. Mundo",
  FiddleSticks: "Fiddlesticks",
  Kaisa: "Kai'Sa",
  Khazix: "Kha'Zix",
  KogMaw: "Kog'Maw",
  KSante: "K'Sante",
  Leblanc: "LeBlanc",
  MonkeyKing: "Wukong",
  Nunu: "Nunu & Willump",
  RekSai: "Rek'Sai",
  Renata: "Renata Glasc",
  Velkoz: "Vel'Koz",
};

/** "MonkeyKing" → "Wukong", "LeeSin" → "Lee Sin", "JarvanIV" → "Jarvan IV". */
export function championLabel(name: string | null | undefined): string {
  if (!name) return "Unknown";
  return SPECIAL[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2");
}
