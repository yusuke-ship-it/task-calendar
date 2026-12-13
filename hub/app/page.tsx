'use client';
// タブ1「今日」
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, useApp } from '@/components/AppShell';
import { PushCard } from '@/components/PushCard';
import { Sheet } from '@/components/Sheet';

interface TaskView {
  id: string;
  title: string;
  dueLabel: string | null;
  clinic: string | null;
  url: string | null;
  pending: boolean;
}
interface StuckView extends TaskView {
  days: number;
  acted: boolean;
  postponesLeft: number;
}
interface TodayData {
  todayLabel: string;
  name: string;
  linked: boolean;
  stuck: StuckView[];
  tasks: TaskView[];
  doneToday: TaskView[];
  inbox: { id: string; kind: string; title: string; body: string | null; read: boolean; at: string }[];
  digests: { id: string; title: string; body: string; clinic: string; at: string }[];
  postponeOptions: { label: string; date: string }[];
}

export default function Page() {
  return (
    <AppShell>
      <Today />
    </AppShell>
  );
}

function Today() {
  const { me, api, toast, logout } = useApp();
  const [data, setData] = useState<TodayData | null>(null);
  const [err, setErr] = useState('');
  const [sheet, setSheet] = useState<null | { kind: 'shrink' | 'handoff' | 'postpone'; task: StuckView }>(null);
  const [talkInfo, setTalkInfo] = useState(false);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<TodayData>('/api/today'));
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [api]);

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  async function complete(t: TaskView) {
    setBusy(t.id);
    try {
      const r = await api<{ prevStatus: string; reported: string[] }>(`/api/tasks/${t.id}/complete`, { body: {} });
      await load();
      const msg = r.reported.length ? `完了！ ${r.reported.join('・')}さんに報告しました` : '完了！';
      toast(msg, async () => {
        await api(`/api/tasks/${t.id}/undo-complete`, { body: { prevStatus: r.prevStatus } });
        await load();
        toast('元に戻しました');
      });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function undoDone(t: TaskView) {
    await api(`/api/tasks/${t.id}/undo-complete`, { body: { prevStatus: '' } });
    await load();
    toast('未完了に戻しました');
  }

  async function readInbox(id: string) {
    await api(`/api/inbox/${id}/read`, { body: {} }).catch(() => {});
    setData((d) => (d ? { ...d, inbox: d.inbox.map((i) => (i.id === id ? { ...i, read: true } : i)) } : d));
  }

  if (err && !data) return <div className="center"><p className="error">{err}</p><button className="btn" onClick={load}>もう一度</button></div>;
  if (!data) return <div className="center muted">読み込み中…</div>;

  const unread = data.inbox.filter((i) => !i.read);
  const total = data.stuck.length + data.tasks.length;

  return (
    <div className="page">
      <header className="head">
        <div>
          <div className="date">{data.todayLabel}</div>
          <h1>{total === 0 ? '今日やることはありません' : `今日やること ${total}件`}</h1>
        </div>
        <button className="icon-btn" aria-label="メニュー" onClick={() => setMenu(true)}>⋯</button>
      </header>

      {!data.linked && <p className="note">Notion とのつながりがまだ設定されていません。伊藤さんに伝えてください。</p>}

      <PushCard />

      {unread.length > 0 && (
        <section>
          <h2 className="sec">お知らせ {unread.length}件</h2>
          {unread.map((i) => (
            <Fold key={i.id} title={i.title} body={i.body} tone={i.kind === 'escalation' || i.kind === 'consult' ? 'warn' : 'info'} onOpen={() => readInbox(i.id)} />
          ))}
        </section>
      )}

      {data.stuck.length > 0 && (
        <section>
          <h2 className="sec red">止まっている {data.stuck.length}件 — どうしますか？</h2>
          {data.stuck.map((t) => (
            <div key={t.id} className="card stuck">
              <div className="row">
                <DoneButton busy={busy === t.id} onClick={() => complete(t)} />
                <div className="row-main">
                  <div className="title">{t.title}</div>
                  <div className="meta red">期日 {t.dueLabel}{t.days > 0 ? `・${t.days}日止まり` : ''}</div>
                </div>
              </div>
              {t.acted ? (
                <p className="muted small">今日は手を打ちました。明日もう一度ここに出ます。</p>
              ) : (
                <div className="abc">
                  <button className="btn abc-btn" onClick={() => setSheet({ kind: 'shrink', task: t })}><b>A</b> 小さくして今日やる</button>
                  <button className="btn abc-btn" onClick={() => setSheet({ kind: 'handoff', task: t })}><b>B</b> 誰かに頼む</button>
                  <button className="btn abc-btn" onClick={() => setSheet({ kind: 'postpone', task: t })}><b>C</b> 期日を延ばす</button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      <section>
        {data.stuck.length > 0 && data.tasks.length > 0 && <h2 className="sec">今日やること</h2>}
        {data.tasks.map((t) => (
          <div key={t.id} className="card">
            <div className="row">
              <DoneButton busy={busy === t.id} onClick={() => complete(t)} disabled={t.pending} />
              <div className="row-main">
                <div className="title">{t.title}</div>
                {(t.dueLabel || t.pending) && (
                  <div className="meta">{t.pending ? 'Notion に登録中…' : `期日 ${t.dueLabel}`}</div>
                )}
              </div>
            </div>
          </div>
        ))}
        {total === 0 && <p className="muted center-text">おつかれさまです 🎉</p>}
      </section>

      <button className="btn add" onClick={() => setTalkInfo(true)}>＋ 話して登録する</button>

      {data.digests.length > 0 && (
        <section>
          <h2 className="sec">数字の知らせ</h2>
          {data.digests.map((d) => (
            <Fold key={d.id} title={`${d.clinic}｜${d.title}`} body={d.body} tone="plain" />
          ))}
        </section>
      )}

      {data.doneToday.length > 0 && (
        <details className="done">
          <summary>今日完了 {data.doneToday.length}件</summary>
          {data.doneToday.map((t) => (
            <div key={t.id} className="done-row">
              <span className="strike">{t.title}</span>
              <button className="link" onClick={() => undoDone(t)}>元に戻す</button>
            </div>
          ))}
        </details>
      )}

      {sheet?.kind === 'shrink' && <ShrinkSheet task={sheet.task} onClose={() => setSheet(null)} onDone={load} />}
      {sheet?.kind === 'handoff' && <HandoffSheet task={sheet.task} onClose={() => setSheet(null)} onDone={load} />}
      {sheet?.kind === 'postpone' && (
        <PostponeSheet task={sheet.task} options={data.postponeOptions} onClose={() => setSheet(null)} onDone={load} />
      )}
      {talkInfo && (
        <Sheet title="話して登録する" onClose={() => setTalkInfo(false)}>
          <p>この機能は次の段階で使えるようになります。</p>
          <p className="muted">話した内容を、AIが1日で終わる大きさに分けて登録します。</p>
          <button className="btn primary big" onClick={() => setTalkInfo(false)}>閉じる</button>
        </Sheet>
      )}
      {menu && (
        <Sheet title={`${me.profile.name}さん（${me.profile.roleLabel}）`} onClose={() => setMenu(false)}>
          {me.isAdmin && <Link className="btn big" href="/admin">管理画面</Link>}
          <button className="btn big" onClick={() => { setMenu(false); void load(); }}>最新にする</button>
          <button className="btn ghost" onClick={logout}>ログアウト</button>
        </Sheet>
      )}
    </div>
  );
}

function DoneButton({ onClick, busy, disabled }: { onClick: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <button className={`done-btn ${busy ? 'busy' : ''}`} onClick={onClick} disabled={busy || disabled} aria-label="完了">
      <span>✓</span>
      <small>完了</small>
    </button>
  );
}

function Fold({ title, body, tone, onOpen }: { title: string; body: string | null; tone: 'warn' | 'info' | 'plain'; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      className={`fold ${tone}`}
      onClick={() => {
        setOpen(!open);
        if (!open) onOpen?.();
      }}
    >
      <div className="fold-title">{title}</div>
      {open && body && <div className="fold-body">{body}</div>}
      {!open && body && <div className="fold-hint">タップで詳しく</div>}
    </button>
  );
}

// ---------------------------------------------------------------- A. 小さくして今日やる

function ShrinkSheet({ task, onClose, onDone }: { task: StuckView; onClose: () => void; onDone: () => Promise<void> }) {
  const { api, toast } = useApp();
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ title: string }>(`/api/tasks/${task.id}/shrink-propose`, { body: {} })
      .then((r) => setText(r.title))
      .catch(() => setText(''))
      .finally(() => setLoading(false));
  }, [api, task.id]);

  async function save() {
    setSaving(true);
    try {
      const r = await api<{ newTaskId: string }>(`/api/tasks/${task.id}/shrink-apply`, { body: { title: text } });
      onClose();
      await onDone();
      toast('今日やることに入れました', async () => {
        await api(`/api/tasks/${task.id}/shrink-undo`, { body: { newTaskId: r.newTaskId } });
        await onDone();
        toast('元に戻しました');
      });
    } catch (e) {
      toast((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <Sheet title="小さくして今日やる" onClose={onClose}>
      <p className="muted small">元のタスク：{task.title}</p>
      {loading ? (
        <p className="muted">AIが案を考えています…</p>
      ) : (
        <>
          <p>今日やること（タップして書き直せます）</p>
          <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="今日やることを1行で" />
        </>
      )}
      <button className="btn primary big" disabled={loading || saving || !text.trim()} onClick={save}>
        {saving ? '登録しています…' : 'これを今日やる'}
      </button>
      <button className="btn ghost" onClick={onClose}>やめる</button>
    </Sheet>
  );
}

// ---------------------------------------------------------------- B. 誰かに頼む

function HandoffSheet({ task, onClose, onDone }: { task: StuckView; onClose: () => void; onDone: () => Promise<void> }) {
  const { api, toast } = useApp();
  const [people, setPeople] = useState<{ id: string; name: string; clinic: string }[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ id: string; name: string; clinic: string }[]>(`/api/tasks/${task.id}/candidates`).then(setPeople).catch(() => setPeople([]));
  }, [api, task.id]);

  async function send() {
    if (!picked) return;
    setSaving(true);
    try {
      const r = await api<{ to: string }>(`/api/tasks/${task.id}/handoff`, { body: { toProfileId: picked } });
      onClose();
      await onDone();
      toast(`${r.to}さんに頼みました`, async () => {
        await api(`/api/tasks/${task.id}/handoff-undo`, { body: {} });
        await onDone();
        toast('元に戻しました');
      });
    } catch (e) {
      toast((e as Error).message);
      setSaving(false);
    }
  }

  const chosen = people?.find((p) => p.id === picked);
  return (
    <Sheet title="誰に頼みますか？" onClose={onClose}>
      <p className="muted small">{task.title}</p>
      {people === null && <p className="muted">読み込み中…</p>}
      {people?.length === 0 && <p>頼める人がまだ登録されていません。</p>}
      <div className="choices">
        {people?.map((p) => (
          <button key={p.id} className={`btn choice ${picked === p.id ? 'on' : ''}`} onClick={() => setPicked(p.id)}>
            {p.name}さん <small className="muted">{p.clinic}</small>
          </button>
        ))}
      </div>
      <button className="btn primary big" disabled={!picked || saving} onClick={send}>
        {chosen ? `${chosen.name}さんに頼む` : '相手を選んでください'}
      </button>
    </Sheet>
  );
}

// ---------------------------------------------------------------- C. 期日を延ばす

function PostponeSheet({
  task,
  options,
  onClose,
  onDone,
}: {
  task: StuckView;
  options: { label: string; date: string }[];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { api, toast } = useApp();
  const [saving, setSaving] = useState(false);

  async function pick(date: string) {
    setSaving(true);
    try {
      const r = await api<{ consulted: boolean; to?: string; prevDue?: string }>(`/api/tasks/${task.id}/postpone`, { body: { date } });
      onClose();
      await onDone();
      if (r.consulted) toast(`${r.to}さんに相談を送りました`);
      else
        toast('期日を延ばしました', async () => {
          await api(`/api/tasks/${task.id}/postpone-undo`, { body: { prevDue: r.prevDue } });
          await onDone();
          toast('元に戻しました');
        });
    } catch (e) {
      toast((e as Error).message);
      setSaving(false);
    }
  }

  if (task.postponesLeft <= 0) {
    return (
      <Sheet title="延期は2回までです" onClose={onClose}>
        <p>このタスクはもう2回延ばしています。小林さんに相談しましょう。</p>
        <button className="btn primary big" disabled={saving} onClick={() => pick(options[0].date)}>小林さんに相談する</button>
        <button className="btn ghost" onClick={onClose}>やめる</button>
      </Sheet>
    );
  }
  return (
    <Sheet title="いつに延ばしますか？" onClose={onClose}>
      <p className="muted small">{task.title}（あと{task.postponesLeft}回延ばせます）</p>
      <div className="choices">
        {options.map((o) => (
          <button key={o.date} className="btn choice" disabled={saving} onClick={() => pick(o.date)}>
            {o.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
