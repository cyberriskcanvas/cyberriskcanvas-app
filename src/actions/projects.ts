'use server';

import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { assertProjectAccess, assertProjectWriteAccess, isReviewTeamMember } from '@/lib/access';
import { sanitizeOperatingProfile, type OperatingProfile } from '@/lib/protectionProfile';
import { revalidatePath } from 'next/cache';
import type { DiagramNode, DiagramEdge } from '@/types';

// ─── Starter diagram shown to new users on their first project ───────────────

const STARTER_NODES: DiagramNode[] = [
  {
    id: 'ex-boundary',
    type: 'boundary',
    position: { x: 40, y: 40 },
    style: { width: 540, height: 310 },
    zIndex: -1,
    data: {
      label: 'In-Vehicle Network (CAN Bus)',
      boundaryType: 'network-segment',
      description: 'Trusted internal vehicle network',
    },
  },
  {
    id: 'ex-gateway',
    type: 'hardware',
    position: { x: 100, y: 170 },
    data: {
      label: 'Gateway ECU',
      componentType: 'gateway',
      description: 'Central gateway connecting internal CAN bus to external networks. Click me to explore assessment fields.',
    },
  },
  {
    id: 'ex-ecu',
    type: 'hardware',
    position: { x: 360, y: 170 },
    data: {
      label: 'Engine ECU',
      componentType: 'ecu',
      description: 'Controls engine parameters and reports diagnostics.',
    },
  },
  {
    id: 'ex-telematics',
    type: 'hardware',
    position: { x: 700, y: 170 },
    data: {
      label: 'Telematics Unit',
      componentType: 'telematics',
      description: 'Connects the vehicle to external cloud services. Represents an attack surface across the trust boundary.',
    },
  },
];

const STARTER_EDGES: DiagramEdge[] = [
  { id: 'ex-edge-1', source: 'ex-gateway', target: 'ex-ecu' },
  { id: 'ex-edge-2', source: 'ex-gateway', target: 'ex-telematics' },
];

// ─── Visibility helper ────────────────────────────────────────────────────────

/** Returns the project IDs visible to this user, or null when all projects are visible (review-team members). */
export async function visibleProjectIds(userId: string): Promise<string[] | null> {
  // Review-team members see all projects
  if (await isReviewTeamMember(userId)) return null; // null = no filter = all projects

  // Product-team members see only projects belonging to their teams
  const memberships = await prisma.teamMember.findMany({
    where: { userId },
    select: { teamId: true },
  });
  const teamIds = memberships.map((m) => m.teamId);

  const projects = await prisma.project.findMany({
    where: { OR: [{ teamId: { in: teamIds } }, { ownerId: userId, teamId: null }] },
    select: { id: true },
  });
  return projects.map((p) => p.id);
}

// ─── Actions ──────────────────────────────────────────────────────────────────

export async function getProjects() {
  const session = await requireSession();
  const ids = await visibleProjectIds(session.user.id);

  return prisma.project.findMany({
    where: ids !== null ? { id: { in: ids } } : undefined,
    orderBy: { updatedAt: 'desc' },
    include: {
      _count: { select: { diagrams: { where: { deletedAt: null } } } },
      diagrams: { where: { deletedAt: null }, select: { id: true }, orderBy: { createdAt: 'asc' }, take: 1 },
      team: { select: { id: true, name: true } },
      versions: {
        orderBy: { number: 'desc' },
        select: { id: true, number: true, label: true, status: true, frozenAt: true },
      },
    },
  });
}

export async function getProject(id: string) {
  const session = await requireSession();
  const ids = await visibleProjectIds(session.user.id);

  const where = ids !== null
    ? { id, AND: [{ id: { in: ids } }] }
    : { id };

  const project = await prisma.project.findFirst({
    where,
    include: {
      diagrams: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, projectId: true, createdAt: true, updatedAt: true },
      },
    },
  });
  if (!project) throw new Error('Project not found');
  return project;
}

export async function createProject(
  name: string,
  description?: string,
  teamId?: string,
  initialNodes?: DiagramNode[],
  initialEdges?: DiagramEdge[],
  craClass?: 'default' | 'class-i' | 'class-ii' | 'critical',
  operatingProfile?: OperatingProfile | null,
) {
  const session = await requireSession();

  if (teamId) {
    const membership = await prisma.teamMember.findFirst({
      where: { userId: session.user.id, teamId, team: { type: { not: 'review' } } },
      select: { id: true },
    });
    if (!membership) throw new Error('Team not found');
  }

  const cleanProfile = operatingProfile ? sanitizeOperatingProfile(operatingProfile) : null;

  const existingCount = await prisma.project.count({
    where: teamId ? { teamId } : { ownerId: session.user.id, teamId: null },
  });
  const isFirstProject = existingCount === 0;
  const nodes = initialNodes ?? (isFirstProject ? STARTER_NODES : undefined);
  const edges = initialEdges ?? (isFirstProject ? STARTER_EDGES : undefined);

  const project = await prisma.$transaction(async (tx) => {
    const p = await tx.project.create({
      data: {
        name: name.trim(),
        description: description?.trim(),
        teamId: teamId ?? null,
        ownerId: session.user.id,
        ...(craClass && { craClass }),
        ...(cleanProfile && { operatingProfile: cleanProfile as object }),
        // Automatically create version 1 (active)
        versions: { create: { number: 1, label: '', status: 'active' } },
      },
    });

    const diagram = await tx.diagram.create({
      data: {
        projectId: p.id,
        name: name.trim() || 'Main Architecture',
        ...(nodes && { nodes: nodes as object[] }),
        ...(edges && { edges: edges as object[] }),
      },
      select: { id: true },
    });

    return { ...p, diagrams: [diagram] };
  });

  revalidatePath('/');
  return project;
}

/** Product-level operating environment / protection zone & assumptions. */
export async function getOperatingProfile(projectId: string): Promise<OperatingProfile | null> {
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);
  const p = await prisma.project.findUnique({ where: { id: projectId }, select: { operatingProfile: true } });
  return sanitizeOperatingProfile(p?.operatingProfile);
}

/** Product teams the signed-in user belongs to (and can assign projects to). */
export async function getUserProductTeams(): Promise<Array<{ id: string; name: string }>> {
  const session = await requireSession();
  const rows = await prisma.teamMember.findMany({
    where: { userId: session.user.id, team: { type: 'product' } },
    select: { team: { select: { id: true, name: true } } },
    orderBy: { team: { name: 'asc' } },
  });
  return rows.map((r) => r.team);
}

/** Assigns a project to one of the user's product teams (or clears it to personal for the owner/admin). */
export async function assignProjectTeam(projectId: string, teamId: string | null): Promise<{ teamId: string | null; teamName: string | null }> {
  const session = await requireSession();
  await assertProjectWriteAccess(projectId, session.user.id);

  let teamName: string | null = null;
  if (teamId) {
    const membership = await prisma.teamMember.findFirst({
      where: { userId: session.user.id, teamId, team: { type: 'product' } },
      select: { team: { select: { name: true } } },
    });
    if (!membership) throw new Error('Team not found');
    teamName = membership.team.name;
  } else {
    const existing = await prisma.project.findUnique({ where: { id: projectId }, select: { ownerId: true } });
    if (existing?.ownerId !== session.user.id && session.user.role !== 'admin') {
      throw new Error('Only the project owner can make a team project personal.');
    }
  }

  await prisma.project.update({ where: { id: projectId }, data: { teamId } });
  revalidatePath('/dashboard');
  return { teamId, teamName };
}

/** Whether the project is also assessed against IEC 62443 (Security Level, IEC part, IEC tab, IEC page in the PDF). */
export async function getIec62443(projectId: string): Promise<boolean> {
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);
  const p = await prisma.project.findUnique({ where: { id: projectId }, select: { iec62443: true } });
  return p?.iec62443 === true;
}

export async function setIec62443(projectId: string, enabled: boolean) {
  const session = await requireSession();
  await assertProjectWriteAccess(projectId, session.user.id);
  await prisma.project.update({ where: { id: projectId }, data: { iec62443: enabled === true } });
}

export async function updateProject(id: string, name: string, description?: string) {
  const session = await requireSession();
  await assertProjectWriteAccess(id, session.user.id);

  const newName = name.trim();
  if (!newName) throw new Error('A project name is required.');

  await prisma.$transaction(async (tx) => {
    const { name: oldName } = await tx.project.findUniqueOrThrow({ where: { id }, select: { name: true } });
    await tx.project.update({ where: { id }, data: { name: newName, description: description?.trim() } });
    // createProject names the first diagram after the project; diagrams with a name of their own keep it.
    await tx.diagram.updateMany({ where: { projectId: id, name: oldName }, data: { name: newName } });
  });
  revalidatePath('/');
  revalidatePath('/dashboard');
}

export async function updateProjectNotes(projectId: string, notes: string) {
  const session = await requireSession();
  await assertProjectWriteAccess(projectId, session.user.id);
  await prisma.project.update({
    where: { id: projectId },
    data: { notes, notesUpdatedByName: session.user.name, notesUpdatedAt: new Date() },
  });
}

export interface ProjectNotesData {
  notes: string;
  notesUpdatedByName: string | null;
  notesUpdatedAt: string | null;
}

export async function getProjectNotes(projectId: string): Promise<ProjectNotesData> {
  const session = await requireSession();
  await assertProjectAccess(projectId, session.user.id);
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { notes: true, notesUpdatedByName: true, notesUpdatedAt: true },
  });
  return {
    notes: project?.notes ?? '',
    notesUpdatedByName: project?.notesUpdatedByName ?? null,
    notesUpdatedAt: project?.notesUpdatedAt?.toISOString() ?? null,
  };
}

export async function deleteProject(id: string) {
  const session = await requireSession();

  // Only owner or admin can delete
  const project = await prisma.project.findFirst({
    where: session.user.role === 'admin' ? { id } : { id, ownerId: session.user.id },
    select: { id: true },
  });
  if (!project) throw new Error('Project not found');

  await prisma.project.delete({ where: { id } });
  revalidatePath('/');
}
