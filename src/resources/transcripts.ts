/**
 * The `transcripts` resource: video / batch / channel / playlist / search /
 * job, plus auto-paginating async iterators.
 */

import type { TranscriptFetch } from "../client";
import {
  type ListPlatform,
  normalizeBatch,
  normalizeChannelList,
  normalizePlaylistList,
  type ChannelList,
  type PlaylistList,
  normalizeJob,
  normalizeTranscript,
  normalizeVideoList,
  type BatchResponse,
  type Transcript,
  type TranscriptJob,
  type Video,
  type VideoList, chunksWire, searchTranscriptsWire, type ChunkOptions, type SearchTranscriptOptions } from "../models";

const VIDEO = "/api/v2/transcripts/video";
const CHANNEL = "/api/v2/transcripts/channel";
const PLAYLIST = "/api/v2/transcripts/playlist";
const SEARCH = "/api/v2/transcripts/search";
const BATCH = "/api/v2/transcripts/batch";
const JOBS = "/api/v2/transcripts/jobs";

export interface VideoOptions {
  mode?: "auto" | "captions" | "audio";
  /** false returns `text` alone; "word" adds a start time for each word where it can. */
  timestamps?: boolean | "word";
  /**
   * YouTube and TikTok: which caption track, as a code such as "en" or "pt-BR",
   * or "original" for the spoken language. Left out, you get the spoken language.
   */
  language?: string;
  /** Add `markdown`: the transcript with a timestamped link at each paragraph (API beta, free). */
  markdown?: boolean;
  /** Add `chunks`: pieces for an embedding model, each linking to its moment (API beta, free). */
  chunks?: ChunkOptions;
  callbackUrl?: string;
  idempotencyKey?: string;
}

/** Options for the paginated list endpoints (channel, playlist, search). */
export interface ListOptions {
  /** Page size. */
  limit?: number;
  /** Opaque cursor from a previous page's `nextCursor`. */
  cursor?: string;
  /** Override the auto-generated Idempotency-Key. */
  idempotencyKey?: string;
}

/** Options for {@link Transcripts.channel}. All but the page options are YouTube only, except `sinceVideoId`. */
export interface ChannelOptions extends ListOptions {
  /** Which tab to list. Defaults to videos. For playlists and podcasts use `channelPlaylists()`. */
  tab?: "videos" | "shorts" | "live";
  /** Defaults to newest. */
  sort?: "newest" | "popular" | "oldest";
  /** Search inside the channel. Leave `tab` and `sort` unset. */
  query?: string;
  /** Only videos newer than this one (newest first). Costs 1 credit whether or not it finds any. */
  sinceVideoId?: string;
}

/** Options for {@link Transcripts.channelPlaylists}. */
export interface ChannelPlaylistsOptions extends ListOptions {
  /** Defaults to "playlists". */
  tab?: "playlists" | "podcasts";
}

/** Options for {@link Transcripts.searchChannels} and {@link Transcripts.searchPlaylists} (YouTube). */
export interface TypedSearchOptions extends ListOptions {
  platform?: "youtube";
  sort?: "relevance" | "views";
}

/** Options for {@link Transcripts.search}: a list page plus where to search. */
export interface SearchOptions extends ListOptions {
  /**
   * Where to search. Defaults to YouTube. Every result's `url` is accepted
   * by `video()` and `batch()` as-is.
   */
  platform?: ListPlatform;
  /** YouTube only: videos uploaded within this window. */
  uploadDate?: "hour" | "today" | "week" | "month" | "year";
  /** YouTube only: short is under 4 minutes, long is over 20. */
  duration?: "short" | "medium" | "long";
  /** YouTube only. Defaults to relevance. */
  sort?: "relevance" | "views";
  /** YouTube only: true keeps only videos with captions. */
  captions?: boolean;
  /** Add each result's transcript to its row, in one call (API beta). */
  transcripts?: SearchTranscriptOptions;
}

function listBody(key: string, value: string, options: ListOptions & { platform?: ListPlatform }): Record<string, unknown> {
  const body: Record<string, unknown> = { [key]: value };
  if (options.limit != null) body["limit"] = options.limit;
  if (options.cursor != null) body["cursor"] = options.cursor;
  if (options.platform != null) body["platform"] = options.platform;
  return body;
}

function channelBody(channel: string, options: ChannelOptions): Record<string, unknown> {
  return {
    ...listBody("channel", channel, options),
    tab: options.tab,
    sort: options.sort,
    query: options.query,
    since_video_id: options.sinceVideoId,
  };
}

function searchBody(query: string, options: SearchOptions): Record<string, unknown> {
  return {
    ...listBody("query", query, options),
    upload_date: options.uploadDate,
    duration: options.duration,
    sort: options.sort,
    captions: options.captions,
  };
}

export class Transcripts {
  constructor(private readonly client: TranscriptFetch) {}

  /**
   * Fetch a single transcript (text + timestamped segments).
   *
   * Accepts a YouTube, TikTok or Instagram URL, a bare YouTube video ID, or a
   * direct media file URL. The string is passed through to the API untouched,
   * so newly supported inputs work without an SDK upgrade.
   *
   * A source with no captions is transcribed from its audio, and the result
   * comes back as a job: `status` is "processing" and `jobId` is set, with no
   * text yet. Poll {@link job} with that id until it reports "completed".
   */
  async video(video: string, options: VideoOptions = {}): Promise<Transcript> {
    const env = await this.client.request("POST", VIDEO, {
      body: {
        video,
        mode: options.mode,
        language: options.language,
        timestamps: options.timestamps,
        markdown: options.markdown,
        chunks: chunksWire(options.chunks),
        callback_url: options.callbackUrl,
      },
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
    });
    return normalizeTranscript(env);
  }

  /** List a channel's videos (metadata only), one page. */
  async channel(channel: string, options: ChannelOptions = {}): Promise<VideoList> {
    const env = await this.client.request("POST", CHANNEL, {
      body: channelBody(channel, options),
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
    });
    return normalizeVideoList(env);
  }

  /** List a YouTube channel's playlists or podcasts, one page. */
  async channelPlaylists(channel: string, options: ChannelPlaylistsOptions = {}): Promise<PlaylistList> {
    const env = await this.client.request("POST", CHANNEL, {
      body: { ...listBody("channel", channel, options), tab: options.tab ?? "playlists" },
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
    });
    return normalizePlaylistList(env);
  }

  /** List a playlist's videos (metadata only), one page. */
  async playlist(playlist: string, options: ListOptions = {}): Promise<VideoList> {
    const env = await this.client.request("POST", PLAYLIST, {
      body: listBody("playlist", playlist, options),
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
    });
    return normalizeVideoList(env);
  }

  /**
   * Keyword search, one page of results (metadata only). YouTube by default;
   * pass `platform` for TikTok or Instagram.
   */
  async search(query: string, options: SearchOptions = {}): Promise<VideoList> {
    const body = searchBody(query, options);
    if (options.transcripts != null) body["transcripts"] = searchTranscriptsWire(options.transcripts);
    const env = await this.client.request("POST", SEARCH, {
      body,
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
    });
    return normalizeVideoList(env);
  }

  /** Find YouTube channels by keyword, one page. */
  async searchChannels(query: string, options: TypedSearchOptions = {}): Promise<ChannelList> {
    return normalizeChannelList(await this.typedSearch("channel", query, options));
  }

  /** Find YouTube playlists by keyword, one page. */
  async searchPlaylists(query: string, options: TypedSearchOptions = {}): Promise<PlaylistList> {
    return normalizePlaylistList(await this.typedSearch("playlist", query, options));
  }

  private typedSearch(type: "channel" | "playlist", query: string, options: TypedSearchOptions) {
    return this.client.request("POST", SEARCH, {
      body: { ...listBody("query", query, options), type, sort: options.sort },
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
    });
  }

  /**
   * Fetch up to 50 transcripts in one call. Same accepted inputs as
   * {@link video}. Charges 1 credit per successfully fetched transcript;
   * failed entries are free.
   *
   * Entries with no caption track are transcribed from their audio by default:
   * those come back as outcome "processing" with a `jobId`, cost nothing on
   * this call, and are charged on delivery at the audio rate. Re-send the same
   * batch once they have finished (the text then returns normally), or poll
   * {@link job} - polling is optional. Pass `mode: "captions"` to keep the old
   * behaviour and have captionless entries fail as no_transcript instead.
   * ("audio" is not accepted on batch - use {@link video} per source to force
   * transcription.)
   */
  async batch(
    videoIds: string[],
    options: {
      mode?: "auto" | "captions";
      /** YouTube and TikTok: a caption language code, or "original", for every entry. */
      language?: string;
      markdown?: boolean;
      chunks?: ChunkOptions;
      idempotencyKey?: string;
    } = {},
  ): Promise<BatchResponse> {
    const body: Record<string, unknown> = { video_ids: videoIds };
    if (options.language != null) body["language"] = options.language;
    if (options.mode != null) body["mode"] = options.mode;
    if (options.markdown != null) body["markdown"] = options.markdown;
    if (options.chunks != null) body["chunks"] = chunksWire(options.chunks);
    const env = await this.client.request("POST", BATCH, {
      body,
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
    });
    return normalizeBatch(env);
  }

  /**
   * Poll an async transcription job by id. Free: credits are charged once, on
   * delivery.
   *
   * Returns the same shape {@link video} does, plus an `error` block. A failed
   * job comes back as status "failed" rather than as a thrown error, because
   * the request itself succeeded.
   *
   * ```ts
   * let t = await tf.transcripts.video("https://example.com/episode.mp3");
   * while (t.status === "processing") {
   *   await new Promise((r) => setTimeout(r, 5000));
   *   t = await tf.transcripts.job(t.jobId!);
   * }
   * console.log(t.text);
   * ```
   */
  async job(jobId: string): Promise<TranscriptJob> {
    const env = await this.client.request("GET", `${JOBS}/${encodeURIComponent(jobId)}`, {
      allowFailureEnvelope: true,
    });
    return normalizeJob(env);
  }

  // ── Auto-paginating iterators ───────────────────────────────────────────────

  /** Iterate every video in a channel, transparently following cursors. */
  iterChannel(
    channel: string,
    options: Omit<ChannelOptions, "cursor" | "idempotencyKey"> = {},
  ): AsyncGenerator<Video> {
    return this.paginate((cursor) => this.channel(channel, { ...options, cursor, idempotencyKey: undefined }));
  }

  /** Iterate every video in a playlist, transparently following cursors. */
  iterPlaylist(playlist: string, options: { limit?: number } = {}): AsyncGenerator<Video> {
    return this.paginate((cursor) => this.playlist(playlist, { limit: options.limit, cursor }));
  }

  /** Iterate every search result, transparently following cursors. */
  iterSearch(
    query: string,
    options: Omit<SearchOptions, "cursor" | "idempotencyKey" | "transcripts"> = {},
  ): AsyncGenerator<Video> {
    const { limit, platform, uploadDate, duration, sort, captions } = options;
    return this.paginate((cursor) =>
      this.search(query, { limit, platform, uploadDate, duration, sort, captions, cursor }),
    );
  }

  private async *paginate(
    fetchPage: (cursor: string | undefined) => Promise<VideoList>,
  ): AsyncGenerator<Video> {
    let cursor: string | undefined;
    for (;;) {
      const page = await fetchPage(cursor);
      for (const video of page.videos) yield video;
      if (!page.nextCursor) return;
      cursor = page.nextCursor;
    }
  }
}
