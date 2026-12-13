import { NextResponse } from 'next/server';
import { HttpError } from './auth';
import { ActionError } from './services/actions';

export function ok(data: unknown) {
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

/** 画面に返すエラーは、専門用語を使わない1行にする */
export async function handle(fn: () => Promise<unknown>) {
  try {
    return ok(await fn());
  } catch (e) {
    if (e instanceof HttpError || e instanceof ActionError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error(e);
    return NextResponse.json({ error: 'うまくいきませんでした。少し待ってもう一度押してください' }, { status: 500 });
  }
}

export async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, '送られた内容が読めませんでした');
  }
}
