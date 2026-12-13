// お試しモード・テスト用の「偽の Notion」。本物の Notion には一切さわらない。
import { randomUUID } from 'node:crypto';
import { PROP } from '../config';
import type { Task } from '../types';
import type { NotionGateway, NotionUser } from './client';

/* eslint-disable @typescript-eslint/no-explicit-any */
export class FakeNotion implements NotionGateway {
  pages = new Map<string, Task>();
  users: NotionUser[] = [];
  writes: { kind: string; pageId: string; properties?: Record<string, unknown> }[] = [];
  failNext = 0;

  private maybeFail() {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error('Notion API 503: テスト用の失敗');
    }
  }

  private apply(t: Task, props: Record<string, any>): Task {
    const next = { ...t, lastEdited: new Date().toISOString() };
    for (const [k, v] of Object.entries(props)) {
      if (k === PROP.title) next.title = v.title?.[0]?.text?.content ?? '';
      if (k === PROP.status) next.status = v.select?.name ?? '';
      if (k === PROP.doDate) next.doDate = v.date?.start ?? null;
      if (k === PROP.dueDate) next.dueDate = v.date?.start ?? null;
      if (k === PROP.doneDate) next.doneDate = v.date?.start ?? null;
      if (k === PROP.assignee) next.assignees = v.people.map((p: any) => p.id);
      if (k === PROP.requester) next.requesters = v.people.map((p: any) => p.id);
      if (k === PROP.ballHolder) next.ballHolders = v.people.map((p: any) => p.id);
      if (k === PROP.clinic) next.clinic = v.select?.name ?? null;
      if (k === PROP.nextStep) next.nextStep = v.rich_text?.[0]?.text?.content ?? null;
    }
    return next;
  }

  async fetchTasks(sinceIso: string | null) {
    const all = [...this.pages.values()];
    return sinceIso ? all.filter((t) => t.lastEdited >= sinceIso) : all.filter((t) => t.status !== '完了' && t.status !== 'やらない');
  }
  async updatePage(pageId: string, properties: Record<string, unknown>) {
    this.maybeFail();
    const t = this.pages.get(pageId);
    if (!t) throw new Error('Notion API 404: page not found');
    const next = this.apply(t, properties as Record<string, any>);
    this.pages.set(pageId, next);
    this.writes.push({ kind: 'update', pageId, properties });
    return next;
  }
  async createPage(properties: Record<string, unknown>) {
    this.maybeFail();
    const id = randomUUID();
    const base: Task = {
      id, title: '', status: '', doDate: null, dueDate: null, doneDate: null, assignees: [], requesters: [],
      ballHolders: [], clinic: null, priority: null, timeSlot: null, rank: null, nextStep: null,
      url: `https://www.notion.so/${id.replace(/-/g, '')}`, lastEdited: new Date().toISOString(), trashed: false,
    };
    const t = this.apply(base, properties as Record<string, any>);
    this.pages.set(id, t);
    this.writes.push({ kind: 'create', pageId: id, properties });
    return t;
  }
  async trashPage(pageId: string) {
    this.maybeFail();
    const t = this.pages.get(pageId);
    if (t) this.pages.set(pageId, { ...t, trashed: true, lastEdited: new Date().toISOString() });
    this.writes.push({ kind: 'trash', pageId });
  }
  async listUsers() {
    return this.users;
  }
}
