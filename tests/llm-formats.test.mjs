import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TranscriptFetch } from '../dist/index.js';

// markdown and chunks (API beta): what the SDK sends and how it parses them.
function setup(data) {
  const requests = [];
  const client = new TranscriptFetch({ apiKey: 'test-only', baseUrl: 'https://example.test', maxRetries: 0,
    fetch: async (url, init) => {
      requests.push({ url: new URL(url), method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
      return new Response(JSON.stringify({ ok: true, request_id: 'r', data, usage: { credits_spent: 1, balance: 9, bytes: 0 } }), { status: 200 });
    } });
  return { client, requests };
}
const CHUNK = { index: 0, text: 'This is a 3.', start: 4.22, end: 139.18, url: 'https://www.youtube.com/watch?v=aircAruvnKk&t=4s', tokens: 494 };
const TRANSCRIPT = { kind: 'transcript', video_id: 'aircAruvnKk', url: 'https://www.youtube.com/watch?v=aircAruvnKk', platform: 'youtube', title: 'T', channel: 'C', duration: 1120, language: 'en', thumbnail_url: null, source: 'captions', text: 'This is a 3.' };

test('video sends markdown and chunk sizes in wire form and parses them back', async () => {
  const { client, requests } = setup({ ...TRANSCRIPT, markdown: '# T', chunks: [CHUNK] });
  const t = await client.transcripts.video('aircAruvnKk', { timestamps: false, markdown: true, chunks: { maxTokens: 500, overlapTokens: 50 } });
  assert.deepEqual(requests[0].body, { video: 'aircAruvnKk', timestamps: false, markdown: true, chunks: { max_tokens: 500, overlap_tokens: 50 } });
  assert.equal(t.markdown, '# T');
  assert.deepEqual(t.chunks, [CHUNK]);
});

test('without them nothing new is sent and both read null', async () => {
  const { client, requests } = setup(TRANSCRIPT);
  const t = await client.transcripts.video('aircAruvnKk');
  assert.deepEqual(requests[0].body, { video: 'aircAruvnKk' });
  assert.equal(t.markdown, null);
  assert.equal(t.chunks, null);
});

test('batch sends chunks: true and each ok entry parses its chunks', async () => {
  const { client, requests } = setup({ kind: 'transcript_batch', results: [{ video_id: 'aircAruvnKk', outcome: 'ok', text: 't', segments: [], bytes: 1, chunks: [CHUNK] }] });
  const res = await client.transcripts.batch(['aircAruvnKk'], { mode: 'captions', chunks: true });
  assert.deepEqual(requests[0].body, { video_ids: ['aircAruvnKk'], mode: 'captions', chunks: true });
  assert.equal(res.results[0].chunks[0].start, 4.22);
  assert.equal(res.results[0].markdown, null);
});

test('monitors carry them on create and update, and report the sizes in effect', async () => {
  const monitor = { kind: 'monitor', id: 'mon_1', target: '@3blue1brown', transcripts: true, markdown: true, chunks: { max_tokens: 300, overlap_tokens: 50 } };
  const { client, requests } = setup(monitor);
  const m = await client.monitors.create('@3blue1brown', { transcripts: true, markdown: true, chunks: { maxTokens: 300 } });
  assert.deepEqual(requests[0].body, { target: '@3blue1brown', transcripts: true, markdown: true, chunks: { max_tokens: 300 } });
  assert.equal(m.markdown, true);
  assert.deepEqual(m.chunks, { maxTokens: 300, overlapTokens: 50 });
  await client.monitors.update('mon_1', { chunks: false });
  assert.deepEqual(requests[1].body, { chunks: false });
});

test('search sends transcripts in wire form and parses each row\'s transcript', async () => {
  const rows = [{ videoId: 'aircAruvnKk', url: 'https://www.youtube.com/watch?v=aircAruvnKk', title: 'T', transcript: { outcome: 'ok', text: 'This is a 3.', chunks: [CHUNK] } }];
  const { client, requests } = setup({ kind: 'video_list', source: 'search', platform: 'youtube', videos: rows, next_cursor: null });
  const page = await client.transcripts.search('neural networks', { limit: 3, transcripts: { timestamps: false, chunks: { maxTokens: 300 } } });
  assert.deepEqual(requests[0].body, { query: 'neural networks', limit: 3, transcripts: { timestamps: false, chunks: { max_tokens: 300 } } });
  assert.equal(page.videos[0].transcript.outcome, 'ok');
  assert.equal(page.videos[0].transcript.chunks[0].tokens, 494);
  const plain = setup({ kind: 'video_list', source: 'search', platform: 'youtube', videos: [{ videoId: 'x', url: 'u' }], next_cursor: null });
  const p2 = await plain.client.transcripts.search('q');
  assert.deepEqual(plain.requests[0].body, { query: 'q' });
  assert.equal(p2.videos[0].transcript, null);
});
