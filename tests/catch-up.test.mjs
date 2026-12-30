import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TranscriptFetch, APIError, APITimeoutError, IdempotencyConflictError } from '../dist/index.js';

// Channel jobs, playlist and channel lists, word times and job progress, on fake responses.
function setup(...replies) {
  const requests = [];
  const client = new TranscriptFetch({ apiKey: 'test-only', baseUrl: 'https://example.test', maxRetries: 0,
    fetch: async (url, init) => {
      requests.push({ url: new URL(url), method: init.method, body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers });
      const reply = replies[Math.min(requests.length, replies.length) - 1];
      return new Response(JSON.stringify(reply.body ?? { ok: true, request_id: 'r', ...reply }), { status: reply.status ?? 200 });
    } });
  return { client, requests };
}
const job = (over = {}) => ({ data: { kind: 'channel_job', id: 'cjob_1', status: 'running', channel: '@c', platform: 'youtube', options: {}, max_videos: 500,
  transcripts: { mode: 'captions', timestamps: false, chunks: { max_tokens: 500, overlap_tokens: 50 } }, listed: 2, completed: 1, failed: 0, processing: 0, credits_spent: 2,
  error: null, created_at: '2026-10-21T10:00:00Z', poll_url: '/api/v2/jobs/channel/cjob_1', something_new: 1, ...over } });

test('create sends wire names, answers 202 and returns the webhook secret', async () => {
  const { client, requests } = setup({ status: 202, ...job({ status: 'queued', webhook_secret: 'whsec_x' }) });
  const created = await client.channelJobs.create('@c', { maxVideos: 500, sinceVideoId: 'v', transcripts: { timestamps: false, chunks: { maxTokens: 300 }, language: 'en' }, idempotencyKey: 'k' });
  assert.deepEqual(requests[0].body, { channel: '@c', since_video_id: 'v', max_videos: 500, transcripts: { timestamps: false, chunks: { max_tokens: 300 }, language: 'en' } });
  assert.equal(requests[0].headers['Idempotency-Key'], 'k');
  assert.equal(created.status, 'queued');
  assert.equal(created.webhookSecret, 'whsec_x');
  assert.equal(created.maxVideos, 500);
  assert.deepEqual(created.transcripts.chunks, { maxTokens: 500, overlapTokens: 50 });
  assert.deepEqual(created.results, []);
});

test('results follows cursors and keeps pending, expired and error entries apart', async () => {
  const { client, requests } = setup(
    job({ results: [{ video_id: 'a', outcome: 'ok', text: 't' }, { video_id: 'b', outcome: 'pending' }], next_cursor: '2' }),
    job({ status: 'completed', results: [{ video_id: 'c', outcome: 'ok', expired: true }, { video_id: 'd', outcome: 'error', error: { code: 'no_captions', number: 4101, message: 'none' } }], next_cursor: null }),
  );
  const results = [];
  for await (const r of client.channelJobs.results('cjob_1', { limit: 2 })) results.push(r);
  assert.deepEqual(results.map((r) => [r.videoId, r.outcome, r.expired]), [['a', 'ok', false], ['b', 'pending', false], ['c', 'ok', true], ['d', 'error', false]]);
  assert.equal(results[3].error.code, 'no_captions');
  assert.equal(requests[0].url.search, '?limit=2');
  assert.equal(requests[1].url.searchParams.get('cursor'), '2');
});

test('wait polls to a finished status and returns a failed job without throwing', async () => {
  const { client, requests } = setup(job({ status: 'queued' }), job(), job({ status: 'failed', error: { code: 'insufficient_credits', number: 2001, message: 'out' } }));
  const done = await client.channelJobs.wait('cjob_1', { pollIntervalMs: 1 });
  assert.equal(requests.length, 3);
  assert.equal(done.status, 'failed');
  assert.equal(done.error.code, 'insufficient_credits');
});

test('wait gives up after its timeout', async () => {
  const { client } = setup(job());
  await assert.rejects(() => client.channelJobs.wait('cjob_1', { timeoutMs: 20, pollIntervalMs: 5 }), APITimeoutError);
});

test('list parses jobs; the job limit is an API error, not an idempotency conflict', async () => {
  const listed = setup({ data: { kind: 'channel_job_list', jobs: [job().data] } });
  assert.equal((await listed.client.channelJobs.list()).jobs[0].creditsSpent, 2);
  const full = setup({ status: 409, body: { ok: false, error: { code: 'job_limit_reached', number: 2004, message: 'full', details: { max: 1, current: 1 } } } });
  await assert.rejects(() => full.client.channelJobs.create('@c'), (e) => e instanceof APIError && !(e instanceof IdempotencyConflictError) && e.details.max === 1);
});

test('playlist and channel lists, channel details and notice', async () => {
  const playlists = setup({ data: { kind: 'playlist_list', source: 'channel', platform: 'youtube', channel: { channelId: 'UC1', title: 'C', avatarUrl: 'a' }, playlists: [{ playlistId: 'PL1', url: 'u', videoCount: 4 }], next_cursor: 'n' } });
  const p = await playlists.client.transcripts.channelPlaylists('@c');
  assert.deepEqual(playlists.requests[0].body, { channel: '@c', tab: 'playlists' });
  assert.equal(p.playlists[0].videoCount, 4);
  assert.equal(p.channel.avatarUrl, 'a');
  assert.equal(p.nextCursor, 'n');

  const channels = setup({ data: { kind: 'channel_list', source: 'search', platform: 'youtube', channels: [{ channelId: 'UC1', handle: '@c', subscribers: 12, videoCount: null }] } });
  const c = await channels.client.transcripts.searchChannels('q');
  assert.deepEqual(channels.requests[0].body, { query: 'q', type: 'channel' });
  assert.equal(c.channels[0].subscribers, 12);

  const videos = setup({ data: { kind: 'video_list', videos: [], notice: 'This channel has no Live tab.' } });
  const v = await videos.client.transcripts.channel('@c', { tab: 'live' });
  assert.equal(v.notice, 'This channel has no Live tab.');
  assert.equal(v.channel, null);
});

test('word times parse, and a processing job reports progress', async () => {
  const words = setup({ data: { kind: 'transcript', video_id: 'v', word_timestamps: true, segments: [{ start: 0, duration: 1, text: 'a b', words: [{ text: 'a', start: 0.1 }, { text: 'b', start: null }] }] } });
  const t = await words.client.transcripts.video('v', { timestamps: 'word' });
  assert.equal(t.wordTimestamps, true);
  assert.deepEqual(t.segments[0].words, [{ text: 'a', start: 0.1 }, { text: 'b', start: null }]);

  const polling = setup({ body: { ok: true, status: 'processing', job_id: 'j', data: null, progress: { stage: 'transcribing', percent: 40, pieces_done: 2, pieces_total: 5 } } });
  const j = await polling.client.transcripts.job('j').catch((e) => e);
  assert.equal(j.progress.percent, 40);
  assert.equal(j.progress.piecesTotal, 5);
});
