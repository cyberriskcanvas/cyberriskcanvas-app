-- CreateTable
CREATE TABLE "requirement_ai_reviews" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" TEXT,
    "decisionNote" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "requirement_ai_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "requirement_ai_reviews_versionId_requirementId_createdAt_idx" ON "requirement_ai_reviews"("versionId", "requirementId", "createdAt");

-- AddForeignKey
ALTER TABLE "requirement_ai_reviews" ADD CONSTRAINT "requirement_ai_reviews_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "project_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
