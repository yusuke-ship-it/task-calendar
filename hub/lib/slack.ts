// Slack：アプリ内のやりとりの「記録」を残す／今の通知（Claude の定期投稿）を読む
import { env, isDemoMode } from './config';

const API = 'https://slack.com/api';

async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.slackBotToken}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json: any = await res.json();
  if (!json.ok) throw new Error(`Slack ${method}: ${json.error}`);
  return json as T;
}

export const slackLog: string[] = []; // お試しモードで送った内容（画面確認・テスト用）

/** #アプリ記録 に1行残す。失敗してもアプリの操作は止めない */
export async function postLog(text: string): Promise<boolean> {
  if (isDemoMode() || !env.slackBotToken || !env.slackLogChannelId) {
    slackLog.push(text);
    return false;
  }
  try {
    await call('chat.postMessage', { channel: env.slackLogChannelId, text, unfurl_links: false });
    return true;
  } catch (e) {
    console.error('[slack] 記録に失敗', e);
    return false;
  }
}

/** 宛先の書き方。テスト中はメンション（通知）しない */
export function who(name: string, slackUserId: string | null, testMode: boolean): string {
  if (!testMode && slackUserId) return `<@${slackUserId}>`;
  return `${name}さん`;
}

export interface SlackMessage {
  ts: string;
  user?: string;
  text?: string;
  bot_id?: string;
  subtype?: string;
}

export async function channelHistory(channel: string, oldestTs: string | null): Promise<SlackMessage[]> {
  const out: SlackMessage[] = [];
  let cursor: string | undefined;
  do {
    const res = await call<{ messages: SlackMessage[]; response_metadata?: { next_cursor?: string } }>(
      'conversations.history',
      { channel, limit: 100, ...(oldestTs ? { oldest: oldestTs } : {}), ...(cursor ? { cursor } : {}) },
    );
    out.push(...res.messages);
    cursor = res.response_metadata?.next_cursor || undefined;
  } while (cursor);
  return out;
}

/** Slack の書式を、アプリ用のふつうの文に直す */
export function plainText(s: string): string {
  return s
    .replace(/<([^|>]+)\|([^>]+)>/g, '$2') // <url|ラベル>
    .replace(/<(https?:[^>]+)>/g, '$1')
    .replace(/:[a-z0-9_+\-]+:/g, '') // :emoji:
    .replace(/[*_~]/g, '')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
    .replace(/[ \t　]+\n/g, '\n')
    .trim();
}

/**
 * Claude の定期投稿（変化の感知・プランの追跡など）か。
 * 決まった人の名前で、1行目が「絵文字＋太字の見出し」で始まるものを対象にする。
 */
export function isDigestMessage(m: SlackMessage, authorIds: string[]): boolean {
  if (!m.text || !m.user || !authorIds.includes(m.user)) return false;
  const first = m.text.split('\n')[0].trim();
  return /^(:[a-z0-9_+\-]+:\s*)+\*[^*]+\*/.test(first);
}

export function splitDigest(text: string): { title: string; body: string } {
  const [first, ...rest] = text.split('\n');
  return { title: plainText(first).slice(0, 120), body: plainText(rest.join('\n')) };
}
