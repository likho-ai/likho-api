/**
 * Insights: what likho-insights says about a recording's transcript. The insights themselves
 * live there; this reads them for the workspace that owns the recording, and asks for them.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Code, ConnectError } from '@connectrpc/connect';
import { Clients, fromRpc } from '../clients/clients.module.js';
import { invalid, LikhoError } from '../common/errors.js';
import { CONFIG, type Config } from '../config/config.js';
import { type RecordingRow, RecordingsService } from '../recordings/recordings.service.js';
import { Insights, insightsFromPb, InsightsStatus } from './insights.graphql.js';

@Injectable()
export class InsightsService {
  private readonly log = new Logger('insights');
  /** Analyses asked for now and still running, by transcript: a second ask does not start another. */
  private readonly running = new Map<string, Promise<Insights>>();

  constructor(
    private readonly clients: Clients,
    private readonly recordings: RecordingsService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** The newest insights of a recording, or null when it has none yet. */
  async forRecording(workspaceId: string, recordingId: string): Promise<Insights | null> {
    return this.forRow(await this.recordings.get(workspaceId, recordingId));
  }

  async forRow(recording: RecordingRow): Promise<Insights | null> {
    if (!recording.latestTranscriptId) return null;
    try {
      const reply = await this.clients.insights.getInsights({ recordingId: recording.id });
      return reply.insights ? insightsFromPb(reply.insights) : null;
    } catch (error) {
      if (error instanceof ConnectError && error.code === Code.NotFound) return null;
      throw fromRpc(error, 'insights');
    }
  }

  /** Asks for the insights of the recording's latest transcript now (again, with force). */
  async analyse(workspaceId: string, recordingId: string, force: boolean): Promise<Insights> {
    const recording = await this.recordings.get(workspaceId, recordingId);
    const transcriptId = recording.latestTranscriptId;
    if (!transcriptId) throw invalid('The recording has no transcript yet.');
    let analysis = this.running.get(transcriptId);
    if (!analysis) {
      analysis = this.ask(transcriptId, workspaceId, force);
      this.running.set(transcriptId, analysis);
      // Kept running after the request has answered; its result is stored by likho-insights.
      analysis
        .catch((error: unknown) => this.log.warn(`analysis of ${transcriptId} failed: ${String(error)}`))
        .finally(() => this.running.delete(transcriptId));
    }
    let timer: NodeJS.Timeout | undefined;
    const waited = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), this.config.INSIGHTS_WAIT_SECONDS * 1000);
    });
    try {
      const insights = await Promise.race([analysis, waited]);
      if (insights) return insights;
    } finally {
      clearTimeout(timer);
    }
    throw new LikhoError(
      'conflict',
      'The call is being analysed now; this takes a few minutes with a local model. Look again shortly.',
    );
  }

  private async ask(transcriptId: string, workspaceId: string, force: boolean): Promise<Insights> {
    try {
      const reply = await this.clients.insights.analyse(
        { transcriptId, workspaceId, force },
        { timeoutMs: this.config.INSIGHTS_ANALYSE_TIMEOUT_SECONDS * 1000 },
      );
      if (!reply.insights) throw new ConnectError('no insights came back', Code.Internal);
      return insightsFromPb(reply.insights);
    } catch (error) {
      throw fromRpc(error, 'insights');
    }
  }

  async status(): Promise<InsightsStatus> {
    try {
      const reply = await this.clients.insights.getStatus({});
      return { enabled: reply.enabled, model: reply.model, formVersion: reply.formVersion };
    } catch (error) {
      throw fromRpc(error, 'insights');
    }
  }
}
