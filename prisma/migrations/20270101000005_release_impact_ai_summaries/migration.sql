-- CreateTable
CREATE TABLE "release_impact_ai_summaries" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" TEXT,
    "decisionNote" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "release_impact_ai_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "release_impact_ai_summaries_versionId_createdAt_idx" ON "release_impact_ai_summaries"("versionId", "createdAt");

-- AddForeignKey
ALTER TABLE "release_impact_ai_summaries" ADD CONSTRAINT "release_impact_ai_summaries_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "release_impacts"("versionId") ON DELETE CASCADE ON UPDATE CASCADE;
