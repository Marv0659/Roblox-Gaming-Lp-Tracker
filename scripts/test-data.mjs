// Made-up players, ranks and games for the test database. The same every time, except that
// the dates count back from now, so "this week" and "last 30 days" have something to show.
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PLAYERS = [
  ["Test Alpha", "EMERALD", "II", 40],
  ["Test Bravo", "EMERALD", "III", 85],
  ["Test Charlie", "GOLD", "I", 60],
  ["Test Delta", "SILVER", "IV", 12],
  ["A Very Long Name", "GOLD", "I", 5],
];
const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
const CHAMPIONS = [
  [86, "Garen"], [64, "LeeSin"], [103, "Ahri"], [222, "Jinx"], [412, "Thresh"],
  [122, "Darius"], [254, "Vi"], [238, "Zed"], [51, "Caitlyn"], [89, "Leona"],
];
const GAMES = 24;
// Older flex ranks, so the flex throne has changed hands: [days ago, player, tier, rank, LP].
// Bravo's 32-day silence makes one takeover "by" a date, and Charlie turns up late but on top.
const OLD_FLEX = [
  [90, 0, "PLATINUM", "I", 40], [90, 1, "PLATINUM", "II", 80],
  [78, 1, "PLATINUM", "I", 20], [77.9, 1, "PLATINUM", "I", 65],
  [71, 0, "PLATINUM", "I", 50], [69, 0, "PLATINUM", "I", 90],
  [58, 2, "EMERALD", "IV", 30], [50, 2, "PLATINUM", "I", 70],
  [45.9, 1, "EMERALD", "III", 60], [20, 0, "EMERALD", "III", 40],
];

export async function seed(prisma) {
  const now = Date.now();
  const players = [];
  for (const [i, [gameName]] of PLAYERS.entries()) {
    players.push(
      await prisma.trackedPlayer.create({
        data: {
          id: `test-player-${i + 1}`,
          puuid: `test-puuid-${i + 1}`,
          gameName,
          tagLine: "TEST",
          region: "euw1",
          routingRegion: "europe",
          lastSyncedAt: new Date(now),
        },
      }),
    );
  }

  // Ranks: a little movement every day for 12 days, ending on the rank above.
  for (const [i, [, tier, rank, lp]] of PLAYERS.entries()) {
    for (const queueType of ["RANKED_SOLO_5x5", "RANKED_FLEX_SR"]) {
      for (let day = 12; day >= 0; day--) {
        await prisma.rankSnapshot.create({
          data: {
            trackedPlayerId: players[i].id,
            queueType,
            tier,
            rank,
            leaguePoints: Math.max(0, Math.min(99, lp + (i % 2 ? day * 3 : -day * 3))),
            wins: 60 - day,
            losses: 50 - Math.floor(day / 2),
            createdAt: new Date(now - day * DAY - HOUR),
          },
        });
      }
    }
  }

  for (const [day, i, tier, rank, leaguePoints] of OLD_FLEX) {
    await prisma.rankSnapshot.create({
      data: {
        trackedPlayerId: players[i].id,
        queueType: "RANKED_FLEX_SR",
        tier,
        rank,
        leaguePoints,
        wins: 40 - Math.floor(day / 3),
        losses: 40 - Math.floor(day / 3),
        createdAt: new Date(now - day * DAY),
      },
    });
  }

  // Automatic sync that works, or every page would warn that it has stopped.
  await prisma.syncLog.create({
    data: { trigger: "CRON_STEP", ok: true, playersSynced: 1, startedAt: new Date(now), finishedAt: new Date(now) },
  });

  // Games: two friends in each. The oldest third has no full roster, like real older games.
  for (let g = 0; g < GAMES; g++) {
    const win = g % 3 !== 0;
    const friends = [g % PLAYERS.length, (g + 1) % PLAYERS.length];
    const stats = (slot) => ({
      kills: (g + slot * 3) % 13,
      deaths: (g * 2 + slot) % 9,
      assists: (g + slot * 5) % 17,
      cs: 120 + ((g * 7 + slot * 23) % 110),
      gold: 8000 + ((g * 311 + slot * 907) % 7000),
      damageDealt: 7000 + ((g * 977 + slot * 2911) % 26000),
      visionScore: 10 + ((g + slot * 7) % 40),
    });
    const team = (slot) => (slot < 5 ? 100 : 200);
    await prisma.match.create({
      data: {
        riotMatchId: `TEST_${g + 1}`,
        gameStartAt: new Date(now - g * 11 * HOUR - 2 * HOUR),
        queueId: g % 4 === 0 ? 440 : 420,
        gameDuration: 1500 + ((g * 97) % 900),
        gameVersion: "16.24.1",
        participantPuuids: friends.map((f) => players[f].puuid),
        participants: {
          create: friends.map((f, slot) => ({
            trackedPlayerId: players[f].id,
            championId: CHAMPIONS[slot][0],
            championName: CHAMPIONS[slot][1],
            teamPosition: ROLES[slot],
            teamId: 100,
            win,
            ...stats(slot),
            // Missing on the oldest third too. No deaths means no time dead.
            ...(g < (GAMES * 2) / 3 && {
              extendedStats: true,
              timeSpentDead: stats(slot).deaths * (22 + ((g * 5 + f * 7) % 25)),
            }),
          })),
        },
        ...(g < (GAMES * 2) / 3 && {
          players: {
            create: CHAMPIONS.map(([championId, championName], slot) => ({
              teamId: team(slot),
              championId,
              championName,
              teamPosition: ROLES[slot % 5],
              ...stats(slot),
            })),
          },
          teams: {
            create: [100, 200].map((teamId) => ({
              teamId,
              win: teamId === 100 ? win : !win,
              kills: [0, 1, 2, 3, 4].reduce((n, s) => n + stats(teamId === 100 ? s : s + 5).kills, 0),
              towers: (g + teamId / 100) % 11,
              dragons: g % 4,
              barons: g % 2,
            })),
          },
        }),
      },
    });
  }
}
