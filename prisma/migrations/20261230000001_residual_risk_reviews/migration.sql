-- CreateTable
CREATE TABLE "residual_risk_reviews" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "diagramId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "riskId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "basis" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" TEXT,
    "reviewerId" TEXT,
    "reviewerName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,

    CONSTRAINT "residual_risk_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "residual_risk_reviews_projectId_idx" ON "residual_risk_reviews"("projectId");

-- CreateIndex
CREATE INDEX "residual_risk_reviews_diagramId_idx" ON "residual_risk_reviews"("diagramId");

-- CreateIndex
CREATE UNIQUE INDEX "residual_risk_reviews_versionId_diagramId_componentId_riskI_key" ON "residual_risk_reviews"("versionId", "diagramId", "componentId", "riskId", "attempt");

-- AddForeignKey
ALTER TABLE "residual_risk_reviews" ADD CONSTRAINT "residual_risk_reviews_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residual_risk_reviews" ADD CONSTRAINT "residual_risk_reviews_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "project_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residual_risk_reviews" ADD CONSTRAINT "residual_risk_reviews_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
