-- CreateTable
CREATE TABLE "release_impacts" (
    "versionId" TEXT NOT NULL,
    "baselineNumber" INTEGER,
    "status" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "reviews" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "release_impacts_pkey" PRIMARY KEY ("versionId")
);

-- AddForeignKey
ALTER TABLE "release_impacts" ADD CONSTRAINT "release_impacts_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "project_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
