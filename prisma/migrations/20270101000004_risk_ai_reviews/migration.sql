-- CreateTable
CREATE TABLE "risk_ai_reviews" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "diagramId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "riskId" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" TEXT,
    "decisionNote" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "risk_ai_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "risk_ai_reviews_versionId_diagramId_componentId_riskId_crea_idx" ON "risk_ai_reviews"("versionId", "diagramId", "componentId", "riskId", "createdAt");

-- AddForeignKey
ALTER TABLE "risk_ai_reviews" ADD CONSTRAINT "risk_ai_reviews_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "project_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_ai_reviews" ADD CONSTRAINT "risk_ai_reviews_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
