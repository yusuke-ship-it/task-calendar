import { describe, expect, it } from 'vitest';
import { canSeeDigest, canSeeTask } from '@/lib/access';
import { costUsd } from '@/lib/ai';
import { opToProperties, pageToTask } from '@/lib/notion/map';
import {
  buildToday,
  escalationsDue,
  handoffCandidates,
  isForToday,
  isOverdue,
  postponeOptions,
  reportTargets,
  stuckDays,
} from '@/lib/rules';
import { isDigestMessage, splitDigest } from '@/lib/slack';
import type { Profile, Task, TaskState } from '@/lib/types';

const T = '2026-12-14'; // 月曜

function task(p: Partial<Task>): Task {
  return {
    id: 'x', title: 't', status: '予定', doDate: null, dueDate: null, doneDate: null, assignees: ['me'],
    requesters: [], ballHolders: [], clinic: '横須賀', priority: null, timeSlot: null, rank: null, nextStep: null,
    url: null, lastEdited: '', trashed: false, ...p,
  };
}
function prof(p: Partial<Profile>): Profile {
  return { id: 'p', authUserId: null, name: 'n', email: null, role: 'therapist', clinic: '横須賀', notionUserId: 'me', slackUserId: null, loginEnabled: true, ...p };
}
const st = (p: Partial<TaskState>): TaskState => ({
  taskId: 'x', postponeCount: 0, lastActionDate: null, lastActionKind: null, escalated1For: null, escalated2For: null, consultedAt: null, ...p,
});

describe('今日やること（質問1=A）', () => {
  it('実行日が今日以前なら出す', () => {
    expect(isForToday(task({ doDate: T }), T)).toBe(true);
    expect(isForToday(task({ doDate: '2026-12-10' }), T)).toBe(true);
    expect(isForToday(task({ doDate: '2026-12-15' }), T)).toBe(false);
  });
  it('実行日が先でも期日が過ぎていれば出す', () => {
    expect(isForToday(task({ doDate: '2026-12-20', dueDate: '2026-12-13' }), T)).toBe(true);
  });
  it('完了・やらない は出さない', () => {
    expect(isForToday(task({ doDate: T, status: '完了' }), T)).toBe(false);
    expect(isForToday(task({ doDate: T, status: 'やらない' }), T)).toBe(false);
  });
  it('止まっている（質問2=A：期日超過）が一番上', () => {
    const v = buildToday(
      [task({ id: 'a', doDate: T, title: 'a' }), task({ id: 'b', dueDate: '2026-12-12', title: 'b' }), task({ id: 'c', assignees: ['other'], doDate: T })],
      new Map(),
      { notionUserId: 'me' },
      T,
      2,
    );
    expect(v.stuck.map((s) => s.task.id)).toEqual(['b']);
    expect(v.today.map((t) => t.id)).toEqual(['a']);
    expect(isOverdue(task({ dueDate: T }), T)).toBe(false); // 今日締め切りはまだ止まりではない
  });
});

describe('止まりの日数と自動の知らせ', () => {
  const t = task({ dueDate: '2026-12-11' }); // 12/12 から止まり
  it('期日の翌日から数える', () => {
    expect(stuckDays(t, null, '2026-12-12')).toBe(1);
    expect(stuckDays(t, null, '2026-12-13')).toBe(2);
    expect(stuckDays(t, null, T)).toBe(3);
  });
  it('A/B/C を選んだ日は数え直す', () => {
    expect(stuckDays(t, st({ lastActionDate: '2026-12-13' }), '2026-12-13')).toBe(0);
    expect(stuckDays(t, st({ lastActionDate: '2026-12-13' }), T)).toBe(1);
  });
  it('2日で小林さん、3日で伊藤さん。同じ止まりには1回だけ', () => {
    expect(escalationsDue(t, null, '2026-12-12', 2, 3)).toEqual([]);
    expect(escalationsDue(t, null, '2026-12-13', 2, 3)).toEqual([1]);
    expect(escalationsDue(t, st({ escalated1For: '2026-12-12' }), T, 2, 3)).toEqual([2]);
    expect(escalationsDue(t, st({ escalated1For: '2026-12-12', escalated2For: '2026-12-12' }), T, 2, 3)).toEqual([]);
  });
});

describe('延期の選択肢', () => {
  it('月曜：明日・金曜・来週月曜', () => {
    expect(postponeOptions('2026-12-14').map((o) => o.date)).toEqual(['2026-12-15', '2026-12-18', '2026-12-21']);
  });
  it('木曜：金曜が明日と重なるので来週金曜', () => {
    expect(postponeOptions('2026-12-17').map((o) => o.date)).toEqual(['2026-12-18', '2026-12-25', '2026-12-21']);
  });
});

describe('報告先・頼む相手', () => {
  it('依頼者が本人なら報告しない', () => {
    expect(reportTargets(task({ requesters: ['me', 'boss'] }), { notionUserId: 'me' })).toEqual(['boss']);
  });
  it('頼む相手は同じ院の人（自分以外・アプリ利用者）', () => {
    const me = prof({ id: 'me' });
    const list = handoffCandidates(task({ clinic: '横須賀' }), me, [
      me,
      prof({ id: 'a', clinic: '横須賀', notionUserId: 'na' }),
      prof({ id: 'b', clinic: '白山', notionUserId: 'nb' }),
      prof({ id: 'c', clinic: '横須賀', notionUserId: null }),
      prof({ id: 'd', clinic: '全社', notionUserId: 'nd' }),
    ]);
    expect(list.map((p) => p.id)).toEqual(['a', 'd']);
  });
});

describe('見える範囲', () => {
  const other = task({ assignees: ['someone'], clinic: '白山' });
  it('受付・施術者は自分に関係するタスクだけ', () => {
    expect(canSeeTask(prof({ role: 'reception' }), other)).toBe(false);
    expect(canSeeTask(prof({ role: 'reception' }), task({}))).toBe(true);
  });
  it('院長は自院だけ、全社幹部は全部', () => {
    expect(canSeeTask(prof({ role: 'director', clinic: '横須賀' }), other)).toBe(false);
    expect(canSeeTask(prof({ role: 'director', clinic: '白山' }), other)).toBe(true);
    expect(canSeeTask(prof({ role: 'executive', clinic: '全社' }), other)).toBe(true);
  });
  it('数字の知らせは院長以上、自院の分だけ', () => {
    expect(canSeeDigest(prof({ role: 'therapist' }), { clinic: '横須賀' })).toBe(false);
    expect(canSeeDigest(prof({ role: 'director' }), { clinic: '横須賀' })).toBe(true);
    expect(canSeeDigest(prof({ role: 'director' }), { clinic: '白山' })).toBe(false);
    expect(canSeeDigest(prof({ role: 'director' }), { clinic: '全社' })).toBe(false);
    expect(canSeeDigest(prof({ role: 'owner', clinic: '全社' }), { clinic: '全社' })).toBe(true);
  });
});

describe('Notion の変換', () => {
  it('ページ → タスク', () => {
    const t = pageToTask({
      id: 'pg', url: 'u', last_edited_time: '2026-12-13T00:00:00.000Z', in_trash: false,
      properties: {
        タスク名: { title: [{ plain_text: '価格表' }] },
        ステータス: { select: { name: '進行中' } },
        担当者: { people: [{ id: 'u1' }] },
        '依頼者（観測者）': { people: [{ id: 'u2' }] },
        期日: { date: { start: '2026-12-11T10:00:00.000+09:00' } },
        実行日: { date: null },
        拠点: { select: { name: '横須賀' } },
      },
    });
    expect(t).toMatchObject({ title: '価格表', status: '進行中', assignees: ['u1'], requesters: ['u2'], dueDate: '2026-12-11', doDate: null, clinic: '横須賀' });
  });
  it('完了 → ステータスと完了日', () => {
    expect(opToProperties({ kind: 'complete', doneDate: T })).toEqual({
      ステータス: { select: { name: '完了' } },
      完了日: { date: { start: T } },
    });
  });
});

describe('Slack の通知の見分け', () => {
  const ito = 'U0C50CCFHHS';
  it('Claude の定期投稿（絵文字＋太字の見出し）だけ拾う', () => {
    const text = ':white_check_mark::wastebasket: *タスクDB 完了・削除の一覧（12/11 22:13 まで）*\n横須賀：完了2件';
    expect(isDigestMessage({ ts: '1', user: ito, text }, [ito])).toBe(true);
    expect(isDigestMessage({ ts: '1', user: ito, text: 'やってみてもいいとは思います！' }, [ito])).toBe(false);
    expect(isDigestMessage({ ts: '1', user: 'U0C4RRNHNR1', text }, [ito])).toBe(false);
    expect(splitDigest(text).title).toBe('タスクDB 完了・削除の一覧（12/11 22:13 まで）');
  });
});

describe('AI の利用額', () => {
  it('軽いモデル：入力100万=0.1ドル、出力100万=0.5ドル', () => {
    expect(costUsd('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(0.6);
  });
});
