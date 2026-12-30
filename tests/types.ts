import { TranscriptFetch, type Monitor, type MonitorEvent } from '../src/index';
// Typecheck the consumer-facing API and discriminated event payloads.
export async function example(tf: TranscriptFetch): Promise<MonitorEvent[]> {
  const monitor: Monitor = await tf.monitors.create('@example', { tab: 'shorts', intervalMinutes: 60 });
  await tf.monitors.update(monitor.id, { webhookUrl: null, transcripts: false, status: 'paused' });
  await tf.transcripts.video('id', { timestamps: false, mode: 'captions', callbackUrl: 'https://example.com' });
  const t = await tf.transcripts.video('id', { chunks: { maxTokens: 300 }, markdown: true });
  t.chunks?.map(chunk => `${chunk.url} ${chunk.tokens}`);
  // @ts-expect-error chunk sizes are camelCase in the SDK.
  await tf.transcripts.video('id', { chunks: { max_tokens: 300 } });
  await tf.monitors.update(monitor.id, { chunks: false, markdown: true });
  // @ts-expect-error Monitor creation only supports channels/profiles.
  await tf.monitors.create('id', { type: 'playlist' });
  // @ts-expect-error Target cannot be changed by PATCH.
  await tf.monitors.update(monitor.id, { target: '@different' });
  const events: MonitorEvent[] = [];
  for await (const event of tf.monitors.iterEvents(monitor.id)) {
    if (event.type === 'monitor.videos') event.data.videos.map(video => video.url);
    else event.data.transcript?.segments.map(segment => segment.text);
    events.push(event);
  }
  return events;
}

export async function channelJobExample(tf: TranscriptFetch): Promise<string[]> {
  const job = await tf.channelJobs.create('@example', { maxVideos: 100, transcripts: { chunks: true, language: 'en' } });
  await tf.channelJobs.wait(job.id, { timeoutMs: 60_000 });
  await tf.transcripts.video('id', { timestamps: 'word', language: 'original' });
  // @ts-expect-error playlists and podcasts go through channelPlaylists().
  await tf.transcripts.channel('@example', { tab: 'playlists' });
  const ids: string[] = [];
  for await (const result of tf.channelJobs.results(job.id)) ids.push(result.videoId);
  return ids;
}
