-- CreateTable
CREATE TABLE "measure_comments" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "diagramId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "measureId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "measure_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measure_comment_mentions" (
    "commentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "measure_comment_mentions_pkey" PRIMARY KEY ("commentId","userId")
);

-- CreateIndex
CREATE INDEX "measure_comments_versionId_diagramId_componentId_measureId__idx" ON "measure_comments"("versionId", "diagramId", "componentId", "measureId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "measure_comments_projectId_idx" ON "measure_comments"("projectId");

-- CreateIndex
CREATE INDEX "measure_comments_diagramId_idx" ON "measure_comments"("diagramId");

-- CreateIndex
CREATE INDEX "measure_comment_mentions_userId_readAt_idx" ON "measure_comment_mentions"("userId", "readAt");

-- AddForeignKey
ALTER TABLE "measure_comments" ADD CONSTRAINT "measure_comments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measure_comments" ADD CONSTRAINT "measure_comments_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "project_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measure_comments" ADD CONSTRAINT "measure_comments_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measure_comment_mentions" ADD CONSTRAINT "measure_comment_mentions_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "measure_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
