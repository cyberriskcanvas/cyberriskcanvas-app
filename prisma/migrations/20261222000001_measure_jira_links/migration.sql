-- CreateTable
CREATE TABLE "measure_jira_links" (
    "projectId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "diagramId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "measureId" TEXT NOT NULL,
    "jiraOrigin" TEXT NOT NULL,
    "issueKey" TEXT NOT NULL,
    "issueStatus" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" TEXT NOT NULL,

    CONSTRAINT "measure_jira_links_pkey" PRIMARY KEY ("versionId","diagramId","componentId","measureId")
);

-- CreateIndex
CREATE INDEX "measure_jira_links_projectId_idx" ON "measure_jira_links"("projectId");

-- CreateIndex
CREATE INDEX "measure_jira_links_diagramId_idx" ON "measure_jira_links"("diagramId");

-- AddForeignKey
ALTER TABLE "measure_jira_links" ADD CONSTRAINT "measure_jira_links_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measure_jira_links" ADD CONSTRAINT "measure_jira_links_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "project_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measure_jira_links" ADD CONSTRAINT "measure_jira_links_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
