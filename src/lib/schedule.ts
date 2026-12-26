// タイムテーブル共通のロジック（時間計算・公演の同一判定・時間被り判定・localStorage 入出力）

export type Stage = {
  id: string;
  name: string;
  group?: string;
  /** 建物のまとまり（例：「桜川」「北堀江」）。違うエリアへの移動に時間がかかる場合だけ入れる */
  area?: string;
  allowMultiple?: string | boolean;
  allowOverlap?: string | boolean;
};

export type Schedule = {
  id: number;
  stageId: string;
  title: string;
  artist?: string;
  startTime: string;
  endTime: string;
  color: string;
  fee?: string | number | null;
  /** 公演の同一判定キー（任意）。空なら title を正規化したものを使う */
  showKey?: string;
  /** 注記（例：「1Fに集合」「チケット1枚で2名分」）。計画モードでのみ表示する */
  note?: string;
  /** 売り切れ。灰色で表示し、決戦モードの代わりの候補には出さない（選択自体は可能） */
  soldOut?: boolean | string;
};

/** 売り切れか（スプレッドシートのチェックボックス "TRUE" などの表記も受け付ける） */
export const isSoldOut = (s: Pick<Schedule, "soldOut">): boolean => {
  const v = s.soldOut;
  if (v === true) return true;
  if (!v) return false;
  return /^(true|1|○|◯|済|売切|売り切れ|完売)$/i.test(String(v).trim());
};

export type EventData = {
  title: string;
  startHour?: number;
  endHour?: number;
  blockMargin?: number;
  /** タイムテーブル画面の上に出すお知らせ（任意） */
  notice?: string;
  /** 違うエリア（Stage.area）の間の移動にかかる目安の分数（任意） */
  moveMinutes?: number;
  stages: Stage[];
  schedules: Schedule[];
};

export const timeToMinutes = (timeStr: string): number => {
  const [hours = 0, minutes = 0] = timeStr.split(":").map(Number);
  return hours * 60 + minutes;
};

/**
 * 公演名の表記ゆれを吸収するための正規化。
 * 全角半角(NFKC)・大文字小文字・空白の違いだけを吸収する控えめなルールにしている。
 * これで拾えない別名・略称などは、データ側の showKey で明示する。
 */
export const normalizeShowKey = (text: string): string =>
  String(text ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, "");

/** 「同じ公演の別の回」を判定するためのキー */
export const showKeyOf = (s: Schedule): string =>
  normalizeShowKey(s.showKey ? s.showKey : s.title);

const findStage = (stages: Stage[], id: string) =>
  stages.find((s) => s.id === id);

/**
 * 2つの公演が時間的に両立できないか（＝被っているか）。
 * どちらかのステージが allowOverlap なら被りとみなさない。
 * margin は「選択済み側」の前後に取る移動時間の余白（分）。
 */
export const isTimeConflict = (
  a: Schedule,
  b: Schedule,
  stages: Stage[],
  margin = 0,
): boolean => {
  if (findStage(stages, a.stageId)?.allowOverlap) return false;
  if (findStage(stages, b.stageId)?.allowOverlap) return false;
  const aStart = timeToMinutes(a.startTime);
  const aEnd = timeToMinutes(a.endTime);
  const bStart = timeToMinutes(b.startTime) - margin;
  const bEnd = timeToMinutes(b.endTime) + margin;
  return aStart < bEnd && aEnd > bStart;
};

export type MoveWarning = {
  from: Schedule;
  to: Schedule;
  fromArea: string;
  toArea: string;
  /** 前の公演の終演から次の公演の開演までの分数 */
  gap: number;
  /** 移動にかかる目安の分数 */
  need: number;
};

/**
 * 時間順に並べて隣り合う公演のうち、違うエリアへの移動が間に合わない組を返す。
 * area が空のステージ、moveMinutes が未設定のイベントでは何も返さない。
 */
export const findMoveWarnings = (
  schedules: Schedule[],
  data: Pick<EventData, "stages" | "moveMinutes"> | null | undefined,
): MoveWarning[] => {
  const need = Number(data?.moveMinutes) || 0;
  if (!data || need <= 0) return [];
  const areaOf = (s: Schedule) => findStage(data.stages, s.stageId)?.area || "";
  const sorted = [...schedules].sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime),
  );
  const result: MoveWarning[] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const from = sorted[i]!;
    const to = sorted[i + 1]!;
    const fromArea = areaOf(from);
    const toArea = areaOf(to);
    if (!fromArea || !toArea || fromArea === toArea) continue;
    const gap = timeToMinutes(to.startTime) - timeToMinutes(from.endTime);
    if (gap < need) result.push({ from, to, fromArea, toArea, gap, need });
  }
  return result;
};

// ---------- localStorage ----------

const readJson = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (e) {
    console.error(e);
    return fallback;
  }
};

const planKey = (eventId: string) => `fescheduler_favs_${eventId}`;
const planBackupKey = (eventId: string) => `fescheduler_favs_backup_${eventId}`;
const battleKey = (eventId: string) => `fescheduler_battle_${eventId}`;
const modeKey = (eventId: string) => `fescheduler_mode_${eventId}`;

/** 計画（＝お気に入り）の公演ID一覧 */
export const loadPlan = (eventId: string): number[] =>
  readJson<number[]>(planKey(eventId), []);

export const savePlan = (eventId: string, ids: number[]) =>
  localStorage.setItem(planKey(eventId), JSON.stringify(ids));

/** 「結果を計画に反映」で上書きする直前の計画（1つ前の分だけ保持） */
export const loadPlanBackup = (eventId: string): number[] | null =>
  readJson<number[] | null>(planBackupKey(eventId), null);

export const savePlanBackup = (eventId: string, ids: number[]) =>
  localStorage.setItem(planBackupKey(eventId), JSON.stringify(ids));

export const clearPlanBackup = (eventId: string) =>
  localStorage.removeItem(planBackupKey(eventId));

/** 決戦モードの結果。どちらにも入っていない計画の公演は「未確定」 */
export type BattleState = {
  /** 取れた公演（計画外の公演も含む） */
  secured: number[];
  /** 取れなかった公演 */
  failed: number[];
};

export const loadBattle = (eventId: string): BattleState => {
  const v = readJson<Partial<BattleState>>(battleKey(eventId), {});
  return {
    secured: Array.isArray(v.secured) ? v.secured : [],
    failed: Array.isArray(v.failed) ? v.failed : [],
  };
};

export const saveBattle = (eventId: string, state: BattleState) =>
  localStorage.setItem(battleKey(eventId), JSON.stringify(state));

export type AppMode = "plan" | "battle";

export const loadMode = (eventId: string): AppMode =>
  localStorage.getItem(modeKey(eventId)) === "battle" ? "battle" : "plan";

export const saveMode = (eventId: string, mode: AppMode) =>
  localStorage.setItem(modeKey(eventId), mode);
