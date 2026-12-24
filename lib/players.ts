import { prisma } from "@/lib/db";

/** Roster for the Players page: every tracked player with their latest solo queue snapshot. */
export async function getTrackedPlayers() {
  return prisma.trackedPlayer.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      rankSnapshots: {
        where: { queueType: "RANKED_SOLO_5x5" },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
}
