// Claude を呼ぶ窓口。毎回の利用額を記録し、月の上限に近づいたら伊藤さんに知らせる。
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { AI_MODELS, AI_PRICE_PER_MTOK, env, isDemoMode } from './config';
import { monthJst } from './dates';
import { notify } from './notify';
import { runtime } from './runtime';

export interface UsageNumbers {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

export function costUsd(model: string, u: UsageNumbers): number {
  const p = AI_PRICE_PER_MTOK[model];
  if (!p) return 0;
  return (
    (u.input_tokens * p.input +
      u.output_tokens * p.output +
      (u.cache_read_input_tokens ?? 0) * p.cacheRead +
      (u.cache_creation_input_tokens ?? 0) * p.cacheWrite) /
    1_000_000
  );
}

/** 今月の利用額（ドル） */
export async function monthSpend(): Promise<{ total: number; byPurpose: Record<string, number>; count: number }> {
  const { store } = runtime();
  const from = new Date(`${monthJst()}-01T00:00:00+09:00`).toISOString();
  const rows = await store.listAiUsageSince(from);
  const byPurpose: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    total += r.costUsd;
    byPurpose[r.purpose] = (byPurpose[r.purpose] ?? 0) + r.costUsd;
  }
  return { total, byPurpose, count: rows.length };
}

async function recordUsage(profileId: string | null, model: string, purpose: string, u: UsageNumbers) {
  const { store } = runtime();
  await store.addAiUsage({
    profileId,
    model,
    purpose,
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    costUsd: costUsd(model, u),
  });
  await checkBudget();
}

/** 上限の8割を超えたら、その月に1回だけ伊藤さんに知らせる */
export async function checkBudget(): Promise<void> {
  const { store } = runtime();
  const s = await store.getSettings();
  const { total } = await monthSpend();
  const month = monthJst();
  if (total < s.monthlyBudgetUsd * s.budgetAlertRatio) return;
  if ((await store.getKv('budgetAlerted')) === month) return;
  await store.setKv('budgetAlerted', month);
  const owner = s.escalate2ProfileId ?? (await store.listProfiles()).find((p) => p.role === 'owner')?.id;
  if (owner) {
    await notify(owner, 'budget', {
      title: `AIの利用額が今月 $${total.toFixed(2)} になりました（上限 $${s.monthlyBudgetUsd}）`,
      body: '管理画面で中身を確認できます。',
      url: '/admin',
    });
  }
}

/** 予算を超えていたら AI を止める（アプリのほかの機能は動く） */
async function overBudget(): Promise<boolean> {
  const { store } = runtime();
  const s = await store.getSettings();
  const { total } = await monthSpend();
  return total >= s.monthlyBudgetUsd;
}

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: env.anthropicApiKey });
  return client;
}

// ---- 使い道ごとの関数 ----

const ShrinkSchema = z.object({
  title: z.string().describe('今日1回で終わる小さなタスク名。「誰が・何を・いくつ」が分かる1文'),
  reason: z.string().describe('なぜこの大きさにしたか、20文字以内'),
});
export type ShrinkProposal = z.infer<typeof ShrinkSchema>;

// 変わらない部分を先頭に置き、キャッシュが効くようにする
const SHRINK_SYSTEM = `あなたは整骨院のスタッフを手伝う係です。
期日を過ぎて止まっているタスクを、今日の勤務中に1回で終わる小さな一歩に分けます。

決まりごと:
- 1文で、動詞で終わる（例:「〇〇さんに電話を3件かける」「価格表の見出しだけ作る」）
- 数がわかるものは数を入れる
- 「分析」「検討」「策定」「考える」だけで終わる言い方はしない。手を動かす行動にする
- 15分〜1時間で終わる大きさにする
- 元のタスクの目的からはずれない`;

/** A. 小さくして今日やる：AI が小さくした案を出す（軽いモデル） */
export async function proposeShrink(
  profileId: string,
  task: { title: string; nextStep: string | null; dueDate: string | null },
): Promise<ShrinkProposal> {
  if (isDemoMode() || !env.anthropicApiKey) {
    return { title: `「${task.title}」の最初の1つだけやる`, reason: 'お試しモードの案です' };
  }
  if (await overBudget()) {
    return { title: `「${task.title}」の最初の1つだけやる`, reason: '今月のAI上限のため定型の案です' };
  }
  const model = AI_MODELS.light;
  const res = await anthropic().messages.parse({
    model,
    max_tokens: 1024,
    output_config: { effort: 'low', format: zodOutputFormat(ShrinkSchema) },
    system: [{ type: 'text', text: SHRINK_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [
      {
        role: 'user',
        content: `止まっているタスク: ${task.title}\n期日: ${task.dueDate ?? 'なし'}\n次の一手のメモ: ${task.nextStep ?? 'なし'}`,
      },
    ],
  });
  await recordUsage(profileId, model, 'タスクを小さくする', res.usage);
  if (res.stop_reason === 'refusal' || !res.parsed_output) {
    return { title: `「${task.title}」の最初の1つだけやる`, reason: '定型の案です' };
  }
  return res.parsed_output;
}
