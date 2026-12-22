-- CreateTable
CREATE TABLE "component_library_entries" (
    "id" TEXT NOT NULL,
    "teamId" TEXT,
    "ownerId" TEXT,
    "name" TEXT NOT NULL,
    "nodeType" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "component_library_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "component_library_versions" (
    "entryId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "component_library_versions_pkey" PRIMARY KEY ("entryId","number")
);

-- CreateIndex
CREATE INDEX "component_library_entries_teamId_updatedAt_idx" ON "component_library_entries"("teamId", "updatedAt");

-- CreateIndex
CREATE INDEX "component_library_entries_ownerId_updatedAt_idx" ON "component_library_entries"("ownerId", "updatedAt");

-- AddForeignKey
ALTER TABLE "component_library_entries" ADD CONSTRAINT "component_library_entries_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_library_entries" ADD CONSTRAINT "component_library_entries_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_library_versions" ADD CONSTRAINT "component_library_versions_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "component_library_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
