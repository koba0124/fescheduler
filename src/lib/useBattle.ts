// 決戦モード（計画通りにチケットが取れたかの記録と、代わりの回の提案）の状態とロジック
import { computed, onMounted, onUnmounted, ref, watch, type Ref } from "vue";
import {
  getFestivalSiblings,
  getManifestEntry,
  loadEventData,
} from "../events";
import {
  clearPlanBackup,
  isSoldOut,
  isTimeConflict,
  loadBattle,
  loadMode,
  loadPlan,
  loadPlanBackup,
  saveBattle,
  saveMode,
  savePlan,
  savePlanBackup,
  showKeyOf,
  timeToMinutes,
  type AppMode,
  type BattleState,
  type EventData,
  type Schedule,
} from "./schedule";

export type BattleStatus = "secured" | "failed" | "pending";

/** 代わりの候補（同じ日、または同じフェスの別の日の同じ公演の回） */
export type Alternative = {
  eventId: string;
  dayLabel: string;
  isOtherDay: boolean;
  schedule: Schedule;
  stageName: string;
  /** 未確定の計画と被っている場合、その公演の説明 */
  warnings: string[];
};

export type AlternativeResult = {
  /** すでに別の回を確保済みなら、その回 */
  resolvedBy: {
    eventId: string;
    dayLabel: string;
    isOtherDay: boolean;
    schedule: Schedule;
  } | null;
  candidates: Alternative[];
};

type DayContext = {
  eventId: string;
  dayLabel: string;
  isOtherDay: boolean;
  data: EventData;
  plan: number[];
  battle: BattleState;
};

const dayLabelOf = (eventId: string, data?: EventData | null) => {
  const entry = getManifestEntry(eventId);
  if (entry?.day) return `${entry.day}日目`;
  return data?.title ?? entry?.title ?? eventId;
};

const byStartTime = (a: Schedule, b: Schedule) =>
  timeToMinutes(a.startTime) - timeToMinutes(b.startTime);

export function useBattle(options: {
  eventId: Ref<string>;
  eventData: Ref<EventData | null>;
  favorites: Ref<number[]>;
  isSharedMode: Ref<boolean>;
}) {
  const { eventId, eventData, favorites, isSharedMode } = options;

  // --- モード ---
  const mode = ref<AppMode>("plan");
  const isBattleMode = computed(
    () => mode.value === "battle" && !isSharedMode.value,
  );
  const setMode = (m: AppMode) => {
    mode.value = m;
    if (eventId.value) saveMode(eventId.value, m);
  };

  // --- 決戦の結果（表示中の日） ---
  const battle = ref<BattleState>({ secured: [], failed: [] });
  const planBackup = ref<number[] | null>(null);

  // 別の日のデータ・保存内容を読み直すためのカウンタ（別タブでの変更や、別の日への書き込み時に進める）
  const storageTick = ref(0);
  const onStorage = () => {
    storageTick.value++;
  };
  onMounted(() => window.addEventListener("storage", onStorage));
  onUnmounted(() => window.removeEventListener("storage", onStorage));

  watch(
    eventId,
    (id) => {
      mode.value = id ? loadMode(id) : "plan";
      battle.value = id ? loadBattle(id) : { secured: [], failed: [] };
      planBackup.value = id ? loadPlanBackup(id) : null;
    },
    { immediate: true },
  );

  const persistBattle = () => {
    if (eventId.value) saveBattle(eventId.value, battle.value);
  };

  const statusOf = (id: number): BattleStatus | null => {
    if (battle.value.secured.includes(id)) return "secured";
    if (battle.value.failed.includes(id)) return "failed";
    if (favorites.value.includes(id)) return "pending";
    return null;
  };

  /** "none" は記録を消す（計画に入っていれば未確定に戻る） */
  const setStatus = (id: number, status: "secured" | "failed" | "none") => {
    const secured = battle.value.secured.filter((i) => i !== id);
    const failed = battle.value.failed.filter((i) => i !== id);
    if (status === "secured") secured.push(id);
    if (status === "failed") failed.push(id);
    battle.value = { secured, failed };
    persistBattle();
  };

  const resetBattle = () => {
    battle.value = { secured: [], failed: [] };
    persistBattle();
  };

  // --- 同じフェスの別の日 ---
  const siblingData = ref<Record<string, EventData>>({});
  watch(
    [eventId, isBattleMode],
    async ([id, active]) => {
      if (!active) return;
      const siblings = getFestivalSiblings(id);
      const loaded: Record<string, EventData> = {};
      for (const sib of siblings) {
        const data = await loadEventData(sib);
        if (data) loaded[sib] = data;
      }
      // 読み込み中に別のイベントへ遷移していたら捨てる
      if (eventId.value === id) siblingData.value = loaded;
    },
    { immediate: true },
  );
  watch(eventId, () => {
    siblingData.value = {};
  });

  const currentDay = computed<DayContext | null>(() => {
    if (!eventData.value) return null;
    return {
      eventId: eventId.value,
      dayLabel: dayLabelOf(eventId.value, eventData.value),
      isOtherDay: false,
      data: eventData.value,
      plan: favorites.value,
      battle: battle.value,
    };
  });

  const otherDays = computed<DayContext[]>(() => {
    void storageTick.value;
    return getFestivalSiblings(eventId.value).flatMap((id) => {
      const data = siblingData.value[id];
      if (!data) return [];
      return [
        {
          eventId: id,
          dayLabel: dayLabelOf(id, data),
          isOtherDay: true,
          data,
          plan: loadPlan(id),
          battle: loadBattle(id),
        },
      ];
    });
  });

  // --- 表示中の日の集計 ---
  const schedulesById = computed(() => {
    const map = new Map<number, Schedule>();
    eventData.value?.schedules.forEach((s) => map.set(s.id, s));
    return map;
  });

  const pick = (ids: number[]) =>
    ids
      .map((id) => schedulesById.value.get(id))
      .filter((s): s is Schedule => Boolean(s));

  const securedSchedules = computed(() => pick(battle.value.secured));

  /** 決戦モードで扱う公演（計画 ∪ 確保 ∪ 落選）を時刻順に */
  const battleEvents = computed(() => {
    const ids = new Set([
      ...favorites.value,
      ...battle.value.secured,
      ...battle.value.failed,
    ]);
    return pick([...ids]).sort(byStartTime);
  });

  const summary = computed(() => {
    const plan = pick(favorites.value);
    return {
      planCount: plan.length,
      securedInPlan: plan.filter((s) => battle.value.secured.includes(s.id))
        .length,
      securedTotal: securedSchedules.value.length,
      failed: plan.filter((s) => battle.value.failed.includes(s.id)).length,
      pending: plan.filter((s) => statusOf(s.id) === "pending").length,
    };
  });

  const stageNameIn = (data: EventData, stageId: string) =>
    data.stages.find((s) => s.id === stageId)?.name ?? stageId;

  const describe = (s: Schedule) => `${s.title}（${s.startTime}〜）`;

  /** その日の確保済みの公演のうち、指定の公演と時間が被るもの */
  const securedConflictsIn = (day: DayContext, target: Schedule) => {
    const margin = day.data.blockMargin ?? 0;
    return day.data.schedules.filter(
      (s) =>
        s.id !== target.id &&
        day.battle.secured.includes(s.id) &&
        isTimeConflict(target, s, day.data.stages, margin),
    );
  };

  /** その日の未確定の計画のうち、指定の公演と時間が被るもの */
  const pendingConflictsIn = (
    day: DayContext,
    target: Schedule,
    excludeId?: number,
  ) => {
    const margin = day.data.blockMargin ?? 0;
    return day.data.schedules.filter(
      (s) =>
        s.id !== target.id &&
        s.id !== excludeId &&
        day.plan.includes(s.id) &&
        !day.battle.secured.includes(s.id) &&
        !day.battle.failed.includes(s.id) &&
        isTimeConflict(target, s, day.data.stages, margin),
    );
  };

  /** 未確定の計画の公演が、確保済みの公演と被っているか（表示中の日） */
  const securedConflictsOf = (s: Schedule) =>
    currentDay.value ? securedConflictsIn(currentDay.value, s) : [];

  /** 決戦モードのグリッドで薄く表示する公演（確保済みと被る／同じ部屋で確保済み） */
  const isBattleBlocked = (s: Schedule) => {
    if (!currentDay.value || statusOf(s.id)) return false;
    const stage = currentDay.value.data.stages.find((st) => st.id === s.stageId);
    if (
      !stage?.allowMultiple &&
      !stage?.allowOverlap &&
      securedSchedules.value.some((x) => x.stageId === s.stageId)
    ) {
      return true;
    }
    return securedConflictsOf(s).length > 0;
  };

  /** 落選した公演について、同じ公演の他の回で行けるものを探す */
  const alternativesFor = (failed: Schedule): AlternativeResult => {
    const empty: AlternativeResult = { resolvedBy: null, candidates: [] };
    if (!currentDay.value) return empty;
    const key = showKeyOf(failed);
    const days = [currentDay.value, ...otherDays.value];

    for (const day of days) {
      // 落選した回自身は secured に入らない（setStatus で排他）ので、そのまま探してよい
      const got = day.data.schedules.find(
        (s) => day.battle.secured.includes(s.id) && showKeyOf(s) === key,
      );
      if (got) {
        return {
          resolvedBy: {
            eventId: day.eventId,
            dayLabel: day.dayLabel,
            isOtherDay: day.isOtherDay,
            schedule: got,
          },
          candidates: [],
        };
      }
    }

    const candidates: Alternative[] = [];
    for (const day of days) {
      day.data.schedules
        .filter(
          (s) =>
            showKeyOf(s) === key &&
            !(s.id === failed.id && !day.isOtherDay) &&
            !isSoldOut(s) &&
            !day.battle.failed.includes(s.id) &&
            securedConflictsIn(day, s).length === 0,
        )
        .sort(byStartTime)
        .forEach((s) => {
          candidates.push({
            eventId: day.eventId,
            dayLabel: day.dayLabel,
            isOtherDay: day.isOtherDay,
            schedule: s,
            stageName: stageNameIn(day.data, s.stageId),
            warnings: pendingConflictsIn(
              day,
              s,
              day.isOtherDay ? undefined : failed.id,
            ).map(describe),
          });
        });
    }
    return { resolvedBy: null, candidates };
  };

  const failedSchedules = computed(() => pick(battle.value.failed));

  /** グリッドで「代わりの候補」として強調する、表示中の日の公演ID */
  const alternativeIds = computed(() => {
    const ids = new Set<number>();
    failedSchedules.value.forEach((f) => {
      alternativesFor(f)
        .candidates.filter((c) => !c.isOtherDay)
        .forEach((c) => ids.add(c.schedule.id));
    });
    return ids;
  });

  /** 代わりの回を「取れた」にする（別の日の回なら、その日の記録に書き込む） */
  const secureAlternative = (alt: Alternative) => {
    if (!alt.isOtherDay) {
      setStatus(alt.schedule.id, "secured");
      return;
    }
    const other = loadBattle(alt.eventId);
    saveBattle(alt.eventId, {
      secured: [
        ...other.secured.filter((i) => i !== alt.schedule.id),
        alt.schedule.id,
      ],
      failed: other.failed.filter((i) => i !== alt.schedule.id),
    });
    storageTick.value++;
  };

  // --- 結果を計画に反映 ---

  /**
   * 反映後の計画：確保した公演（計画外も含む）＋ 未確定の計画のうち確保済みと被らないもの。
   * 落選した公演と、同じ公演をすでに確保済みの未確定の回は外す。
   */
  const appliedPlanPreview = computed(() => {
    const day = currentDay.value;
    if (!day) return { next: [] as number[], added: [] as Schedule[], removed: [] as Schedule[] };
    const securedKeys = new Set(securedSchedules.value.map(showKeyOf));
    const keptPending = pick(favorites.value).filter(
      (s) =>
        statusOf(s.id) === "pending" &&
        !securedKeys.has(showKeyOf(s)) &&
        securedConflictsIn(day, s).length === 0,
    );
    const next = [
      ...securedSchedules.value.map((s) => s.id),
      ...keptPending.map((s) => s.id),
    ];
    return {
      next,
      added: pick(next.filter((id) => !favorites.value.includes(id))),
      removed: pick(favorites.value.filter((id) => !next.includes(id))),
    };
  });

  const applyToPlan = () => {
    const { next, added, removed } = appliedPlanPreview.value;
    if (added.length === 0 && removed.length === 0) {
      alert("計画はすでに決戦の結果と一致しています。");
      return;
    }
    const lines = [
      "決戦の結果を計画に反映（上書き）しますか？",
      "",
      `追加 ${added.length}件 / 削除 ${removed.length}件`,
      ...added.map((s) => `＋ ${s.startTime} ${s.title}`),
      ...removed.map((s) => `－ ${s.startTime} ${s.title}`),
      "",
      "※ 反映前の計画は「元に戻す」で1回分だけ戻せます。",
    ];
    if (!confirm(lines.join("\n"))) return;
    savePlanBackup(eventId.value, favorites.value);
    planBackup.value = [...favorites.value];
    favorites.value = next;
    savePlan(eventId.value, next);
  };

  const undoApplyToPlan = () => {
    if (!planBackup.value) return;
    if (!confirm("反映前の計画に戻しますか？")) return;
    favorites.value = planBackup.value;
    savePlan(eventId.value, planBackup.value);
    clearPlanBackup(eventId.value);
    planBackup.value = null;
  };

  return {
    mode,
    isBattleMode,
    setMode,
    battle,
    statusOf,
    setStatus,
    resetBattle,
    battleEvents,
    securedSchedules,
    summary,
    securedConflictsOf,
    isBattleBlocked,
    alternativesFor,
    alternativeIds,
    secureAlternative,
    applyToPlan,
    undoApplyToPlan,
    planBackup,
    hasOtherDays: computed(() => getFestivalSiblings(eventId.value).length > 0),
  };
}
