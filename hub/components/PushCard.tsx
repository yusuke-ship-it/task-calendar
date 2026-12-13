'use client';
// 毎朝の通知を受け取る設定（1タップ）
import { useEffect, useState } from 'react';
import { useApp } from './AppShell';

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export function PushCard() {
  const { me, api, toast } = useApp();
  const [state, setState] = useState<'hidden' | 'ask' | 'needInstall'>('hidden');

  useEffect(() => {
    if (!me.vapidPublicKey) return;
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
    const ios = /iPhone|iPad/.test(navigator.userAgent);
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      if (ios && !standalone) setState('needInstall');
      return;
    }
    if (Notification.permission === 'granted') {
      // 端末の登録を念のため送り直す
      navigator.serviceWorker.ready.then(async (reg) => {
        const sub = await reg.pushManager.getSubscription();
        if (sub) await api('/api/push/subscribe', { body: sub.toJSON() }).catch(() => {});
        else setState('ask');
      });
      return;
    }
    if (Notification.permission === 'default') setState('ask');
  }, [me.vapidPublicKey, api]);

  async function enable() {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        toast('通知が許可されませんでした。設定アプリから許可できます');
        return setState('hidden');
      }
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(me.vapidPublicKey!) }));
      await api('/api/push/subscribe', { body: sub.toJSON() });
      await api('/api/push/test', { body: {} });
      toast('通知をオンにしました');
      setState('hidden');
    } catch (e) {
      toast((e as Error).message || '通知をオンにできませんでした');
    }
  }

  if (state === 'needInstall')
    return <p className="note">ホーム画面に追加すると、毎朝の通知が届くようになります（共有ボタン →「ホーム画面に追加」）。</p>;
  if (state !== 'ask') return null;
  return (
    <div className="card push">
      <div className="title">毎朝「今日やること」を通知で受け取る</div>
      <button className="btn primary" onClick={enable}>通知をオンにする</button>
    </div>
  );
}
