'use client';
// 画面全体の枠：ログイン・下のタブ（3つだけ）・サーバーとのやりとり
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { parseLoginInput } from '@/lib/loginLink';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
const DEMO = !SB_URL;

let sb: SupabaseClient | null = null;
function supabase() {
  if (!sb) sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  return sb;
}

export interface Me {
  profile: { id: string; name: string; role: string; roleLabel: string; clinic: string };
  isAdmin: boolean;
  demo: boolean;
  testData: boolean;
  vapidPublicKey: string | null;
}

interface Ctx {
  me: Me;
  api: <T = unknown>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  toast: (msg: string, undo?: () => void) => void;
  logout: () => void;
}
const AppCtx = createContext<Ctx | null>(null);
export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error('AppShell の外です');
  return c;
}

async function authHeaders(): Promise<Record<string, string>> {
  if (DEMO) {
    const id = localStorage.getItem('demoUser');
    return id ? { 'x-demo-user': id } : {};
  }
  const { data } = await supabase().auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

export function AppShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<'loading' | 'login' | 'ready' | 'denied'>('loading');
  const [deniedMsg, setDeniedMsg] = useState('');
  const [toastMsg, setToastMsg] = useState<{ text: string; undo?: () => void; key: number } | null>(null);

  const api = useCallback(async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
    const res = await fetch(path, {
      method: init?.method ?? (init?.body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) setState('login');
    if (!res.ok) throw new Error(json.error ?? 'うまくいきませんでした');
    return json as T;
  }, []);

  const loadMe = useCallback(async () => {
    const headers = await authHeaders();
    if (!Object.keys(headers).length) return setState('login');
    const res = await fetch('/api/me', { headers });
    if (res.status === 401) return setState('login');
    const json = await res.json();
    if (!res.ok) {
      setDeniedMsg(json.error ?? '');
      return setState('denied');
    }
    setMe(json);
    setState('ready');
  }, []);

  useEffect(() => {
    void loadMe();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, [loadMe]);

  const toast = useCallback((text: string, undo?: () => void) => {
    const key = Date.now();
    setToastMsg({ text, undo, key });
    setTimeout(() => setToastMsg((t) => (t?.key === key ? null : t)), undo ? 8000 : 3500);
  }, []);

  const logout = useCallback(async () => {
    if (DEMO) localStorage.removeItem('demoUser');
    else await supabase().auth.signOut();
    setMe(null);
    setState('login');
  }, []);

  const ctx = useMemo(() => (me ? { me, api, toast, logout } : null), [me, api, toast, logout]);

  if (state === 'loading') return <div className="center muted">読み込み中…</div>;
  if (state === 'login') return <Login onDone={loadMe} />;
  if (state === 'denied')
    return (
      <div className="center">
        <p>{deniedMsg || 'このアプリの利用者として登録されていません'}</p>
        <p className="muted">伊藤さんに登録をお願いしてください。</p>
        <button className="btn ghost" onClick={logout}>別のメールでログイン</button>
      </div>
    );

  return (
    <AppCtx.Provider value={ctx}>
      {me?.testData && <div className="testbar">テスト用のデータで動いています</div>}
      <main className="main">{children}</main>
      <TabBar />
      {toastMsg && (
        <div className="toast" role="status">
          <span>{toastMsg.text}</span>
          {toastMsg.undo && (
            <button
              className="toast-undo"
              onClick={() => {
                toastMsg.undo?.();
                setToastMsg(null);
              }}
            >
              元に戻す
            </button>
          )}
        </div>
      )}
    </AppCtx.Provider>
  );
}

function TabBar() {
  const path = usePathname();
  const tabs = [
    { href: '/', label: '今日', icon: '☀️' },
    { href: '/talk', label: '話す', icon: '💬' },
    { href: '/review', label: 'ふり返り', icon: '📈' },
  ];
  return (
    <nav className="tabbar">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className={`tab ${path === t.href ? 'on' : ''}`}>
          <span className="tab-icon">{t.icon}</span>
          <span>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------- ログイン

function Login({ onDone }: { onDone: () => void }) {
  if (DEMO) return <DemoLogin onDone={onDone} />;
  return <CodeLogin onDone={onDone} />;
}

/**
 * メールでログイン。届いたメールの数字を入れる（伊藤さんの Gmail から送る設定・日本語の文面）。
 * 数字のないメール（Supabase 標準）のときは、リンクを長押しでコピー → ここに貼ってもログインできる。
 * Supabase の無料プランの標準メールはリンクだけ。iPhone のホーム画面アプリでリンクを押すと
 * Safari / Chrome が開いてしまうので、貼り付けでアプリの中だけでログインできるようにしている。
 * パソコンなどでリンクを押して戻ってきたときは、supabase-js が URL からログイン状態を読み取る。
 */
function CodeLogin({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function send() {
    setBusy(true);
    setErr('');
    await fetch('/api/auth/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) }).catch(() => {});
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) {
      // 送りすぎ（無料プランは1時間に数通まで）と、未登録を分けて伝える
      const tooMany = error.status === 429 || /rate limit|too many|seconds/i.test(error.message) || (error as { code?: string }).code === 'over_email_send_rate_limit';
      return setErr(
        tooMany
          ? 'メールを送りすぎたため、少し時間をおいてください（30分〜1時間ほど）。前に届いたメールの数字が使えることもあります（下の「もうメールが届いている」）'
          : 'このメールアドレスは登録されていないようです。伊藤さんに確認してください',
      );
    }
    setStep('code');
  }
  async function verify(input = code) {
    const parsed = parseLoginInput(input);
    if (!parsed) return setErr('メールに書いてある数字を入れてください');
    setBusy(true);
    setErr('');
    const { error } =
      'code' in parsed
        ? await supabase().auth.verifyOtp({ email: email.trim(), token: parsed.code, type: 'email' })
        : await supabase().auth.verifyOtp({ token_hash: parsed.tokenHash, type: parsed.type });
    setBusy(false);
    if (error) return setErr('数字が違うか、時間が切れました（1回きり・1時間まで）。もう一度メールを送ってください');
    onDone();
  }
  async function pasteAndVerify() {
    try {
      const text = await navigator.clipboard.readText();
      setCode(text.trim());
      await verify(text);
    } catch {
      setErr('貼り付けができませんでした。下の欄を長押しして「ペースト」を選んでください');
    }
  }

  return (
    <div className="login">
      <h1>スタッフハブ</h1>
      {step === 'email' ? (
        <>
          <p>メールアドレスを入れてください</p>
          <input className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="例）name@example.com" />
          <button className="btn primary big" disabled={busy || !email.includes('@')} onClick={send}>
            {busy ? '送っています…' : 'ログインのメールを送る'}
          </button>
          <button className="btn ghost" disabled={!email.includes('@')} onClick={() => { setErr(''); setStep('code'); }}>もうメールが届いている</button>
        </>
      ) : (
        <>
          <p><b>{email.trim()}</b> にメールを送りました。メールに書いてある<b>数字</b>を入れてください。</p>
          <input
            className="input code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={/^\d*$/.test(code) ? code : ''}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ''));
            }}
            placeholder="123456"
          />
          <button className="btn primary big" disabled={busy || !parseLoginInput(code)} onClick={() => verify()}>
            {busy ? '確認中…' : 'ログイン'}
          </button>
          <details className="muted small">
            <summary>メールに数字がなく、リンクだけのとき</summary>
            <p>メールのリンクを<b>長押し</b>して<b>「リンクをコピー」</b>し、下のボタンを押してください。</p>
            <button className="btn big" disabled={busy} onClick={pasteAndVerify}>貼り付けてログイン</button>
          </details>
          <button className="btn ghost" onClick={() => { setCode(''); setStep('email'); }}>メールアドレスを入れ直す</button>
        </>
      )}
      {err && <p className="error">{err}</p>}
    </div>
  );
}

/** お試しモード：だれとして見るかを選ぶだけ */
function DemoLogin({ onDone }: { onDone: () => void }) {
  const [users, setUsers] = useState<{ id: string; name: string; roleLabel: string }[]>([]);
  useEffect(() => {
    fetch('/api/demo/users').then((r) => r.json()).then(setUsers).catch(() => {});
  }, []);
  return (
    <div className="login">
      <h1>スタッフハブ</h1>
      <p>お試しモードです。だれとして見ますか？</p>
      {users.map((u) => (
        <button
          key={u.id}
          className="btn big"
          onClick={() => {
            localStorage.setItem('demoUser', u.id);
            onDone();
          }}
        >
          {u.name}さん（{u.roleLabel}）
        </button>
      ))}
    </div>
  );
}
