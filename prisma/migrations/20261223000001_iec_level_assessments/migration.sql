-- CreateTable
CREATE TABLE "iec_level_assessments" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "diagramId" TEXT NOT NULL,
    "scopeType" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "achieved" INTEGER,
    "rationale" TEXT,
    "evidenceUrl" TEXT,
    "basis" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "assessorId" TEXT NOT NULL,
    "assessorName" TEXT NOT NULL,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "staleAtFreeze" BOOLEAN,

    CONSTRAINT "iec_level_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "iec_level_assessments_projectId_idx" ON "iec_level_assessments"("projectId");

-- CreateIndex
CREATE INDEX "iec_level_assessments_diagramId_idx" ON "iec_level_assessments"("diagramId");

-- CreateIndex
CREATE UNIQUE INDEX "iec_level_assessments_versionId_diagramId_scopeType_scopeId_key" ON "iec_level_assessments"("versionId", "diagramId", "scopeType", "scopeId", "category");

-- AddForeignKey
ALTER TABLE "iec_level_assessments" ADD CONSTRAINT "iec_level_assessments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iec_level_assessments" ADD CONSTRAINT "iec_level_assessments_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "project_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iec_level_assessments" ADD CONSTRAINT "iec_level_assessments_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
