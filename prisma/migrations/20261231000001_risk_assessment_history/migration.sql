-- CreateTable
CREATE TABLE "risk_assessment_history" (
    "sequence" BIGSERIAL NOT NULL,
    "eventId" TEXT NOT NULL,
    "diagramId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "riskId" TEXT NOT NULL,
    "componentName" TEXT NOT NULL,
    "riskName" TEXT NOT NULL,
    "versionNumber" INTEGER,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "before" JSONB,
    "after" JSONB,

    CONSTRAINT "risk_assessment_history_pkey" PRIMARY KEY ("sequence")
);

-- CreateIndex
CREATE UNIQUE INDEX "risk_assessment_history_eventId_key" ON "risk_assessment_history"("eventId");

-- CreateIndex
CREATE INDEX "risk_assessment_history_diagramId_sequence_idx" ON "risk_assessment_history"("diagramId", "sequence");

-- CreateIndex
CREATE INDEX "risk_assessment_history_diagramId_componentId_riskId_sequen_idx" ON "risk_assessment_history"("diagramId", "componentId", "riskId", "sequence");

-- AddForeignKey
ALTER TABLE "risk_assessment_history" ADD CONSTRAINT "risk_assessment_history_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
