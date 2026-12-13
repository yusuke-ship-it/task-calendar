// 実行環境に応じて、本物（Supabase・Notion）か、お試し用（メモリ・偽Notion）を返す
import { isDemoMode } from './config';
import { NotionApi, type NotionGateway } from './notion/client';
import { FakeNotion } from './notion/fake';
import { MemoryStore } from './store/memory';
import { SupabaseStore } from './store/supabase';
import type { Store } from './store/types';
import { seedDemo } from './demo';

interface Runtime {
  store: Store;
  notion: NotionGateway;
}

const g = globalThis as unknown as { __hubRuntime?: Runtime };

export function runtime(): Runtime {
  if (!g.__hubRuntime) {
    if (isDemoMode()) {
      const store = new MemoryStore();
      const notion = new FakeNotion();
      seedDemo(store, notion);
      g.__hubRuntime = { store, notion };
    } else {
      g.__hubRuntime = { store: new SupabaseStore(), notion: new NotionApi() };
    }
  }
  return g.__hubRuntime;
}

/** テストで差し替えるため */
export function setRuntime(r: Runtime | undefined) {
  g.__hubRuntime = r;
}
