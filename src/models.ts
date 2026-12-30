/**
 * Typed response models, matching the TranscriptFetch API schemas.
 *
 * The API mixes snake_case (transcript/list envelopes) and camelCase (video
 * list items). The `normalize*` helpers accept either wire shape and return
 * clean camelCase objects, so consumers never see the inconsistency.
 */

/** Credit + byte accounting returned alongside every successful response. */
export interface Usage {
  creditsSpent: number;
  /** null for unlimited (admin) accounts. */
  balance: number | null;
  bytes: number;
}

/** A single timestamped caption cue. */
export interface Segment {
  start: number;
  duration: number;
  text: string;
  /**
   * Speaker id (0, 1, ...) from speaker diarization, when the API ran it. Ids
   * are hints from voice separation, not named identification.
   */
  speaker?: number;
  /** The segment split into words. Present only when `timestamps: "word"` found times for this transcript. */
  words?: Word[];
}

/** One word of a segment. */
export interface Word {
  text: string;
  /** Seconds, on the segment's clock. null when the word could not be timed. */
  start: number | null;
}

/**
 * A single video's transcript, from any supported source.
 *
 * This also covers the "not ready yet" case. A source with no captions is
 * transcribed from its audio, and the API answers 202 with `kind:
 * "transcript_job"` and no text. `kind` is therefore a plain string rather than
 * a literal: pinning it would make a perfectly good 202 look like a wrong
 * shape. When `status` is "processing", pass `jobId` to `transcripts.job()`
 * until it reports "completed".
 *
 * Every metadata field (`videoId`, `url`, `platform`, `title`, `channel`,
 * `duration`, `language`, `thumbnailUrl`, `source`) is present on every
 * transcript, whichever platform or path served it; null means the API could
 * not determine it, never that it was left out. (API contract of 2026-09-15.)
 */
/**
 * One piece of a transcript sized for an embedding model (request option
 * `chunks`, API beta). Pieces break between caption lines, never mid-word,
 * and repeat the end of the previous piece. `url` opens the video at `start`
 * on YouTube (the item's own link on TikTok and Instagram), so an answer can
 * cite the exact moment. `start`/`end` are null when the transcript has no
 * timings. `tokens` is the size of `text` in OpenAI's o200k_base encoding.
 */
export interface Chunk {
  index: number;
  text: string;
  start: number | null;
  end: number | null;
  url: string | null;
  tokens: number;
}

/**
 * The `chunks` request option: true (pieces of up to 500 tokens, 50 overlap),
 * false, or the sizes (maxTokens 100 to 2000, overlapTokens 0 to 200).
 */
export type ChunkOptions = boolean | { maxTokens?: number; overlapTokens?: number };

/**
 * The `transcripts` search option (API beta): true, false, or the transcript
 * options for every row. `mode` defaults to "captions" (no paid AI
 * transcription unless "auto"); `limit` can be at most 10 with it.
 */
export type SearchTranscriptOptions =
  | boolean
  | {
      mode?: "captions" | "auto";
      timestamps?: boolean;
      markdown?: boolean;
      chunks?: ChunkOptions;
      /** YouTube and TikTok: a caption language code, or "original" for the spoken language. */
      language?: string;
    };

/** The wire form of {@link SearchTranscriptOptions}. */
export function searchTranscriptsWire(value: SearchTranscriptOptions): unknown {
  if (typeof value === "boolean") return value;
  const out: Record<string, unknown> = {};
  if (value.mode !== undefined) out["mode"] = value.mode;
  if (value.timestamps !== undefined) out["timestamps"] = value.timestamps;
  if (value.markdown !== undefined) out["markdown"] = value.markdown;
  if (value.chunks !== undefined) out["chunks"] = chunksWire(value.chunks);
  if (value.language !== undefined) out["language"] = value.language;
  return out;
}

/** The wire form of {@link ChunkOptions}. */
export function chunksWire(value: ChunkOptions | undefined): unknown {
  if (value === undefined || typeof value === "boolean") return value;
  const out: Record<string, number> = {};
  if (value.maxTokens !== undefined) out["max_tokens"] = value.maxTokens;
  if (value.overlapTokens !== undefined) out["overlap_tokens"] = value.overlapTokens;
  return out;
}

export interface Transcript {
  /** transcript | transcript_job */
  kind: string;
  videoId: string;
  /** Source platform: youtube | tiktok | instagram | file. */
  platform: string | null;
  /** Item title, or the post caption on TikTok and Instagram. */
  title: string | null;
  /** Canonical URL of the item, when known. Accepted as-is by `transcripts.video()`. */
  url: string | null;
  /**
   * The creator, as the platform names them: a YouTube channel name, a TikTok
   * @handle, an Instagram username, the uploader for a file. Same field as
   * the listing rows.
   */
  channel: string | null;
  /** Media length in seconds, when the source reports it. */
  duration: number | null;
  /** The caption track's language code, or the language detected during AI transcription. */
  language: string | null;
  /**
   * Poster image. TikTok and Instagram serve signed, expiring URLs, so copy
   * the image rather than hotlinking it.
   */
  thumbnailUrl: string | null;
  /** Where the words came from: "captions" or "audio" (AI transcription). Null on a 202. */
  source: "captions" | "audio" | null;
  text: string | null;
  segments: Segment[];
  /** The transcript as Markdown with a timestamped link at each paragraph. Set only when requested (`markdown: true`, beta). */
  markdown: string | null;
  /** The transcript in pieces for an embedding model. Set only when requested (`chunks`, beta). */
  chunks: Chunk[] | null;
  /** Whether the segments carry `words`. Set only when requested (`timestamps: "word"`); null otherwise. */
  wordTimestamps: boolean | null;
  usage: Usage | null;
  // Envelope-level fields, lifted onto the model so an async job round-trips as
  // one object (the API returns them beside `data`, not inside it).
  /** processing | completed | failed. Only set on async transcription jobs. */
  status: string | null;
  jobId: string | null;
  /** Path to poll for the finished transcript. */
  pollUrl: string | null;
}

/** Engagement counts on a list row, where the source exposes them. */
export interface VideoStats {
  plays: number | null;
}

/**
 * A video reference from a channel/playlist/search list (metadata only).
 *
 * `url` is accepted as-is by `transcripts.video()` and `batch()`, whatever
 * the platform. The platform is not repeated per row: `VideoList.platform`
 * says it.
 */
export interface Video {
  videoId: string;
  /** Canonical URL of the item; pass it straight to `transcripts.video()`. */
  url: string | null;
  title: string | null;
  /**
   * @deprecated The API stopped sending poster images on 2026-09-08 (callers
   * list to fetch transcripts, not to render galleries). Always null on v2.
   */
  thumbnailUrl: string | null;
  duration: number | null;
  channel: string | null;
  /**
   * ISO-8601 upload time. Exact for TikTok and Instagram;
   * approximate on YouTube, whose listings only say "2 days ago", so it is
   * exact to the day for recent videos and up to a year off for old ones.
   */
  publishedAt: string | null;
  stats: VideoStats | null;
  /**
   * Set when `transcripts.search()` passed `transcripts` (API beta): this
   * video's transcript in the shape of a batch entry (`outcome` ok,
   * processing or error, then text, segments, markdown or chunks as asked).
   * Null otherwise.
   */
  transcript: BatchResult | null;
}

/** Where a listing's rows come from. */
export type ListPlatform = "youtube" | "tiktok" | "instagram";

/** A paginated list of videos. */
export interface VideoList {
  kind: "video_list";
  /** Which listing produced the page: channel, playlist or search. */
  source: string;
  /** The platform the rows came from (the `platform` option on search, detected from the URL on channel and playlist). */
  platform: ListPlatform | null;
  videos: Video[];
  /** The channel being listed: first page of a YouTube channel only; null otherwise. */
  channel: ChannelDetails | null;
  /** A caveat about the listing, such as a tab the channel does not have. */
  notice: string | null;
  nextCursor: string | null;
  usage: Usage | null;
}

/** The channel a YouTube listing is of. */
export interface ChannelDetails {
  channelId: string;
  /** Accepted as-is by `transcripts.channel()`. */
  url: string | null;
  handle: string | null;
  title: string | null;
  /** Rounded, as YouTube shows it. null when hidden. */
  subscribers: number | null;
  /** Rounded from 1,000 up. */
  videoCount: number | null;
  description: string | null;
  avatarUrl: string | null;
}

/** A playlist row. Its `url` is accepted as-is by `transcripts.playlist()`. */
export interface Playlist {
  playlistId: string;
  url: string | null;
  title: string | null;
  channel: string | null;
  videoCount: number | null;
}

/** A channel row from a search. Its `url` is accepted as-is by `transcripts.channel()`. */
export interface Channel {
  channelId: string;
  url: string | null;
  handle: string | null;
  title: string | null;
  subscribers: number | null;
  /** Currently always null: YouTube's channel results do not show it. */
  videoCount: number | null;
  description: string | null;
}

/** A page of playlists: a channel's playlists or podcasts tab, or a playlist search. */
export interface PlaylistList {
  kind: "playlist_list";
  /** "channel" or "search". */
  source: string;
  platform: ListPlatform | null;
  playlists: Playlist[];
  channel: ChannelDetails | null;
  notice: string | null;
  nextCursor: string | null;
  usage: Usage | null;
}

/** A page of channels from a search. */
export interface ChannelList {
  kind: "channel_list";
  source: string;
  platform: ListPlatform | null;
  channels: Channel[];
  notice: string | null;
  nextCursor: string | null;
  usage: Usage | null;
}

/**
 * One video's result inside a batch response.
 *
 * An entry with no caption track is transcribed from its audio: it comes back
 * as outcome "processing" with a `jobId`, costs nothing on this call, and is
 * charged on delivery at the audio rate. Re-send the same batch once it has
 * finished (the text then returns normally), or poll `transcripts.job(jobId)`.
 */
export interface BatchResult {
  videoId: string;
  /** ok | processing | error */
  outcome: "ok" | "processing" | "error";
  /** The failure, on outcome "error": the same block a request-level error carries. */
  error: ApiErrorBlock | null;
  /** Set when outcome is "processing": the async transcription job to poll. */
  jobId: string | null;
  /** Path to poll for the finished transcript. Set alongside `jobId`. */
  pollUrl: string | null;
  /** The transcript's metadata (same fields as {@link Transcript}) on outcome "ok"; null otherwise. */
  title: string | null;
  /** Canonical URL of the item, when known. Accepted as-is by `transcripts.video()`. */
  url: string | null;
  /**
   * The creator, as the platform names them: a YouTube channel name, a TikTok
   * @handle, an Instagram username, the uploader for a file. Same field as
   * the listing rows.
   */
  channel: string | null;
  /** Media length in seconds, when the source reports it. */
  duration: number | null;
  /** The caption track's language code, or the language detected during AI transcription. */
  language: string | null;
  /**
   * Poster image. TikTok and Instagram serve signed, expiring URLs, so copy
   * the image rather than hotlinking it.
   */
  thumbnailUrl: string | null;
  /** "captions" or "audio" on outcome "ok". */
  source: "captions" | "audio" | null;
  text: string | null;
  segments: Segment[] | null;
  /** On outcome "ok" when the batch asked for `markdown` (beta). */
  markdown: string | null;
  /** On outcome "ok" when the batch asked for `chunks` (beta). */
  chunks: Chunk[] | null;
  bytes: number;
}

/**
 * The API's error block, as it appears on a failed batch entry or a failed
 * job. Request-level failures throw {@link APIError} with the same fields.
 */
export interface ApiErrorBlock {
  code: string;
  /** Stable numeric code; the thousands digit is the family (5xxx = retry). */
  number: number | null;
  message: string;
  docs: string | null;
  /** The request change that would succeed, e.g. `{ mode: "audio" }`. */
  retryWith: Record<string, unknown> | null;
  details: Record<string, unknown> | null;
}

/** Result of a batch fetch. */
export interface BatchResponse {
  kind: "transcript_batch";
  results: BatchResult[];
  usage: Usage | null;
}

/** The account behind the API key, from `/me`. */
export interface Me {
  kind: "me";
  userId: string;
  /** Remaining credit balance. */
  credits: number;
  usage: Usage | null;
}

/**
 * A polled transcription job: a {@link Transcript} plus why it failed, if it did.
 *
 * It extends Transcript rather than wrapping one so the poll loop reads the
 * same whether the transcript arrived synchronously or via a job, and so the
 * completed job can be handed to anything that takes a Transcript.
 *
 * "failed" is a normal outcome here rather than an HTTP error: the endpoint
 * answers 200 in all three states and `status` carries the meaning.
 */
export interface TranscriptJob extends Transcript {
  /** Why the job failed. Only present when `status` is "failed". */
  error: ApiErrorBlock | null;
  /** How far a processing job is; null otherwise. */
  progress: JobProgress | null;
}

/** Progress of a transcription job that is still processing. */
export interface JobProgress {
  /** queued | starting | audio | transcribing | finishing */
  stage: string;
  /** 0 to 99. */
  percent: number;
  queuePosition: number | null;
  piecesDone: number | null;
  piecesTotal: number | null;
  bytesDownloaded: number | null;
  bytesTotal: number | null;
}

/** The public health-check body. */
export interface Health {
  status: string;
  service: string;
  version: string;
  time: string;
}

// ── Wire helpers ──────────────────────────────────────────────────────────────

type Wire = Record<string, unknown>;

function obj(value: unknown): Wire {
  return value && typeof value === "object" ? (value as Wire) : {};
}

/** Read the first present key (supports both snake_case and camelCase wire names). */
function pick(source: Wire, ...keys: string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) return source[key];
  }
  return undefined;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function strOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function numOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function normalizeSegment(raw: unknown): Segment {
  const s = obj(raw);
  const speaker = numOrNull(s.speaker);
  return {
    start: num(s.start),
    duration: num(s.duration),
    text: str(s.text),
    ...(speaker != null ? { speaker } : {}),
    ...(Array.isArray(s.words)
      ? { words: s.words.map((w) => ({ text: str(obj(w).text), start: numOrNull(obj(w).start) })) }
      : {}),
  };
}

function normalizeChunks(raw: unknown): Chunk[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.map((c) => {
    const o = obj(c);
    return {
      index: num(pick(o, "index")),
      text: str(pick(o, "text")),
      start: numOrNull(pick(o, "start")),
      end: numOrNull(pick(o, "end")),
      url: strOrNull(pick(o, "url")),
      tokens: num(pick(o, "tokens")),
    };
  });
}

function normalizeSegments(raw: unknown): Segment[] {
  return Array.isArray(raw) ? raw.map(normalizeSegment) : [];
}

export function normalizeUsage(env: Wire): Usage | null {
  const raw = env.usage;
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Wire;
  return {
    creditsSpent: num(pick(u, "creditsSpent", "credits_spent")),
    balance: numOrNull(pick(u, "balance")),
    bytes: num(pick(u, "bytes")),
  };
}

const LIST_PLATFORMS: ReadonlySet<string> = new Set(["youtube", "tiktok", "instagram"]);

function normalizeStats(raw: unknown): VideoStats | null {
  if (!raw || typeof raw !== "object") return null;
  return { plays: numOrNull(pick(obj(raw), "plays")) };
}

export function normalizeVideo(raw: unknown): Video {
  const v = obj(raw);
  return {
    videoId: str(pick(v, "videoId", "video_id")),
    url: strOrNull(pick(v, "url")),
    title: strOrNull(pick(v, "title")),
    thumbnailUrl: strOrNull(pick(v, "thumbnailUrl", "thumbnail_url")),
    duration: numOrNull(pick(v, "duration")),
    channel: strOrNull(pick(v, "channel")),
    publishedAt: strOrNull(pick(v, "publishedAt", "published_at")),
    stats: normalizeStats(v.stats),
    transcript: v.transcript && typeof v.transcript === "object" ? normalizeBatchResult(v.transcript) : null,
  };
}

/**
 * Parse a `{ data, usage }` transcript envelope.
 *
 * `data` is null while an async job is still processing, which `obj()` already
 * absorbs, so a 202 parses into a Transcript carrying only its job fields.
 */
export function normalizeTranscript(env: Wire): Transcript {
  const d = obj(env.data);
  return {
    // Trust the wire kind: a 202 says "transcript_job", a finished one says
    // "transcript".
    kind: str(pick(d, "kind")) || "transcript",
    videoId: str(pick(d, "videoId", "video_id")),
    platform: strOrNull(pick(d, "platform")),
    title: strOrNull(pick(d, "title")),
    url: strOrNull(pick(d, "url")),
    channel: strOrNull(pick(d, "channel")),
    duration: numOrNull(pick(d, "duration")),
    language: strOrNull(pick(d, "language")),
    thumbnailUrl: strOrNull(pick(d, "thumbnailUrl", "thumbnail_url")),
    source: normalizeSource(pick(d, "source")),
    text: strOrNull(pick(d, "text")),
    segments: normalizeSegments(d.segments),
    markdown: strOrNull(pick(d, "markdown")),
    chunks: normalizeChunks(d.chunks),
    wordTimestamps: typeof d.word_timestamps === "boolean" ? d.word_timestamps : null,
    usage: normalizeUsage(env),
    status: strOrNull(pick(env, "status")),
    jobId: strOrNull(pick(env, "jobId", "job_id")),
    pollUrl: strOrNull(pick(env, "pollUrl", "poll_url")),
  };
}

/** Parse a `{ data, usage }` video-list envelope. */
export function normalizeVideoList(env: Wire): VideoList {
  const d = obj(env.data);
  const videos = Array.isArray(d.videos) ? d.videos.map(normalizeVideo) : [];
  return {
    kind: "video_list",
    source: str(pick(d, "source")),
    platform: normalizePlatform(d),
    videos,
    channel: normalizeChannelDetails(d.channel),
    notice: strOrNull(pick(d, "notice")),
    nextCursor: strOrNull(pick(d, "nextCursor", "next_cursor")),
    usage: normalizeUsage(env),
  };
}

function normalizePlatform(d: Wire): ListPlatform | null {
  const platform = str(pick(d, "platform"));
  return LIST_PLATFORMS.has(platform) ? (platform as ListPlatform) : null;
}

function normalizeChannel(raw: unknown): Channel {
  const c = obj(raw);
  return {
    channelId: str(pick(c, "channelId", "channel_id")),
    url: strOrNull(pick(c, "url")),
    handle: strOrNull(pick(c, "handle")),
    title: strOrNull(pick(c, "title")),
    subscribers: numOrNull(pick(c, "subscribers")),
    videoCount: numOrNull(pick(c, "videoCount", "video_count")),
    description: strOrNull(pick(c, "description")),
  };
}

function normalizeChannelDetails(raw: unknown): ChannelDetails | null {
  if (!raw || typeof raw !== "object") return null;
  return { ...normalizeChannel(raw), avatarUrl: strOrNull(pick(obj(raw), "avatarUrl", "avatar_url")) };
}

function normalizePlaylist(raw: unknown): Playlist {
  const p = obj(raw);
  return {
    playlistId: str(pick(p, "playlistId", "playlist_id")),
    url: strOrNull(pick(p, "url")),
    title: strOrNull(pick(p, "title")),
    channel: strOrNull(pick(p, "channel")),
    videoCount: numOrNull(pick(p, "videoCount", "video_count")),
  };
}

/** Parse a `{ data, usage }` playlist-list envelope. */
export function normalizePlaylistList(env: Wire): PlaylistList {
  const d = obj(env.data);
  return {
    kind: "playlist_list",
    source: str(pick(d, "source")),
    platform: normalizePlatform(d),
    playlists: Array.isArray(d.playlists) ? d.playlists.map(normalizePlaylist) : [],
    channel: normalizeChannelDetails(d.channel),
    notice: strOrNull(pick(d, "notice")),
    nextCursor: strOrNull(pick(d, "nextCursor", "next_cursor")),
    usage: normalizeUsage(env),
  };
}

/** Parse a `{ data, usage }` channel-list envelope. */
export function normalizeChannelList(env: Wire): ChannelList {
  const d = obj(env.data);
  return {
    kind: "channel_list",
    source: str(pick(d, "source")),
    platform: normalizePlatform(d),
    channels: Array.isArray(d.channels) ? d.channels.map(normalizeChannel) : [],
    notice: strOrNull(pick(d, "notice")),
    nextCursor: strOrNull(pick(d, "nextCursor", "next_cursor")),
    usage: normalizeUsage(env),
  };
}

/** Parse a `{ data, usage }` account envelope. */
export function normalizeMe(env: Wire): Me {
  const d = obj(env.data);
  return {
    kind: "me",
    userId: str(pick(d, "userId", "user_id")),
    credits: num(pick(d, "credits")),
    usage: normalizeUsage(env),
  };
}

/**
 * Parse a job-poll envelope: a transcript envelope that may also carry an
 * `error` block, which a failed job delivers at HTTP 200 alongside `ok: false`.
 */
export function normalizeJob(env: Wire): TranscriptJob {
  return { ...normalizeTranscript(env), error: normalizeErrorBlock(env.error), progress: normalizeProgress(env.progress) };
}

function normalizeProgress(raw: unknown): JobProgress | null {
  if (!raw || typeof raw !== "object") return null;
  const p = obj(raw);
  return {
    stage: str(p.stage),
    percent: num(p.percent),
    queuePosition: numOrNull(p.queue_position),
    piecesDone: numOrNull(p.pieces_done),
    piecesTotal: numOrNull(p.pieces_total),
    bytesDownloaded: numOrNull(p.bytes_downloaded),
    bytesTotal: numOrNull(p.bytes_total),
  };
}

function normalizeSource(raw: unknown): "captions" | "audio" | null {
  return raw === "captions" || raw === "audio" ? raw : null;
}

/** The API's error block (batch entries, failed jobs); null when absent. */
export function normalizeErrorBlock(raw: unknown): ApiErrorBlock | null {
  if (raw == null || typeof raw !== "object") return null;
  const e = obj(raw);
  const number = pick(e, "number");
  const retryWith = pick(e, "retryWith", "retry_with");
  const details = pick(e, "details");
  return {
    code: str(pick(e, "code")),
    number: typeof number === "number" ? number : null,
    message: str(pick(e, "message")),
    docs: strOrNull(pick(e, "docs")),
    retryWith: retryWith && typeof retryWith === "object" ? (retryWith as Record<string, unknown>) : null,
    details: details && typeof details === "object" ? (details as Record<string, unknown>) : null,
  };
}

/** Parse a `{ data, usage }` batch envelope. */
export function normalizeBatch(env: Wire): BatchResponse {
  const d = obj(env.data);
  const rawResults = Array.isArray(d.results) ? d.results : [];
  const results: BatchResult[] = rawResults.map(normalizeBatchResult);
  return { kind: "transcript_batch", results, usage: normalizeUsage(env) };
}

/** One batch entry, or a search row's `transcript` (the same shape without videoId). */
export function normalizeBatchResult(raw: unknown): BatchResult {
  const r = obj(raw);
  const segments = r.segments;
  const outcome = str(pick(r, "outcome"));
  return {
    videoId: str(pick(r, "videoId", "video_id")),
    outcome: outcome === "ok" || outcome === "processing" ? outcome : "error",
    error: normalizeErrorBlock(r.error),
    jobId: strOrNull(pick(r, "jobId", "job_id")),
    pollUrl: strOrNull(pick(r, "pollUrl", "poll_url")),
    title: strOrNull(pick(r, "title")),
    url: strOrNull(pick(r, "url")),
    channel: strOrNull(pick(r, "channel")),
    duration: numOrNull(pick(r, "duration")),
    language: strOrNull(pick(r, "language")),
    thumbnailUrl: strOrNull(pick(r, "thumbnailUrl", "thumbnail_url")),
    source: normalizeSource(pick(r, "source")),
    text: strOrNull(pick(r, "text")),
    segments: Array.isArray(segments) ? normalizeSegments(segments) : null,
    markdown: strOrNull(pick(r, "markdown")),
    chunks: normalizeChunks(r.chunks),
    bytes: num(pick(r, "bytes")),
  };
}
