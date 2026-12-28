-- AlterTable
ALTER TABLE "project_versions" ADD COLUMN     "frozenCiTestRuns" JSONB;

-- AlterTable
ALTER TABLE "diagram_versions" ADD COLUMN     "diagramName" TEXT;
