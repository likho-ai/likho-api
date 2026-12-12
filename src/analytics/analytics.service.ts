/** The numbers behind the calls, asked of likho-analytics for the workspace that owns them. */
import { Injectable } from '@nestjs/common';
import { RecordingsService, type RecordingRow } from '../recordings/recordings.service.js';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { Clients, fromRpc } from '../clients/clients.module.js';
import { invalid } from '../common/errors.js';
import {
  AnalyticsBucket,
  AnalyticsDimension,
  AnalyticsFacts,
  AnalyticsMetric,
  AnalyticsOverview,
  AnalyticsPoint,
  AnalyticsRow,
  AnalyticsSort,
  BUCKETS,
  DIMENSIONS,
  METRICS,
  overviewFromPb,
  pointFromPb,
  rowFromPb,
  SORTS,
} from './analytics.graphql.js';

/** A page of a list: how many, from where, in which order. */
export interface PageRequest {
  first?: number;
  offset?: number;
  sort?: AnalyticsSort;
  ascending?: boolean;
}

/** At most this many rows of a breakdown a page. */
const MAX_PAGE = 500;
/**
 * At most this many calls a page: each comes with its recording and its insights, which are read
 * one call at a time, so a page of calls costs far more than a page of breakdown rows.
 */
const MAX_CALLS_PAGE = 100;

function pagePb(page: PageRequest, max = MAX_PAGE) {
  const first = page.first ?? 50;
  const offset = page.offset ?? 0;
  if (!Number.isInteger(first) || first < 1 || first > max)
    throw invalid(`first is a whole number from 1 to ${max}.`);
  if (!Number.isInteger(offset) || offset < 0) throw invalid('offset is a whole number, 0 or more.');
  return { limit: first, offset, sort: page.sort ? SORTS[page.sort] : 0, ascending: Boolean(page.ascending) };
}

export interface Window {
  since: Date;
  until: Date;
}

/** Two years and a margin, as likho-analytics allows: audits look at older calls too. */
const MAX_DAYS = 800;

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly clients: Clients,
    private readonly recordings: RecordingsService,
  ) {}

  async overview(workspaceId: string, window: Window, facts?: AnalyticsFacts): Promise<AnalyticsOverview> {
    try {
      const reply = await this.clients.analytics.getOverview({
        workspaceId,
        window: windowPb(window),
        facts: factsPb(facts),
      });
      return overviewFromPb(reply.overview);
    } catch (error) {
      throw fromRpc(error, 'analytics');
    }
  }

  async timeseries(
    workspaceId: string,
    metric: AnalyticsMetric,
    bucket: AnalyticsBucket,
    window: Window,
    facts?: AnalyticsFacts,
  ): Promise<AnalyticsPoint[]> {
    try {
      const reply = await this.clients.analytics.getTimeseries({
        workspaceId,
        window: windowPb(window),
        facts: factsPb(facts),
        metric: METRICS[metric],
        bucket: BUCKETS[bucket],
      });
      return reply.points.map(pointFromPb);
    } catch (error) {
      throw fromRpc(error, 'analytics');
    }
  }

  async breakdown(
    workspaceId: string,
    by: AnalyticsDimension,
    window: Window,
    facts?: AnalyticsFacts,
    limit?: number,
  ): Promise<AnalyticsRow[]> {
    try {
      const reply = await this.clients.analytics.getBreakdown({
        workspaceId,
        window: windowPb(window),
        facts: factsPb(facts),
        by: DIMENSIONS[by],
        limit: limit ?? 0,
      });
      return reply.rows.map(rowFromPb);
    } catch (error) {
      throw fromRpc(error, 'analytics');
    }
  }

  /** One page of a breakdown, sorted on the server, and how many rows there are in all. */
  async breakdownPage(
    workspaceId: string,
    by: AnalyticsDimension,
    window: Window,
    facts: AnalyticsFacts | undefined,
    page: PageRequest,
  ): Promise<{ rows: AnalyticsRow[]; total: number }> {
    const paging = pagePb(page);
    try {
      const reply = await this.clients.analytics.getBreakdown({
        workspaceId,
        window: windowPb(window),
        facts: factsPb(facts),
        by: DIMENSIONS[by],
        ...paging,
      });
      return { rows: reply.rows.map(rowFromPb), total: Number(reply.total) };
    } catch (error) {
      throw fromRpc(error, 'analytics');
    }
  }

  /**
   * One page of the window's calls in the order asked for (likho-analytics sorts and counts),
   * as recordings. A call analytics knows of but this workspace no longer has is left out.
   */
  async calls(
    workspaceId: string,
    window: Window,
    facts: AnalyticsFacts | undefined,
    page: PageRequest,
  ): Promise<{ items: RecordingRow[]; total: number }> {
    const paging = pagePb(page, MAX_CALLS_PAGE);
    let ids: string[];
    let total: number;
    try {
      const reply = await this.clients.analytics.listCalls({
        workspaceId,
        window: windowPb(window),
        facts: factsPb(facts),
        ...paging,
      });
      ids = reply.recordingIds;
      total = Number(reply.total);
    } catch (error) {
      throw fromRpc(error, 'analytics');
    }
    const found = await this.recordings.byIds(workspaceId, ids);
    return { items: ids.map((id) => found.get(id)).filter((r): r is RecordingRow => Boolean(r)), total };
  }
}

/** A window as the service wants it; what is wrong with it is said here, not by the service. */
export function checkWindow(since: Date, until: Date): Window {
  if (Number.isNaN(since.getTime()) || Number.isNaN(until.getTime()))
    throw invalid('since and until must be dates.');
  if (until <= since) throw invalid('until must come after since.');
  if (until.getTime() - since.getTime() > MAX_DAYS * 86_400_000)
    throw invalid(`A window spans at most ${MAX_DAYS} days.`);
  return { since, until };
}

function windowPb(window: Window) {
  return { since: timestampFromDate(window.since), until: timestampFromDate(window.until) };
}

function factsPb(facts?: AnalyticsFacts) {
  return {
    campaign: facts?.campaign ?? '',
    agent: facts?.agent ?? '',
    disposition: facts?.disposition ?? '',
    source: facts?.source ?? '',
    language: facts?.language ?? '',
  };
}
