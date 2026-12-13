'use client';
// 管理画面（伊藤さんだけ）：操作ログ・AIの利用額・利用者・設定
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, useApp } from '@/components/AppShell';

interface Member {
  id: string;
  name: string;
  email: string | null;
  role: string;
  roleLabel: string;
  clinic: string;
  clinicLabel: string;
  notionUserId: string | null;
  slackUserId: string | null;
  loginEnabled: boolean;
}
interface Overview {
  audit: { id: string; at: string; actorName: string; action: string; target: string | null; detail: Record<string, unknown> | null }[];
  spend: { total: number; budget: number; ratio: number; count: number; byPurpose: Record<string, number> };
  settings: {
    monthlyBudgetUsd: number;
    workdays: number[];
    slackTestMode: boolean;
    escalate1ProfileId?: string;
    escalate2ProfileId?: string;
  };
  queue: { id: string; kind: string; status: string; attempts: number; error: string | null; at: string }[];
  members: Member[];
  syncedAt: string | null;
  production: boolean;
}

const ROLES = [
  ['reception', '受付'],
  ['therapist', '施術者'],
  ['director', '院長'],
  ['executive', '全社幹部'],
  ['owner', 'オーナー'],
] as const;
const CLINICS = [
  ['横須賀', '横須賀'],
  ['白山', '白山'],
  ['アクティブレスト', '金沢文庫'],
  ['全社', '全社'],
] as const;
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const fmt = (iso: string) => new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function Page() {
  return (
    <AppShell>
      <Admin />
    </AppShell>
  );
}

function Admin() {
  const { me, api, toast } = useApp();
  const [tab, setTab] = useState<'money' | 'log' | 'members' | 'settings'>('money');
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api<Overview>('/api/admin/overview'));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!me.isAdmin) return <div className="center">伊藤さんだけが使える画面です</div>;
  if (err) return <div className="center error">{err}</div>;
  if (!data) return <div className="center muted">読み込み中…</div>;

  return (
    <div className="page">
      <header className="head">
        <h1>管理画面</h1>
        <Link href="/" className="link">今日へ戻る</Link>
      </header>
      <div className="seg">
        {(
          [
            ['money', 'AI利用額'],
            ['log', '操作ログ'],
            ['members', '利用者'],
            ['settings', '設定'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'money' && (
        <section className="card">
          <div className="big-num">
            ${data.spend.total.toFixed(2)} <small>/ ${data.spend.budget}</small>
          </div>
          <div className="bar">
            <div className={`bar-fill ${data.spend.ratio >= 0.8 ? 'warn' : ''}`} style={{ width: `${Math.min(100, data.spend.ratio * 100)}%` }} />
          </div>
          <p className="muted small">今月 {data.spend.count}回 使いました。上限の8割を超えたら通知でお知らせします。</p>
          {Object.entries(data.spend.byPurpose).map(([k, v]) => (
            <div key={k} className="kv">
              <span>{k}</span>
              <span>${v.toFixed(3)}</span>
            </div>
          ))}
        </section>
      )}

      {tab === 'log' && (
        <section>
          {data.audit.length === 0 && <p className="muted">まだ記録はありません</p>}
          {data.audit.map((a) => (
            <div key={a.id} className="log">
              <div className="log-head">
                <span>{fmt(a.at)}</span>
                <b>{a.actorName}</b>
                <span>{a.action}</span>
              </div>
              {a.detail && typeof a.detail.title === 'string' && <div className="muted small">「{a.detail.title}」</div>}
              {a.detail && <details className="small muted"><summary>くわしく</summary><pre>{JSON.stringify(a.detail, null, 1)}</pre></details>}
            </div>
          ))}
        </section>
      )}

      {tab === 'members' && <Members members={data.members} onSaved={load} />}

      {tab === 'settings' && <Settings data={data} onSaved={load} toast={toast} api={api} />}
    </div>
  );
}

function Members({ members, onSaved }: { members: Member[]; onSaved: () => Promise<void> }) {
  const { api, toast } = useApp();
  const [editing, setEditing] = useState<Partial<Member> | null>(null);
  const [notionUsers, setNotionUsers] = useState<{ id: string; name: string; email: string | null }[]>([]);

  useEffect(() => {
    api<{ id: string; name: string; email: string | null }[]>('/api/admin/notion-users').then(setNotionUsers).catch(() => {});
  }, [api]);

  async function save() {
    try {
      await api('/api/admin/members', { body: editing });
      toast('保存しました');
      setEditing(null);
      await onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  }

  if (editing) {
    const set = (patch: Partial<Member>) => setEditing({ ...editing, ...patch });
    return (
      <section className="card form">
        <label>名前<input className="input" value={editing.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></label>
        <label>メール（ログインに使う）<input className="input" type="email" value={editing.email ?? ''} onChange={(e) => set({ email: e.target.value })} /></label>
        <label>役割
          <select className="input" value={editing.role ?? 'therapist'} onChange={(e) => set({ role: e.target.value })}>
            {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>院
          <select className="input" value={editing.clinic ?? '横須賀'} onChange={(e) => set({ clinic: e.target.value })}>
            {CLINICS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Notion の人
          <select className="input" value={editing.notionUserId ?? ''} onChange={(e) => {
            const u = notionUsers.find((x) => x.id === e.target.value);
            set({ notionUserId: e.target.value || null, ...(u && !editing.name ? { name: u.name } : {}), ...(u?.email && !editing.email ? { email: u.email } : {}) });
          }}>
            <option value="">（選ぶ）</option>
            {notionUsers.map((u) => <option key={u.id} value={u.id}>{u.name}{u.email ? `（${u.email}）` : ''}</option>)}
          </select>
        </label>
        <label>Slack のメンバーID（例 U0C4WQ26BA6）<input className="input" value={editing.slackUserId ?? ''} onChange={(e) => set({ slackUserId: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={editing.loginEnabled ?? true} onChange={(e) => set({ loginEnabled: e.target.checked })} /> このアプリを使う（試験運用の4人はオン）</label>
        <button className="btn primary big" onClick={save}>保存する</button>
        <button className="btn ghost" onClick={() => setEditing(null)}>やめる</button>
      </section>
    );
  }

  return (
    <section>
      <button className="btn add" onClick={() => setEditing({ role: 'therapist', clinic: '横須賀', loginEnabled: true })}>＋ 利用者を追加</button>
      {members.map((m) => (
        <button key={m.id} className="card member" onClick={() => setEditing(m)}>
          <div className="title">{m.name}さん <small className="muted">{m.roleLabel}・{m.clinicLabel}</small></div>
          <div className="meta">
            {m.loginEnabled ? 'アプリを使う' : 'アプリは使わない'}
            {!m.notionUserId && '・Notion未設定'}
            {!m.slackUserId && '・Slack未設定'}
          </div>
        </button>
      ))}
    </section>
  );
}

function Settings({
  data,
  onSaved,
  toast,
  api,
}: {
  data: Overview;
  onSaved: () => Promise<void>;
  toast: (m: string) => void;
  api: <T>(p: string, i?: { body?: unknown }) => Promise<T>;
}) {
  const [s, setS] = useState(data.settings);
  const [running, setRunning] = useState<string | null>(null);
  const people = data.members.filter((m) => m.loginEnabled);

  async function save() {
    try {
      await api('/api/admin/settings', { body: s });
      toast('保存しました');
      await onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  }
  async function run(job: string) {
    setRunning(job);
    try {
      const r = await api<{ result: unknown }>('/api/admin/run', { body: { job } });
      toast(`実行しました ${JSON.stringify(r.result)}`);
      await onSaved();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setRunning(null);
    }
  }

  return (
    <>
      <section className="card form">
        <p className={data.production ? 'red' : ''}>
          {data.production ? '⚠️ 本番の Notion タスクDB につながっています' : 'テスト用の Notion 表につながっています'}
        </p>
        <p className="muted small">Notion から最後に取り込んだ時刻：{data.syncedAt ? fmt(data.syncedAt) : 'まだ'}</p>
        <label>止まり2日で知らせる人
          <select className="input" value={s.escalate1ProfileId ?? ''} onChange={(e) => setS({ ...s, escalate1ProfileId: e.target.value })}>
            <option value="">（選ぶ）</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>止まり3日で知らせる人
          <select className="input" value={s.escalate2ProfileId ?? ''} onChange={(e) => setS({ ...s, escalate2ProfileId: e.target.value })}>
            <option value="">（選ぶ）</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>AI の月の上限（ドル）
          <input className="input" type="number" inputMode="decimal" value={s.monthlyBudgetUsd} onChange={(e) => setS({ ...s, monthlyBudgetUsd: Number(e.target.value) })} />
        </label>
        <div>毎朝の通知を送る曜日</div>
        <div className="wd">
          {WD.map((w, i) => (
            <button
              key={w}
              className={`btn choice small ${s.workdays.includes(i) ? 'on' : ''}`}
              onClick={() => setS({ ...s, workdays: s.workdays.includes(i) ? s.workdays.filter((x) => x !== i) : [...s.workdays, i] })}
            >
              {w}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={s.slackTestMode} onChange={(e) => setS({ ...s, slackTestMode: e.target.checked })} /> テスト中（Slack の記録で人に通知しない）
        </label>
        <button className="btn primary big" onClick={save}>保存する</button>
      </section>

      <section className="card">
        <div className="title">今すぐ実行</div>
        <div className="choices">
          <button className="btn choice" disabled={!!running} onClick={() => run('sync')}>Notion から取り込む</button>
          <button className="btn choice" disabled={!!running} onClick={() => run('queue')}>Notion への書き込みを進める</button>
          <button className="btn choice" disabled={!!running} onClick={() => run('digests')}>Slack の通知を読む</button>
          <button className="btn choice" disabled={!!running} onClick={() => run('morning')}>朝の通知を今送る</button>
        </div>
      </section>

      <section className="card">
        <div className="title">Notion への書き込み（新しい順）</div>
        {data.queue.length === 0 && <p className="muted small">まだありません</p>}
        {data.queue.map((q) => (
          <div key={q.id} className="kv small">
            <span>{fmt(q.at)} {q.kind}</span>
            <span className={q.status === 'failed' ? 'red' : q.status === 'pending' ? 'muted' : ''}>
              {q.status === 'done' ? '済み' : q.status === 'pending' ? `待ち（${q.attempts}回目）` : '失敗'}
            </span>
          </div>
        ))}
      </section>
    </>
  );
}
