import { EVENTS_MANIFEST } from "./manifest";

// 一覧画面用の軽量な目次（タイトル・フェス・日目）。
export { EVENTS_MANIFEST };

export type ManifestEntry = {
  title: string;
  /** 同じフェスの別日程をまとめるキー（例: "saienfes16"）。空なら単独のイベント扱い */
  festival?: string;
  /** フェス内での日目（1始まり） */
  day?: number;
};

const manifest = EVENTS_MANIFEST as Record<string, ManifestEntry>;

export const eventIds = Object.keys(EVENTS_MANIFEST);

export function eventExists(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(EVENTS_MANIFEST, id);
}

export function getManifestEntry(id: string): ManifestEntry | undefined {
  return eventExists(id) ? manifest[id] : undefined;
}

/**
 * 同じフェスの別日程のイベントID一覧（自分自身は含まない、日目順）。
 * festival が未設定のイベントは常に空配列。
 */
export function getFestivalSiblings(id: string): string[] {
  const festival = getManifestEntry(id)?.festival;
  if (!festival) return [];
  return eventIds
    .filter((other) => other !== id && manifest[other]?.festival === festival)
    .sort((a, b) => (manifest[a]?.day ?? 0) - (manifest[b]?.day ?? 0));
}

// 各イベントの本体データ（ステージ・タイムテーブル）は、
// 選択されて実際に必要になるまで読み込まない（動的import）。
const dataLoaders = import.meta.glob<{ default: any }>([
  "./*.ts",
  "!./manifest.ts",
  "!./index.ts",
]);

export async function loadEventData(id: string) {
  const loader = dataLoaders[`./${id}.ts`];
  if (!loader) return null;
  const mod = await loader();
  return mod.default;
}
