// 日付はすべて日本時間（JST）の "YYYY-MM-DD" 文字列で扱う

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function todayJst(now: Date = new Date()): string {
  return new Date(now.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);
}

export function monthJst(now: Date = new Date()): string {
  return todayJst(now).slice(0, 7);
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** a から b まで何日か（b - a） */
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

/** 0=日 … 6=土 */
export function weekday(date: string): number {
  return new Date(date + 'T00:00:00Z').getUTCDay();
}

/** Notion の日付（日時のこともある）から日付部分だけ取り出す */
export function datePart(v: string | null | undefined): string | null {
  if (!v) return null;
  return v.slice(0, 10);
}

const WD = ['日', '月', '火', '水', '木', '金', '土'];
/** 例: 12/15(月) */
export function shortLabel(date: string): string {
  const [, m, d] = date.split('-');
  return `${Number(m)}/${Number(d)}(${WD[weekday(date)]})`;
}
