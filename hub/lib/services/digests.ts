// 今の Slack 通知（Claude の定期投稿：変化の感知・プランの追跡など）を読んで、アプリにも出す。
// Slack への投稿はそのまま。こちらは読むだけ。
import { DIGEST_CHANNELS, SLACK_USERS, env, isDemoMode } from '../config';
import { runtime } from '../runtime';
import { channelHistory, isDigestMessage, splitDigest } from '../slack';
import type { Digest } from '../types';

export async function syncDigests(): Promise<number> {
  if (isDemoMode() || !env.slackBotToken) return 0;
  const { store } = runtime();
  let saved = 0;
  for (const ch of DIGEST_CHANNELS) {
    const key = `digestTs:${ch.id}`;
    const last = await store.getKv(key);
    const oldest = last ?? String(Math.floor(Date.now() / 1000) - 3 * 86400);
    const msgs = await channelHistory(ch.id, oldest);
    const digests: Digest[] = msgs
      .filter((m) => isDigestMessage(m, [SLACK_USERS.ito]))
      .map((m) => ({
        id: `${ch.id}:${m.ts}`,
        channelId: ch.id,
        clinic: ch.clinic,
        postedAt: new Date(Number(m.ts) * 1000).toISOString(),
        ...splitDigest(m.text ?? ''),
      }));
    await store.upsertDigests(digests);
    saved += digests.length;
    const newest = msgs.reduce((a, m) => (m.ts > a ? m.ts : a), oldest);
    await store.setKv(key, newest);
  }
  return saved;
}
