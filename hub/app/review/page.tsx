'use client';
import { AppShell } from '@/components/AppShell';

export default function Page() {
  return (
    <AppShell>
      <div className="page">
        <header className="head"><h1>ふり返り</h1></header>
        <div className="card">
          <div className="title">次の段階で使えるようになります</div>
          <p className="muted">週に1回、7つの項目のどこで止まっているかを1画面で見られます。</p>
        </div>
      </div>
    </AppShell>
  );
}
