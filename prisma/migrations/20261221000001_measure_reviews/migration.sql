-- CreateTable
CREATE TABLE "measure_reviews" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "diagramId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "measureId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "basis" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" TEXT,
    "reviewerName" TEXT,
    "reviewerId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,

    CONSTRAINT "measure_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "measure_reviews_projectId_idx" ON "measure_reviews"("projectId");

-- CreateIndex
CREATE INDEX "measure_reviews_diagramId_idx" ON "measure_reviews"("diagramId");

-- CreateIndex
CREATE UNIQUE INDEX "measure_reviews_versionId_diagramId_componentId_measureId_a_key" ON "measure_reviews"("versionId", "diagramId", "componentId", "measureId", "attempt");

-- AddForeignKey
ALTER TABLE "measure_reviews" ADD CONSTRAINT "measure_reviews_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measure_reviews" ADD CONSTRAINT "measure_reviews_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "project_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measure_reviews" ADD CONSTRAINT "measure_reviews_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
