-- CreateTable
CREATE TABLE "disclosure_cases" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "reporter" TEXT NOT NULL,
    "affectedVersions" TEXT NOT NULL DEFAULT '',
    "ownerId" TEXT,
    "dueAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "disclosure_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disclosure_events" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "lessons" TEXT,
    "author" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disclosure_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "disclosure_cases_projectId_receivedAt_idx" ON "disclosure_cases"("projectId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "disclosure_events_caseId_sequence_key" ON "disclosure_events"("caseId", "sequence");

-- AddForeignKey
ALTER TABLE "disclosure_cases" ADD CONSTRAINT "disclosure_cases_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_events" ADD CONSTRAINT "disclosure_events_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "disclosure_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
