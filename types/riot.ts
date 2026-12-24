/**
 * Riot API response types (subset we use).
 * Extend as needed for new endpoints.
 */

// account-v1: Get account by Riot ID
export interface RiotAccountDto {
  puuid: string;
  gameName: string;
  tagLine: string;
}

// summoner-v4: Get summoner by puuid
export interface SummonerDto {
  id: string;
  accountId: string;
  puuid: string;
  name: string;
  profileIconId: number;
  revisionDate: number;
  summonerLevel: number;
}

// league-v4: League entries (ranked)
export interface LeagueEntryDto {
  leagueId: string;
  summonerId: string;
  summonerName: string;
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  veteran: boolean;
  inactive: boolean;
  freshBlood: boolean;
  hotStreak: boolean;
}

// match-v5: Match response
export interface MatchDto {
  metadata: {
    dataVersion: string;
    matchId: string;
    participants: string[]; // puuids
  };
  info: {
    gameCreation: number;
    gameDuration: number;
    gameEndTimestamp?: number;
    gameId: number;
    gameMode: string;
    gameName: string;
    gameStartTimestamp: number;
    gameType: string;
    gameVersion: string;
    mapId: number;
    participants: ParticipantDto[];
    platformId: string;
    queueId: number;
    teams?: TeamDto[];
  };
}

export interface ParticipantDto {
  puuid: string;
  summonerId?: string;
  championId: number;
  championName: string;
  teamId: number;
  teamPosition: string; // TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY
  individualPosition: string;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  totalMinionsKilled: number;
  neutralMinionsKilled?: number;
  goldEarned: number;
  totalDamageDealtToChampions: number;
  visionScore: number;
  gameEndedInEarlySurrender?: boolean;
  /** 1–10, matches timeline participantId. */
  participantId?: number;
  totalTimeSpentDead?: number;
  damageDealtToBuildings?: number;
  totalDamageTaken?: number;
  visionWardsBoughtInGame?: number;
  item0?: number;
  item1?: number;
  item2?: number;
  item3?: number;
  item4?: number;
  item5?: number;
  item6?: number;
  summoner1Id?: number;
  summoner2Id?: number;
  perks?: {
    styles?: { description?: string; style?: number; selections?: { perk: number }[] }[];
  };
  challenges?: {
    teamDamagePercentage?: number;
    killParticipation?: number;
    goldPerMinute?: number;
    damagePerMinute?: number;
    laneMinionsFirst10Minutes?: number;
    soloKills?: number;
  };
}

// match-v5: Timeline (subset)
export interface TimelineParticipantFrame {
  participantId?: number;
  minionsKilled: number;
  jungleMinionsKilled: number;
  totalGold: number;
  xp: number;
  position?: { x: number; y: number };
}

export interface TimelineEvent {
  type: string;
  timestamp: number;
  participantId?: number;
  killerId?: number;
  victimId?: number;
  itemId?: number;
  position?: { x: number; y: number };
}

export interface TimelineFrame {
  timestamp: number;
  participantFrames: Record<string, TimelineParticipantFrame>;
  events: TimelineEvent[];
}

export interface MatchTimelineDto {
  metadata: { matchId: string; participants: string[] };
  info: {
    frameInterval: number;
    frames: TimelineFrame[];
    participants?: { participantId: number; puuid: string }[];
  };
}

export interface TeamDto {
  teamId: number;
  win: boolean;
  objectives?: Partial<Record<"champion" | "tower" | "dragon" | "baron", { kills: number }>>;
}

// challenges-v1: Player challenge data
export interface ChallengeEntry {
  challengeId: number;
  percentile: number;
  level: string; // NONE, IRON, BRONZE, SILVER, GOLD, PLATINUM, EMERALD, DIAMOND, MASTER, GRANDMASTER, CHALLENGER
  value: number;
  achievedTime?: number;
}

export interface PlayerChallengeDataDto {
  totalPoints: { level: string; current: number; max: number; percentile: number };
  categoryPoints: Record<string, { level: string; current: number; max: number; percentile: number }>;
  challenges: ChallengeEntry[];
  preferences: { bannerAccent?: string; title?: string; challengeIds?: number[] };
}

// Input for adding a player (gameName, tagLine, region)
export interface AddPlayerInput {
  gameName: string;
  tagLine: string;
  region: string; // platform id: na1, euw1, etc.
}
