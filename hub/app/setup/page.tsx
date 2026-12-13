'use client';
// 準備用の画面：通知の鍵と、定期実行の合言葉を「このブラウザの中だけ」で作る。
// ここで作った値はどこにも送られません。表示された値を Vercel の画面に貼り付けてください。
import { useState } from 'react';

function b64url(buf: ArrayBuffer | Uint8Array) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export default function Setup() {
  const [vals, setVals] = useState<{ name: string; value: string }[] | null>(null);

  async function make() {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const pub = await crypto.subtle.exportKey('raw', pair.publicKey);
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const secret = new Uint8Array(32);
    crypto.getRandomValues(secret);
    setVals([
      { name: 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', value: b64url(pub) },
      { name: 'VAPID_PRIVATE_KEY', value: jwk.d ?? '' },
      { name: 'CRON_SECRET', value: b64url(secret) },
    ]);
  }

  return (
    <div className="page">
      <header className="head"><h1>準備：秘密の値を作る</h1></header>
      <p>このボタンで作った値は、このブラウザの中だけで作られ、どこにも送られません。</p>
      <p className="muted small">1回だけ作って、Vercel の「Environment Variables」に1つずつ貼り付けてください。作り直すと、通知の登録をやり直すことになります。</p>
      <button className="btn primary big" onClick={make}>値を作る</button>
      {vals?.map((v) => (
        <div key={v.name} className="card">
          <div className="title">{v.name}</div>
          <textarea className="input" readOnly rows={2} value={v.value} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={() => navigator.clipboard.writeText(v.value)}>コピー</button>
        </div>
      ))}
    </div>
  );
}
