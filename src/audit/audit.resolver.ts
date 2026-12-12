/** The audit log, for admins. */
import { Args, Field, InputType, Int, ObjectType, Query, Resolver } from '@nestjs/graphql';
import { AdminOnly, CurrentUser } from '../auth/auth.guard.js';
import type { Principal } from '../auth/auth.service.js';
import { invalid } from '../common/errors.js';
import { type AuditRow, AuditService, DEFAULT_PAGE, PAGE_LIMIT } from './audit.service.js';

@ObjectType({ description: 'One change: who did what to which thing.' })
export class AuditEntry {
  @Field() id: string;
  @Field({ description: "'user' or 'api_key'." }) actorKind: string;
  @Field() actorId: string;
  @Field() actorName: string;
  @Field({ description: "What happened: 'recording.deleted', 'user.invited', ..." }) action: string;
  @Field() targetKind: string;
  @Field() targetId: string;
  @Field({ description: 'What changed, as JSON text.' }) details: string;
  @Field() ip: string;
  @Field() createdAt: Date;
}

@ObjectType()
export class AuditPage {
  @Field(() => [AuditEntry]) items: AuditEntry[];
  @Field() hasMore: boolean;
  @Field(() => String, { nullable: true }) endCursor: string | null;
}

@ObjectType({ description: 'One numbered page of the audit log, with how many entries match in all.' })
export class AuditLogPage {
  @Field(() => [AuditEntry]) items: AuditEntry[];
  @Field(() => Int) total: number;
  @Field(() => Int) offset: number;
  @Field(() => Int) limit: number;
}

@InputType()
export class AuditFilterInput {
  @Field({ nullable: true }) action?: string;
  @Field({
    nullable: true,
    description: "Actions that start with this, e.g. 'user.' for everything about people.",
  })
  actionPrefix?: string;
  @Field({ nullable: true }) targetKind?: string;
  @Field({ nullable: true }) targetId?: string;
  @Field({ nullable: true }) actorId?: string;
  @Field({
    nullable: true,
    description:
      'Words found in who, what, which thing, the address or the details; case ignored; all must be found.',
  })
  query?: string;
  @Field(() => Date, { nullable: true, description: 'From this moment, inclusive.' }) since?: Date;
  @Field(() => Date, { nullable: true, description: 'Before this moment.' }) until?: Date;
}

export function auditEntry(row: AuditRow): AuditEntry {
  return { ...row, details: JSON.stringify(row.details) };
}

@Resolver()
export class AuditResolver {
  constructor(private readonly audit: AuditService) {}

  @AdminOnly()
  @Query(() => AuditPage, { description: 'Who changed what, newest first.' })
  async auditLog(
    @CurrentUser() me: Principal,
    @Args('filter', { nullable: true }) filter?: AuditFilterInput,
    @Args('first', { type: () => Int, nullable: true }) first?: number,
    @Args('after', { nullable: true }) after?: string,
  ): Promise<AuditPage> {
    const page = await this.audit.list(me.workspaceId, {
      ...filter,
      after: after ?? undefined,
      limit: first ?? undefined,
    });
    return {
      items: page.items.map(auditEntry),
      hasMore: page.hasMore,
      endCursor: page.items.at(-1)?.id ?? null,
    };
  }

  @AdminOnly()
  @Query(() => AuditLogPage, {
    description: `Who changed what, newest first, one numbered page at a time. offset: entries to skip; limit: 1 to ${PAGE_LIMIT} (default ${DEFAULT_PAGE}).`,
  })
  async auditPage(
    @CurrentUser() me: Principal,
    @Args('filter', { nullable: true }) filter?: AuditFilterInput,
    @Args('offset', { type: () => Int, nullable: true }) offset?: number,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ): Promise<AuditLogPage> {
    const start = offset ?? 0;
    const size = limit ?? DEFAULT_PAGE;
    if (start < 0) throw invalid('offset must be 0 or more.');
    if (size < 1 || size > PAGE_LIMIT) throw invalid(`limit must be between 1 and ${PAGE_LIMIT}.`);
    const page = await this.audit.page(me.workspaceId, { ...filter }, start, size);
    return { items: page.items.map(auditEntry), total: page.total, offset: start, limit: size };
  }
}
