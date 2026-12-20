import type { Prisma } from '@/generated/prisma/client';
import { sanitizeDocData, type DocData } from './docData';
import type { ProductFacts } from '@/utils/docGenerators';

export const documentProductFields = {
  name: true, description: true, craClass: true, intendedPurpose: true,
  supportPeriodEnd: true, supportPeriodRationale: true, docData: true,
} as const;

export const documentOrganisationFields = { name: true, publisherName: true, contactDetails: true } as const;

export function productDocuments(
  project: Prisma.ProjectGetPayload<{ select: typeof documentProductFields }>,
  org: Prisma.OrganisationGetPayload<{ select: typeof documentOrganisationFields }> | null,
  version: string | null,
) {
  const data = sanitizeDocData(project.docData);
  if (!data.manufacturer.name) data.manufacturer.name = org?.name || org?.publisherName || '';
  const facts: ProductFacts = {
    productName: project.name, version, intendedPurpose: project.intendedPurpose,
    supportPeriodEnd: project.supportPeriodEnd?.toISOString() ?? null, supportPeriodRationale: project.supportPeriodRationale,
    vulnerabilityContact: org?.contactDetails?.trim() || null, craClass: project.craClass,
  };
  return { data, facts };
}

export function resolveDocumentReferences(data: DocData, documents: readonly { id: string; name: string }[]) {
  const names = new Map(documents.map(({ id, name }) => [id, name]));
  for (const entry of Object.values(data.annexVII)) {
    if (!entry.documentId) continue;
    const name = names.get(entry.documentId);
    if (name !== undefined) entry.documentName = name;
    else { delete entry.documentId; delete entry.documentName; }
  }
}

export async function captureReleaseDocumentation(tx: Prisma.TransactionClient, projectId: string, version: string) {
  const [project, org] = await Promise.all([
    tx.project.findUniqueOrThrow({ where: { id: projectId }, select: documentProductFields }),
    tx.organisation.findUnique({ where: { id: 'org' }, select: documentOrganisationFields }),
  ]);
  const { data, facts } = productDocuments(project, org, version);
  const ids = [...new Set(Object.values(data.annexVII).flatMap(({ documentId }) => documentId ? [documentId] : []))];
  const originals = ids.length ? await tx.projectDocument.findMany({
    where: { projectId, id: { in: ids }, removedAt: null }, select: { id: true, name: true, size: true }, orderBy: { id: 'asc' },
  }) : [];
  resolveDocumentReferences(data, originals);
  return { schemaVersion: 1 as const, data, facts, description: project.description, originals };
}

export type ReleaseDocumentation = Awaited<ReturnType<typeof captureReleaseDocumentation>>;
export function readReleaseDocumentation(snapshot: Prisma.JsonValue | undefined): ReleaseDocumentation | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
  const doc = snapshot.craDossier;
  if (!doc || typeof doc !== 'object' || Array.isArray(doc) || doc.schemaVersion !== 1 ||
      !doc.facts || !doc.data || !Array.isArray(doc.originals)) return null;
  // Only the release transaction writes this snapshot. No live defaults are added when it is read.
  return doc as unknown as ReleaseDocumentation;
}

export async function hasReleasedDocument(tx: Pick<Prisma.TransactionClient, 'projectVersion'>, projectId: string, id: string, versionId?: string) {
  return !!await tx.projectVersion.findFirst({
    where: { id: versionId, projectId, status: 'frozen', complianceSnapshot: { path: ['craDossier', 'originals'], array_contains: [{ id }] } },
    select: { id: true },
  });
}
