/** Typed channel job responses (API beta). */
import {
  normalizeBatchResult, normalizeErrorBlock, normalizeUsage,
  type ApiErrorBlock, type BatchResult, type ListPlatform, type Usage,
} from "./models";

export type ChannelJobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

/** One video of a channel job: a batch entry that can also still be waiting. */
export interface ChannelJobResult extends Omit<BatchResult, "outcome"> {
  /** "pending" is listed and not fetched yet; "processing" is in AI transcription. */
  outcome: "ok" | "pending" | "processing" | "error";
  /** True on an ok result whose words are past `resultsExpireAt`. */
  expired: boolean;
}

export interface ChannelJob {
  kind: "channel_job";
  id: string;
  status: ChannelJobStatus;
  channel: string;
  platform: ListPlatform;
  /** The listing options in effect (`tab`, `sort`). */
  options: { tab?: "videos" | "shorts" | "live"; sort?: "newest" | "popular" | "oldest" };
  sinceVideoId: string | null;
  maxVideos: number;
  /** What each transcript carries; null if the API did not say. */
  transcripts: {
    mode: "captions" | "auto";
    timestamps: boolean;
    markdown: boolean;
    chunks: { maxTokens: number; overlapTokens: number } | null;
    language: string | null;
  } | null;
  webhookUrl: string | null;
  /** Videos found so far. */
  listed: number;
  /** Transcripts delivered. */
  completed: number;
  /** Transcripts that could not be fetched. */
  failed: number;
  /** AI transcriptions still running. */
  processing: number;
  creditsSpent: number;
  /** Why the job failed; null otherwise. */
  error: ApiErrorBlock | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** Read the results before this time. */
  resultsExpireAt: string | null;
  pollUrl: string | null;
  /** Returned by `create` only, when a webhook URL was sent. Store it. */
  webhookSecret: string | null;
  /** One page, in listing order. Only `get` and `wait` fill it. */
  results: ChannelJobResult[];
  /** Pass as `cursor` to `get` for the next page of results. */
  nextCursor: string | null;
  usage: Usage | null;
}

export interface ChannelJobList {
  kind: "channel_job_list";
  /** The 20 most recent jobs, newest first, without results. */
  jobs: ChannelJob[];
  usage: Usage | null;
}

type Wire = Record<string, unknown>;
const obj = (v: unknown): Wire => v && typeof v === "object" ? v as Wire : {};
const nullable = (v: unknown): string | null => typeof v === "string" ? v : null;
const num = (v: unknown): number => typeof v === "number" ? v : 0;
const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];

function transcriptOptions(raw: unknown): ChannelJob["transcripts"] {
  if (!raw || typeof raw !== "object") return null;
  const t = obj(raw), chunks = obj(t.chunks);
  return {
    mode: t.mode === "auto" ? "auto" : "captions",
    timestamps: t.timestamps !== false,
    markdown: t.markdown === true,
    chunks: t.chunks && typeof t.chunks === "object" ? { maxTokens: num(chunks.max_tokens), overlapTokens: num(chunks.overlap_tokens) } : null,
    language: nullable(t.language),
  };
}

function jobResult(raw: unknown): ChannelJobResult {
  const r = obj(raw);
  const outcome = r.outcome === "ok" || r.outcome === "pending" || r.outcome === "processing" ? r.outcome : "error";
  return { ...normalizeBatchResult(r), outcome, expired: r.expired === true };
}

export function normalizeChannelJob(env: Wire): ChannelJob {
  const d = obj(env.data);
  return {
    kind: "channel_job",
    id: String(d.id ?? ""),
    status: d.status as ChannelJobStatus,
    channel: String(d.channel ?? ""),
    platform: d.platform as ListPlatform,
    options: obj(d.options) as ChannelJob["options"],
    sinceVideoId: nullable(d.since_video_id),
    maxVideos: num(d.max_videos),
    transcripts: transcriptOptions(d.transcripts),
    webhookUrl: nullable(d.webhook_url),
    listed: num(d.listed),
    completed: num(d.completed),
    failed: num(d.failed),
    processing: num(d.processing),
    creditsSpent: num(d.credits_spent),
    error: normalizeErrorBlock(d.error),
    createdAt: String(d.created_at ?? ""),
    startedAt: nullable(d.started_at),
    finishedAt: nullable(d.finished_at),
    resultsExpireAt: nullable(d.results_expire_at),
    pollUrl: nullable(d.poll_url),
    webhookSecret: nullable(d.webhook_secret),
    results: arr(d.results).map(jobResult),
    nextCursor: nullable(d.next_cursor),
    usage: normalizeUsage(env),
  };
}

export function normalizeChannelJobList(env: Wire): ChannelJobList {
  return {
    kind: "channel_job_list",
    jobs: arr(obj(env.data).jobs).map((data) => normalizeChannelJob({ data })),
    usage: normalizeUsage(env),
  };
}
