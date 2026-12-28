import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import Redis from 'ioredis';
import pg from 'pg';
import type { DiagramNode } from '@/types';

function product(name: string) {
  return { id: randomUUID(), diagramId: randomUUID(), versionId: randomUUID(), name };
}

function account(name: string) {
  const id = randomUUID();
  return { id, name, email: `canvas-e2e-${id}@example.invalid`, password: randomUUID() };
}

export async function seedProductFixtures({ sharedDiagramNodes, secondAccountTeam }: {
  sharedDiagramNodes?: DiagramNode[];
  secondAccountTeam?: 'product' | 'review';
} = {}) {
  const connectionString = process.env.E2E_DATABASE_URL;
  if (!connectionString) throw new Error('Set E2E_DATABASE_URL to the migrated test database used by the app.');

  const member = account('E2E First Analyst');
  const otherAccount = account('E2E Second Analyst');
  const team = { id: randomUUID(), name: `E2E team ${member.id.slice(0, 8)}` };
  const reviewTeamId = secondAccountTeam === 'review' ? randomUUID() : null;
  const sharedProduct = product(`${team.name} product`);
  const personalProduct = product(`${team.name} personal product`);
  const otherProduct = product(`${team.name} outsider product`);
  const products = [
    { ...sharedProduct, ownerId: member.id, teamId: team.id },
    { ...personalProduct, ownerId: member.id, teamId: null },
    { ...otherProduct, ownerId: otherAccount.id, teamId: null },
  ];

  async function transaction<T>(work: (db: pg.Client) => Promise<T>) {
    const db = new pg.Client({ connectionString });
    await db.connect();
    try {
      await db.query('BEGIN');
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } finally {
      // Closing the connection also rolls back if setup or cleanup throws.
      await db.end();
    }
  }

  const users = await Promise.all([member, otherAccount].map(async (user) => ({
    ...user, passwordHash: await bcrypt.hash(user.password, 10),
  })));
  await transaction(async (db) => {
    for (const { id, email, name, passwordHash } of users) {
      await db.query('INSERT INTO users (id, email, name, "passwordHash", "updatedAt") VALUES ($1, $2, $3, $4, now())',
        [id, email, name, passwordHash]);
    }
    await db.query('INSERT INTO teams (id, name, "updatedAt") VALUES ($1, $2, now())', [team.id, team.name]);
    for (const { id } of secondAccountTeam === 'product' ? [member, otherAccount] : [member]) {
      await db.query('INSERT INTO team_members (id, "teamId", "userId") VALUES ($1, $2, $3)', [randomUUID(), team.id, id]);
    }
    if (reviewTeamId) {
      await db.query('INSERT INTO teams (id, name, type, "updatedAt") VALUES ($1, $2, $3, now())',
        [reviewTeamId, `${team.name} review`, 'review']);
      await db.query('INSERT INTO team_members (id, "teamId", "userId") VALUES ($1, $2, $3)',
        [randomUUID(), reviewTeamId, otherAccount.id]);
    }
    for (const { id, name, ownerId, teamId, diagramId, versionId } of products) {
      await db.query('INSERT INTO projects (id, name, "ownerId", "teamId", "updatedAt") VALUES ($1, $2, $3, $4, now())',
        [id, name, ownerId, teamId]);
      await db.query('INSERT INTO diagrams (id, "projectId", name, nodes, "updatedAt") VALUES ($1, $2, $3, $4, now())',
        [diagramId, id, 'E2E diagram', JSON.stringify(id === sharedProduct.id ? sharedDiagramNodes ?? [] : [])]);
      await db.query('INSERT INTO project_versions (id, "projectId", number) VALUES ($1, $2, 1)', [versionId, id]);
    }
  });

  return {
    member, otherAccount, team, sharedProduct, personalProduct, otherProduct,
    readSharedDiagramNodes: () => transaction(async (db) => {
      const { rows } = await db.query<{ nodes: DiagramNode[] }>('SELECT nodes FROM diagrams WHERE id = $1', [sharedProduct.diagramId]);
      return rows[0]?.nodes ?? [];
    }),
    readSharedProductVersions: () => transaction(async (db) => {
      const { rows } = await db.query<{
        id: string; number: number; status: string; label: string; frozenByName: string | null; nodes: DiagramNode[] | null;
      }>(
        `SELECT v.id, v.number, v.status, v.label, v."frozenByName", d.nodes
         FROM project_versions v
         LEFT JOIN diagram_versions d ON d."projectVersionId" = v.id AND d."diagramId" = $2
         WHERE v."projectId" = $1
         ORDER BY v.number`,
        [sharedProduct.id, sharedProduct.diagramId],
      );
      return rows;
    }),
    dispose: async () => {
      try {
        if (sharedDiagramNodes) {
          // A failed assertion can leave a pending save for the fixture diagram.
          const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', { retryStrategy: () => null });
          try {
            await redis.multi().del(`diagram:${sharedProduct.diagramId}`).srem('diagrams:dirty', sharedProduct.diagramId).exec();
          } catch {
            // Redis cleanup is best-effort during fixture teardown so DB cleanup still runs.
          } finally {
            redis.disconnect();
          }
        }
      } finally {
        await transaction(async (db) => {
          await db.query('DELETE FROM audit_log WHERE "actorId" = ANY($1::text[])', [[member.id, otherAccount.id]]);
          await db.query('DELETE FROM projects WHERE id = ANY($1::text[])', [products.map(({ id }) => id)]);
          await db.query('DELETE FROM teams WHERE id = ANY($1::text[])', [reviewTeamId ? [team.id, reviewTeamId] : [team.id]]);
          await db.query('DELETE FROM users WHERE id = ANY($1::text[])', [[member.id, otherAccount.id]]);
        });
      }
    },
  };
}
