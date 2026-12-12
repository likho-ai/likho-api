import { Args, Int, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '../auth/auth.guard.js';
import type { Principal } from '../auth/auth.service.js';
import {
  AnalyticsBucketEnum,
  AnalyticsDimensionEnum,
  AnalyticsFacts,
  AnalyticsMetricEnum,
  AnalyticsOverview,
  AnalyticsPoint,
  AnalyticsRow,
  AnalyticsRowPage,
  AnalyticsCallPage,
  AnalyticsSortEnum,
} from './analytics.graphql.js';
import type {
  AnalyticsBucket,
  AnalyticsDimension,
  AnalyticsMetric,
  AnalyticsSort,
} from './analytics.graphql.js';
import { AnalyticsService, checkWindow } from './analytics.service.js';

@Resolver()
export class AnalyticsResolver {
  constructor(private readonly service: AnalyticsService) {}

  @Query(() => AnalyticsOverview, {
    description:
      'What happened to the calls made between since (included) and until (not): how many, transcribed, minutes, speed, analysed, score, moods and languages.',
  })
  async analyticsOverview(
    @CurrentUser() me: Principal,
    @Args('since', { type: () => Date }) since: Date,
    @Args('until', { type: () => Date }) until: Date,
    @Args('facts', { nullable: true }) facts?: AnalyticsFacts,
  ): Promise<AnalyticsOverview> {
    return this.service.overview(me.workspaceId, checkWindow(since, until), facts);
  }

  @Query(() => [AnalyticsPoint], {
    description: 'One metric per day (or hour) across the window, empty buckets at 0; a chart.',
  })
  async analyticsTimeseries(
    @CurrentUser() me: Principal,
    @Args('metric', { type: () => AnalyticsMetricEnum }) metric: AnalyticsMetric,
    @Args('since', { type: () => Date }) since: Date,
    @Args('until', { type: () => Date }) until: Date,
    @Args('bucket', { type: () => AnalyticsBucketEnum, nullable: true }) bucket?: AnalyticsBucket,
    @Args('facts', { nullable: true }) facts?: AnalyticsFacts,
  ): Promise<AnalyticsPoint[]> {
    return this.service.timeseries(me.workspaceId, metric, bucket ?? 'day', checkWindow(since, until), facts);
  }

  @Query(() => [AnalyticsRow], {
    description:
      'The window’s calls split by agent, campaign, disposition, language, sentiment or source, most calls first.',
  })
  async analyticsBreakdown(
    @CurrentUser() me: Principal,
    @Args('by', { type: () => AnalyticsDimensionEnum }) by: AnalyticsDimension,
    @Args('since', { type: () => Date }) since: Date,
    @Args('until', { type: () => Date }) until: Date,
    @Args('facts', { nullable: true }) facts?: AnalyticsFacts,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ): Promise<AnalyticsRow[]> {
    return this.service.breakdown(me.workspaceId, by, checkWindow(since, until), facts, limit ?? undefined);
  }

  @Query(() => AnalyticsRowPage, {
    description:
      'One page of a breakdown, sorted on the server (most calls first unless sort says otherwise), with the total for paging.',
  })
  async analyticsBreakdownPage(
    @CurrentUser() me: Principal,
    @Args('by', { type: () => AnalyticsDimensionEnum }) by: AnalyticsDimension,
    @Args('since', { type: () => Date }) since: Date,
    @Args('until', { type: () => Date }) until: Date,
    @Args('facts', { nullable: true }) facts?: AnalyticsFacts,
    @Args('sort', { type: () => AnalyticsSortEnum, nullable: true }) sort?: AnalyticsSort,
    @Args('ascending', { nullable: true }) ascending?: boolean,
    @Args('first', { type: () => Int, nullable: true, description: '1 to 500; 50 when left out.' })
    first?: number,
    @Args('offset', { type: () => Int, nullable: true }) offset?: number,
  ): Promise<AnalyticsRowPage> {
    return this.service.breakdownPage(me.workspaceId, by, checkWindow(since, until), facts, {
      sort: sort ?? undefined,
      ascending: ascending ?? undefined,
      first: first ?? undefined,
      offset: offset ?? undefined,
    });
  }

  @Query(() => AnalyticsCallPage, {
    description:
      'One page of the calls made in the window, sorted on the server (newest first unless sort says otherwise), with the total for paging.',
  })
  async analyticsCalls(
    @CurrentUser() me: Principal,
    @Args('since', { type: () => Date }) since: Date,
    @Args('until', { type: () => Date }) until: Date,
    @Args('facts', { nullable: true }) facts?: AnalyticsFacts,
    @Args('sort', { type: () => AnalyticsSortEnum, nullable: true }) sort?: AnalyticsSort,
    @Args('ascending', { nullable: true }) ascending?: boolean,
    @Args('first', { type: () => Int, nullable: true, description: '1 to 100; 50 when left out.' })
    first?: number,
    @Args('offset', { type: () => Int, nullable: true }) offset?: number,
  ): Promise<AnalyticsCallPage> {
    return this.service.calls(me.workspaceId, checkWindow(since, until), facts, {
      sort: sort ?? undefined,
      ascending: ascending ?? undefined,
      first: first ?? undefined,
      offset: offset ?? undefined,
    });
  }
}
