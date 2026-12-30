/** Channel jobs: a whole channel's transcripts as one background job (API beta). */
import type { TranscriptFetch } from "../client";
import {
  normalizeChannelJob, normalizeChannelJobList,
  type ChannelJob, type ChannelJobList, type ChannelJobResult,
} from "../channel-job-models";
import { APITimeoutError } from "../errors";
import { searchTranscriptsWire, type ListPlatform, type SearchTranscriptOptions } from "../models";
import { query } from "./query";

export interface CreateChannelJobOptions {
  /** Read from the channel when omitted. */
  platform?: ListPlatform;
  /** YouTube only. */
  tab?: "videos" | "shorts" | "live";
  /** YouTube only. */
  sort?: "newest" | "popular" | "oldest";
  /** Fetch only videos newer than this one. Newest first only. */
  sinceVideoId?: string;
  /** Defaults to, and is capped at, the plan's limit. */
  maxVideos?: number;
  /**
   * What each transcript carries; the same choices as a search with
   * transcripts. Defaults to caption transcripts with timestamps; `mode:
   * "auto"` adds paid AI transcription for videos without captions.
   */
  transcripts?: SearchTranscriptOptions;
  /** An https URL told when the job starts, completes or fails. */
  webhookUrl?: string;
  idempotencyKey?: string;
}

export interface ChannelJobPageOptions {
  /** `nextCursor` from the previous page of results. */
  cursor?: string;
  /** Results per page, 1 to 50. The API default is 25. */
  limit?: number;
}

export interface ChannelJobWaitOptions {
  /** Give up after this long and throw {@link APITimeoutError}. The job keeps running. No limit by default. */
  timeoutMs?: number;
  /** Time between polls. Defaults to 5000. */
  pollIntervalMs?: number;
}

const BASE = "/api/v2/jobs/channel";
const FINISHED: ReadonlySet<string> = new Set(["completed", "failed", "cancelled"]);
function path(id: string): string { return `${BASE}/${encodeURIComponent(id)}`; }

export class ChannelJobs {
  constructor(private readonly client: TranscriptFetch) {}

  /**
   * Start a job for a YouTube channel or a TikTok or Instagram profile. It
   * answers at once with the job "queued"; follow it with {@link wait}. Starting
   * is free, and the work is billed as it goes.
   */
  async create(channel: string, options: CreateChannelJobOptions = {}): Promise<ChannelJob> {
    return normalizeChannelJob(await this.client.request("POST", BASE, {
      body: {
        channel,
        platform: options.platform,
        tab: options.tab,
        sort: options.sort,
        since_video_id: options.sinceVideoId,
        max_videos: options.maxVideos,
        transcripts: options.transcripts === undefined ? undefined : searchTranscriptsWire(options.transcripts),
        webhook_url: options.webhookUrl,
      },
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
    }));
  }

  /** A job's progress and one page of its results. Free. A failed job is returned, not thrown. */
  async get(jobId: string, options: ChannelJobPageOptions = {}): Promise<ChannelJob> {
    return normalizeChannelJob(await this.client.request("GET", path(jobId) + query({
      cursor: options.cursor, limit: options.limit,
    })));
  }

  /** The 20 most recent jobs, newest first, without results. Free. */
  async list(): Promise<ChannelJobList> {
    return normalizeChannelJobList(await this.client.request("GET", BASE));
  }

  /** Stop a queued or running job. Results fetched so far stay readable. Free. */
  async cancel(jobId: string): Promise<ChannelJob> {
    return normalizeChannelJob(await this.client.request("DELETE", path(jobId)));
  }

  /**
   * Poll until the job is completed, failed or cancelled, and return it. Check
   * `status`: a failed job does not throw.
   */
  async wait(jobId: string, options: ChannelJobWaitOptions = {}): Promise<ChannelJob> {
    const interval = options.pollIntervalMs ?? 5_000;
    const deadline = options.timeoutMs === undefined ? Infinity : Date.now() + options.timeoutMs;
    for (;;) {
      const job = await this.get(jobId);
      if (FINISHED.has(job.status)) return job;
      const left = deadline - Date.now();
      if (left <= 0) {
        throw new APITimeoutError(`Channel job ${jobId} was still ${job.status} after ${options.timeoutMs}ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(interval, left)));
    }
  }

  /**
   * Iterate every result over all pages, in listing order. Free. On a job that
   * is still running this stops at what is listed now, and some results are
   * "pending": call {@link wait} first for all of them.
   */
  async *results(jobId: string, options: { limit?: number } = {}): AsyncGenerator<ChannelJobResult> {
    let cursor: string | undefined;
    for (;;) {
      const page = await this.get(jobId, { limit: options.limit, cursor });
      yield* page.results;
      if (!page.nextCursor) return;
      cursor = page.nextCursor;
    }
  }
}
