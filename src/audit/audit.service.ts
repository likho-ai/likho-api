/**
 * The audit log: who changed what, when. Every mutation a person or an API key makes writes one
 * entry; admins read them. Details hold what changed in plain fields, never a secret.
 */
import { Injectable, Logger } from '@nestjs/common';
import { and, count, desc, eq, gte, ilike, like, lt, or, sql, type SQL } from 'drizzle-orm';
import type { Principal } from '../auth/auth.service.js';
import { newId } from '../common/ids.js';
import { notFound } from '../common/errors.js';
import { DbService } from '../db/db.module.js';
import { auditLog } from '../db/schema.js';

export type AuditRow = typeof auditLog.$inferSelect;

export interface AuditTarget {
  kind: string;
  id: string;
}

export interface AuditFilter {
  action?: string;
  /** Actions that start with this, e.g. 'user.' for everything about people. */
  actionPrefix?: string;
  targetKind?: string;
  targetId?: string;
  actorId?: string;
  /** Words found in who, what, which thing or the details, case ignored; every word must be found. */
  query?: string;
  /** From this moment (inclusive) and before this one (exclusive). */
  since?: Date;
  until?: Date;
  after?: string;
  limit?: number;
}

export const PAGE_LIMIT = 200;
export const DEFAULT_PAGE = 50;

/** A LIKE pattern that matches the text literally: % and _ in what was typed mean themselves. */
const literal = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

@Injectable()
export class AuditService {
  private readonly log = new Logger('audit');

  constructor(private readonly dbs: DbService) {}

  private get db() {
    return this.dbs.db;
  }

  /**
   * Writes one entry after a change has happened. A failure to write is logged, not thrown: the
   * change itself is done, and the person is not told it failed because the log did.
   */
  async record(
    me: Principal,
    action: string,
    target: AuditTarget,
    details: Record<string, unknown> = {},
  ): Promise<void> {
    try {
      await this.db.insert(auditLog).values({
        id: newId('aud'),
        workspaceId: me.workspaceId,
        actorKind: me.kind,
        actorId: me.userId ?? me.apiKeyId ?? '',
        actorName: me.kind === 'api_key' ? `API key "${me.name}"` : me.name,
        action,
        targetKind: target.kind,
        targetId: target.id,
        details,
        ip: me.ip ?? '',
      });
    } catch (error) {
      this.log.error(
        `could not record ${action} on ${target.kind} ${target.id}: ${(error as Error).message}`,
      );
    }
  }

  async get(workspaceId: string, id: string): Promise<AuditRow> {
    const [row] = await this.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.workspaceId, workspaceId), eq(auditLog.id, id)));
    if (!row) throw notFound('That audit entry');
    return row;
  }

  private conditions(workspaceId: string, filter: AuditFilter): SQL[] {
    const conditions: SQL[] = [eq(auditLog.workspaceId, workspaceId)];
    if (filter.action) conditions.push(eq(auditLog.action, filter.action));
    if (filter.actionPrefix) conditions.push(like(auditLog.action, `${literal(filter.actionPrefix)}%`));
    if (filter.targetKind) conditions.push(eq(auditLog.targetKind, filter.targetKind));
    if (filter.targetId) conditions.push(eq(auditLog.targetId, filter.targetId));
    if (filter.actorId) conditions.push(eq(auditLog.actorId, filter.actorId));
    if (filter.since) conditions.push(gte(auditLog.createdAt, filter.since));
    if (filter.until) conditions.push(lt(auditLog.createdAt, filter.until));
    for (const word of (filter.query ?? '').split(/\s+/).filter(Boolean)) {
      const pattern = `%${literal(word)}%`;
      conditions.push(
        or(
          ilike(auditLog.actorName, pattern),
          ilike(auditLog.action, pattern),
          ilike(auditLog.targetId, pattern),
          ilike(auditLog.ip, pattern),
          ilike(sql`${auditLog.details}::text`, pattern),
        )!,
      );
    }
    return conditions;
  }

  /**
   * One numbered page, newest first, with how many entries match in all: the database does the
   * filtering, counting and cutting, so only the rows on screen leave it.
   */
  async page(
    workspaceId: string,
    filter: AuditFilter,
    offset: number,
    limit: number,
  ): Promise<{ items: AuditRow[]; total: number }> {
    const where = and(...this.conditions(workspaceId, filter));
    const [items, [counted]] = await Promise.all([
      this.db.select().from(auditLog).where(where).orderBy(desc(auditLog.id)).offset(offset).limit(limit),
      this.db.select({ n: count() }).from(auditLog).where(where),
    ]);
    return { items, total: Number(counted?.n ?? 0) };
  }

  /** Entries of the workspace, newest first. */
  async list(
    workspaceId: string,
    filter: AuditFilter = {},
  ): Promise<{ items: AuditRow[]; hasMore: boolean }> {
    const limit = Math.min(Math.max(filter.limit ?? DEFAULT_PAGE, 1), PAGE_LIMIT);
    const conditions = this.conditions(workspaceId, filter);
    if (filter.after) {
      const cursor = await this.get(workspaceId, filter.after);
      conditions.push(lt(auditLog.id, cursor.id)); // ids sort by time
    }
    const rows = await this.db
      .select()
      .from(auditLog)
      .where(and(...conditions))
      .orderBy(desc(auditLog.id))
      .limit(limit + 1);
    return { items: rows.slice(0, limit), hasMore: rows.length > limit };
  }
}
