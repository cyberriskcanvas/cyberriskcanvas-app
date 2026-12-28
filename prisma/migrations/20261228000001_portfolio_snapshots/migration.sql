-- CreateTable
CREATE TABLE "portfolio_snapshots" (
    "projectId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "critical" INTEGER NOT NULL,
    "overdue" INTEGER NOT NULL,
    "verified" INTEGER NOT NULL,
    "applicable" INTEGER NOT NULL,
    "expiring" INTEGER NOT NULL,
    "docsReady" BOOLEAN NOT NULL,
    "hasSbom" BOOLEAN NOT NULL,

    CONSTRAINT "portfolio_snapshots_pkey" PRIMARY KEY ("projectId","day")
);

-- CreateIndex
CREATE INDEX "portfolio_snapshots_day_idx" ON "portfolio_snapshots"("day");

-- AddForeignKey
ALTER TABLE "portfolio_snapshots" ADD CONSTRAINT "portfolio_snapshots_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
