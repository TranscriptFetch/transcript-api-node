import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TranscriptFetch } from '../dist/index.js';

// api-coverage.json says which operations and fields the SDK can send. This calls
// each one against a fake fetch and fails when the file and the requests differ.
const { covers } = JSON.parse(readFileSync(new URL('../api-coverage.json', import.meta.url)));
const T = '/api/v2/transcripts';
const M = '/api/v2/monitors';
const J = '/api/v2/jobs/channel';
const page = { limit: 2, cursor: 'c' };
const delivery = { webhookUrl: 'https://example.test/h', intervalMinutes: 60, transcripts: true, markdown: true, chunks: true, name: 'n' };

// One or more calls per operation; together they must send every covered field.
const CALLS = {
  [`POST ${T}/video`]: [(tf) => tf.transcripts.video('v', { mode: 'auto', language: 'en', timestamps: 'word', markdown: true, chunks: true, callbackUrl: 'https://example.test/c' })],
  [`POST ${T}/channel`]: [
    (tf) => tf.transcripts.channel('@c', { ...page, tab: 'shorts', sort: 'popular', query: 'q', sinceVideoId: 'v' }),
    (tf) => tf.transcripts.channelPlaylists('@c', { ...page, tab: 'podcasts' }),
  ],
  [`POST ${T}/playlist`]: [(tf) => tf.transcripts.playlist('PL', page)],
  [`POST ${T}/search`]: [
    (tf) => tf.transcripts.search('q', { ...page, platform: 'youtube', uploadDate: 'week', duration: 'long', sort: 'views', captions: true, transcripts: true }),
    (tf) => tf.transcripts.searchChannels('q', { ...page, platform: 'youtube', sort: 'views' }),
    (tf) => tf.transcripts.searchPlaylists('q', page),
  ],
  [`GET ${T}/jobs/{jobId}`]: [(tf) => tf.transcripts.job('id')],
  [`POST ${T}/batch`]: [(tf) => tf.transcripts.batch(['v'], { mode: 'auto', language: 'en', markdown: true, chunks: true })],
  [`POST ${M}`]: [(tf) => tf.monitors.create('@c', { ...delivery, type: 'channel', platform: 'youtube', tab: 'videos' })],
  [`GET ${M}`]: [(tf) => tf.monitors.list({ since: 'mev_1' })],
  [`GET ${M}/{monitorId}`]: [(tf) => tf.monitors.get('id', { since: 'mev_1' })],
  [`PATCH ${M}/{monitorId}`]: [(tf) => tf.monitors.update('id', { ...delivery, status: 'paused' })],
  [`DELETE ${M}/{monitorId}`]: [(tf) => tf.monitors.delete('id')],
  [`GET ${M}/{monitorId}/events`]: [(tf) => tf.monitors.events('id', { ...page, since: 'mev_1' })],
  [`POST ${M}/{monitorId}/check`]: [(tf) => tf.monitors.check('id')],
  'GET /api/v2/me': [(tf) => tf.me()],
  'GET /api/v2/health': [(tf) => tf.health()],
  [`POST ${J}`]: [(tf) => tf.channelJobs.create('@c', { platform: 'youtube', tab: 'videos', sort: 'newest', sinceVideoId: 'v', maxVideos: 10, transcripts: true, webhookUrl: 'https://example.test/h' })],
  [`GET ${J}`]: [(tf) => tf.channelJobs.list()],
  [`GET ${J}/{channelJobId}`]: [(tf) => tf.channelJobs.get('id', page)],
  [`DELETE ${J}/{channelJobId}`]: [(tf) => tf.channelJobs.cancel('id')],
};

test('every covered operation has a call here, and no other', () => {
  assert.deepEqual(Object.keys(CALLS).sort(), Object.keys(covers).sort());
});

for (const [operation, calls] of Object.entries(CALLS)) {
  test(`${operation} sends exactly the covered fields`, async () => {
    const [method, template] = operation.split(' ');
    const path = new RegExp(`^${template.replace(/\{\w+\}/g, 'id')}$`);
    const sent = new Set();
    for (const call of calls) {
      const requests = [];
      const tf = new TranscriptFetch({ apiKey: 'test-only', baseUrl: 'https://example.test', maxRetries: 0,
        fetch: async (url, init) => {
          requests.push({ url: new URL(url), method: init.method, body: init.body ? JSON.parse(init.body) : {} });
          return new Response(JSON.stringify({ ok: true, data: {} }), { status: 200 });
        } });
      await call(tf);
      assert.equal(requests.length, 1);
      assert.equal(requests[0].method, method);
      assert.match(requests[0].url.pathname, path);
      for (const field of [...Object.keys(requests[0].body), ...requests[0].url.searchParams.keys()]) sent.add(field);
    }
    assert.deepEqual([...sent].sort(), [...covers[operation]].sort());
  });
}
