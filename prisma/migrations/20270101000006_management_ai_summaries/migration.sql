-- CreateTable
CREATE TABLE "management_ai_summaries" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" TEXT,
    "decisionNote" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "management_ai_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "management_ai_summaries_projectId_createdAt_idx" ON "management_ai_summaries"("projectId", "createdAt");

-- AddForeignKey
ALTER TABLE "management_ai_summaries" ADD CONSTRAINT "management_ai_summaries_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
