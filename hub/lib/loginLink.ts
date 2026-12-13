// ログインのメールに入っているリンクから、ログイン用の合言葉（token_hash）を取り出す。
// Supabase 無料プランの標準メールは「Sign in」のリンクだけで、6桁の数字が入らない。
// iPhone のホーム画面アプリでは、リンクを押すと Safari / Chrome が開いてしまうため、
// リンクを長押しでコピー → アプリに貼り付け、でログインできるようにする。

export type LinkLogin = { tokenHash: string; type: 'magiclink' | 'email' | 'signup' | 'invite' };

const TYPES = ['magiclink', 'email', 'signup', 'invite'] as const;

/** 6〜8桁の数字なら 'code'、リンク（またはその一部）なら合言葉、どちらでもなければ null */
export function parseLoginInput(raw: string): { code: string } | LinkLogin | null {
  // メールアプリがリンクを包んでいる（google.com/url?q=… など）ときは、エンコードを戻してから探す
  let s = raw.trim();
  for (let i = 0; i < 2 && /%3[fF]|%3[dD]|%26/.test(s); i++) {
    try {
      s = decodeURIComponent(s);
    } catch {
      break;
    }
  }
  const digits = s.replace(/\s/g, '');
  if (/^\d{6,8}$/.test(digits)) return { code: digits };
  const m = s.match(/[?&#]token(?:_hash)?=([0-9a-fA-F]{20,})/);
  if (!m) return null;
  const t = s.match(/[?&#]type=([a-z]+)/)?.[1];
  const type = (TYPES as readonly string[]).includes(t ?? '') ? (t as LinkLogin['type']) : 'magiclink';
  return { tokenHash: m[1], type };
}
