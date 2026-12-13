// Notion とのやりとり。本物（API）と、お試し用の偽物の2種類。
import { env } from '../config';
import { pageToTask } from './map';
import type { Task } from '../types';

export interface NotionUser {
  id: string;
  name: string;
  email: string | null;
}

export interface NotionGateway {
  /** sinceIso 以降に変わったタスク。null なら未完了をすべて */
  fetchTasks(sinceIso: string | null): Promise<Task[]>;
  updatePage(pageId: string, properties: Record<string, unknown>): Promise<Task>;
  createPage(properties: Record<string, unknown>): Promise<Task>;
  trashPage(pageId: string): Promise<void>;
  listUsers(): Promise<NotionUser[]>;
}

const API = 'https://api.notion.com/v1';
const VERSION = '2025-09-03';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class NotionApi implements NotionGateway {
  constructor(
    private token = env.notionToken,
    private dataSourceId = env.notionTaskDataSourceId,
  ) {}

  /** Notion は同時に多く叩けないので、混んでいたら待ってやり直す */
  private async call<T>(method: string, path: string, body?: unknown, tries = 4): Promise<T> {
    for (let i = 0; ; i++) {
      const res = await fetch(API + path, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Notion-Version': VERSION,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
      });
      if (res.ok) return (await res.json()) as T;
      if ((res.status === 429 || res.status >= 500) && i < tries) {
        const wait = Number(res.headers.get('retry-after') ?? 0) * 1000 || 500 * 2 ** i;
        await sleep(wait);
        continue;
      }
      const msg = await res.text();
      throw new Error(`Notion API ${res.status}: ${msg.slice(0, 300)}`);
    }
  }

  async fetchTasks(sinceIso: string | null): Promise<Task[]> {
    const filter = sinceIso
      ? { timestamp: 'last_edited_time', last_edited_time: { on_or_after: sinceIso } }
      : {
          and: [
            { property: 'ステータス', select: { does_not_equal: '完了' } },
            { property: 'ステータス', select: { does_not_equal: 'やらない' } },
          ],
        };
    const out: Task[] = [];
    let cursor: string | undefined;
    do {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = await this.call('POST', `/data_sources/${this.dataSourceId}/query`, {
        filter,
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      for (const p of res.results ?? []) if (p.object === 'page') out.push(pageToTask(p));
      cursor = res.has_more ? res.next_cursor : undefined;
      if (cursor) await sleep(350);
    } while (cursor);
    return out;
  }

  async updatePage(pageId: string, properties: Record<string, unknown>) {
    const page = await this.call('PATCH', `/pages/${pageId}`, { properties });
    return pageToTask(page as never);
  }

  async createPage(properties: Record<string, unknown>) {
    const page = await this.call('POST', '/pages', {
      parent: { type: 'data_source_id', data_source_id: this.dataSourceId },
      properties,
    });
    return pageToTask(page as never);
  }

  async trashPage(pageId: string) {
    await this.call('PATCH', `/pages/${pageId}`, { in_trash: true });
  }

  async listUsers(): Promise<NotionUser[]> {
    const out: NotionUser[] = [];
    let cursor: string | undefined;
    do {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = await this.call('GET', `/users?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
      for (const u of res.results ?? []) {
        if (u.type === 'person') out.push({ id: u.id, name: u.name ?? '', email: u.person?.email ?? null });
      }
      cursor = res.has_more ? res.next_cursor : undefined;
    } while (cursor);
    return out;
  }
}
