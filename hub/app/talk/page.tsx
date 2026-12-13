'use client';
import { AppShell } from '@/components/AppShell';

export default function Page() {
  return (
    <AppShell>
      <div className="page">
        <header className="head"><h1>話す</h1></header>
        <div className="card">
          <div className="title">次の段階で使えるようになります</div>
          <p className="muted">「今日のタスクは？」「これ登録しといて」「分析手伝って」に、AIが答えます。</p>
        </div>
      </div>
    </AppShell>
  );
}
