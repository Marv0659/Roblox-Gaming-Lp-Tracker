-- AlterTable
ALTER TABLE "MatchParticipant" ADD COLUMN     "allySupportChampionName" TEXT,
ADD COLUMN     "buildingDamage" INTEGER,
ADD COLUMN     "controlWards" INTEGER,
ADD COLUMN     "damagePerMin" DOUBLE PRECISION,
ADD COLUMN     "damageShare" DOUBLE PRECISION,
ADD COLUMN     "damageTaken" INTEGER,
ADD COLUMN     "enemySupportChampionName" TEXT,
ADD COLUMN     "extendedStats" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "goldPerMin" DOUBLE PRECISION,
ADD COLUMN     "items" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "keystoneId" INTEGER,
ADD COLUMN     "killParticipation" DOUBLE PRECISION,
ADD COLUMN     "laneCsAt10" INTEGER,
ADD COLUMN     "opponentChampionId" INTEGER,
ADD COLUMN     "opponentChampionName" TEXT,
ADD COLUMN     "soloKills" INTEGER,
ADD COLUMN     "summonerSpells" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "timeSpentDead" INTEGER;

-- CreateTable
CREATE TABLE "LaningStats" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "participantId" TEXT NOT NULL,
    "csAt10" INTEGER NOT NULL,
    "csAt15" INTEGER NOT NULL,
    "goldAt15" INTEGER NOT NULL,
    "xpAt15" INTEGER NOT NULL,
    "csDiffAt15" INTEGER,
    "goldDiffAt15" INTEGER,
    "xpDiffAt15" INTEGER,
    "deathsBefore15" INTEGER NOT NULL DEFAULT 0,
    "earlyDeaths" JSONB NOT NULL DEFAULT '[]',
    "firstItemAt" INTEGER,
    "firstItemId" INTEGER,

    CONSTRAINT "LaningStats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LastHopeGoal" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metric" TEXT NOT NULL,
    "comparator" TEXT NOT NULL,
    "target" DOUBLE PRECISION NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "LastHopeGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameReview" (
    "id" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "participantId" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "note" TEXT,

    CONSTRAINT "GameReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LaningStats_participantId_key" ON "LaningStats"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "GameReview_participantId_key" ON "GameReview"("participantId");

-- AddForeignKey
ALTER TABLE "LaningStats" ADD CONSTRAINT "LaningStats_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "MatchParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameReview" ADD CONSTRAINT "GameReview_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "MatchParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

