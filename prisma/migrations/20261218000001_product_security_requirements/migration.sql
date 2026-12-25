-- AlterTable
ALTER TABLE "project_versions" ADD COLUMN     "securityRequirements" JSONB NOT NULL DEFAULT '[]';
