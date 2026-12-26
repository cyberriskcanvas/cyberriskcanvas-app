'use server';

import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { assertProjectAccess, assertProjectWriteAccess } from '@/lib/access';
import { sanitizeCraChecklist, sanitizeCraChecklistEntry, type CraChecklist } from '@/lib/craChecklist';
import { mergeChecklist } from '@/lib/organisation';
import { loadJourneyData, type JourneyLoaded } from '@/lib/journeyData';
import { getOrg } from '@/lib/organisationStore';
import { isCraClass } from '@/data/conformity';
import { CRA_REQUIREMENTS } from '@/data/cra';
import { sanitizeDocData, type DocData } from '@/lib/docData';
import { sanitizeOperatingProfile, type OperatingProfile } from '@/lib/protectionProfile';
import type { ProductFacts } from '@/utils/docGenerators';
import { documentProductFields, productDocuments, resolveDocumentReferences } from '@/lib/releaseDocumentation';
import { normalizeProductFamily, PRODUCT_FAMILY_MAX_LENGTH } from '@/utils/productFamily';

export interface ProductInfo {
  craClass: string | null;
  intendedPurpose: string | null;
  productFamily: string | null;
  supportPeriodEnd: string | null;
  supportPeriodRationale: string | null;
  operatingProfile?: OperatingProfile | null;
}

/** Everything the CRA roadmap needs besides the diagram and the CI runs. */
export async function getJourneyData(projectId: string): Promise<JourneyLoaded> {
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);
  return loadJourneyData(projectId);
}

export async function saveProductInfo(projectId: string, patch: Partial<ProductInfo>): Promise<void> {
  const session = await requireSession();
  await assertProjectWriteAccess(projectId, session.user.id);

  const data: Record<string, unknown> = {};
  if ('craClass' in patch) data.craClass = patch.craClass === null || isCraClass(patch.craClass) ? patch.craClass : undefined;
  if (typeof patch.intendedPurpose === 'string') data.intendedPurpose = patch.intendedPurpose.trim().slice(0, 4000) || null;
  if ('productFamily' in patch) {
    if (patch.productFamily !== null && typeof patch.productFamily !== 'string') throw new Error('Invalid product family');
    const family = patch.productFamily === null ? null : normalizeProductFamily(patch.productFamily);
    if (family && (family.length > PRODUCT_FAMILY_MAX_LENGTH || family.includes('\0'))) throw new Error('Invalid product family');
    data.productFamily = family;
  }
  if (typeof patch.supportPeriodRationale === 'string') data.supportPeriodRationale = patch.supportPeriodRationale.trim().slice(0, 4000) || null;
  if ('supportPeriodEnd' in patch) {
    const d = patch.supportPeriodEnd ? new Date(patch.supportPeriodEnd) : null;
    data.supportPeriodEnd = d && !isNaN(d.getTime()) ? d : null;
    data.supportReminders = {}; // a new end date starts the reminders over
  }
  if ('operatingProfile' in patch) {
    const clean = patch.operatingProfile ? sanitizeOperatingProfile(patch.operatingProfile) : null;
    data.operatingProfile = (clean ?? {}) as object;
  }
  for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
  if (Object.keys(data).length > 0) await prisma.project.update({ where: { id: projectId }, data });
}

/** Sets (entry) or clears (null) the product-level decision for one CRA requirement. */
export async function saveCraChecklistEntry(projectId: string, requirementId: string, entry: unknown): Promise<CraChecklist> {
  const session = await requireSession();
  await assertProjectWriteAccess(projectId, session.user.id);
  if (!CRA_REQUIREMENTS.some((r) => r.id === requirementId)) throw new Error('Unknown requirement');

  // ponytail: read-modify-write of one JSON column; two people editing the same project at the same second can overwrite each other
  const current = await prisma.project.findUnique({ where: { id: projectId }, select: { craChecklist: true } });
  const checklist = sanitizeCraChecklist(current?.craChecklist);
  const clean = entry === null ? null : sanitizeCraChecklistEntry(entry);
  if (clean) checklist[requirementId] = clean;
  else delete checklist[requirementId];
  await prisma.project.update({ where: { id: projectId }, data: { craChecklist: checklist as object } });
  // what the product effectively has: organisation decisions unless the product overrides them
  return mergeChecklist((await getOrg()).craChecklist, checklist);
}

export interface DocContext {
  data: DocData;
  facts: ProductFacts;
  documents: Array<{ id: string; name: string }>;
  operatingProfile: OperatingProfile | null;
}

/** Stored document data plus the product facts the generators combine it with. */
export async function getDocContext(projectId: string): Promise<DocContext> {
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);
  const [project, org, version, documents] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId }, select: { ...documentProductFields, operatingProfile: true } }),
    getOrg(),
    prisma.projectVersion.findFirst({ where: { projectId }, orderBy: { number: 'desc' }, select: { number: true, label: true } }),
    prisma.projectDocument.findMany({ where: { projectId, removedAt: null }, select: { id: true, name: true }, orderBy: { createdAt: 'desc' } }),
  ]);
  if (!project) throw new Error('Project not found');
  const context = productDocuments(project, org, version ? version.label || `Version ${version.number}` : null);
  resolveDocumentReferences(context.data, documents);
  return {
    ...context,
    documents,
    operatingProfile: sanitizeOperatingProfile(project.operatingProfile),
  };
}

export async function saveDocData(projectId: string, input: unknown): Promise<DocData> {
  const session = await requireSession();
  await assertProjectWriteAccess(projectId, session.user.id);
  const data = sanitizeDocData(input);

  // attached documents must belong to this project; the name is taken from the database
  const ids = Object.values(data.annexVII).map((e) => e?.documentId).filter((x): x is string => !!x);
  if (ids.length > 0) {
    const docs = await prisma.projectDocument.findMany({ where: { projectId, id: { in: ids }, removedAt: null }, select: { id: true, name: true } });
    resolveDocumentReferences(data, docs);
  }
  await prisma.project.update({ where: { id: projectId }, data: { docData: data as object } });
  return data;
}
