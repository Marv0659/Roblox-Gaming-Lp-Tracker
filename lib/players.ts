import { prisma } from "@/lib/db";
import { SOLO_QUEUE } from "@/lib/league";

/** Roster for the Players page: every tracked player with their latest solo queue snapshot. */
export async function getTrackedPlayers() {
  return prisma.trackedPlayer.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      rankSnapshots: {
        where: { queueType: SOLO_QUEUE },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
}
