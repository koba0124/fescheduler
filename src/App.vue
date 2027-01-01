<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import {
  Heart,
  Clock,
  Calendar,
  AlertCircle,
  Check,
  Twitter,
  Link as LinkIcon,
  List,
  Grid,
  MapPin,
  ChevronRight,
  ChevronDown,
  Home,
  EyeOff,
  LogIn,
  Menu,
  X,
  Import,
  LogOut,
  HelpCircle,
  Minimize,
  Maximize,
  Swords,
  NotebookPen,
  CircleCheck,
  CircleX,
  Hourglass,
  ClipboardCheck,
  Undo2,
  Footprints,
  Megaphone,
} from "lucide-vue-next";
import { useBattle } from "./lib/useBattle";
import { isSoldOut, findMoveWarnings } from "./lib/schedule";
import BattleEventCard from "./components/BattleEventCard.vue";
import BattleSummary from "./components/BattleSummary.vue";

// ==========================================
// データ・設定定義セクション
// ==========================================

const APP_NAME = "FEScheduler";
import { EVENTS_MANIFEST, eventExists, loadEventData } from "./events";

// ==========================================
// ロジック
// ==========================================

// --- ルーティング管理 ---
const currentHash = ref(window.location.hash);
const eventId = computed(() => {
  let hash = currentHash.value.replace(/^#\//, "").replace(/^#/, "");
  hash = hash.split("?")[0];
  return hash.split("/")[0] || "";
});

const currentView = computed(() => {
  if (!eventId.value) return "list";
  if (eventExists(eventId.value)) return "timetable";
  return "404";
});

// --- イベント一覧 ---
// manifest の並び順（新しい順）のまま、先頭の数件だけ表示して残りは折りたたむ
const RECENT_EVENT_COUNT = 6;
const eventList = Object.entries(EVENTS_MANIFEST).map(([key, data]) => ({
  key,
  ...data,
}));
const showAllEvents = ref(false);
const visibleEventList = computed(() =>
  showAllEvents.value ? eventList : eventList.slice(0, RECENT_EVENT_COUNT),
);
const hiddenEventCount = eventList.length - RECENT_EVENT_COUNT;

const updateHash = () => {
  currentHash.value = window.location.hash;
};
onMounted(() => window.addEventListener("hashchange", updateHash));
onUnmounted(() => window.removeEventListener("hashchange", updateHash));

// --- 共通ロジック ---
const timeToMinutes = (timeStr) => {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return hours * 60 + minutes;
};

// --- ステート管理 ---
const favorites = ref([]);
const hiddenStageIds = ref([]);
const showOnlyFavorites = ref(false);
const copied = ref(false);
const viewMode = ref("grid");
const isMenuOpen = ref(false);
const isSharedMode = ref(false);
const eventLoadComplete = ref(false);

// スリム幅モードのステート管理
const isNarrowMode = ref(false);
const PIXELS_PER_MINUTE = 2.5;

onMounted(() => {
  // 初期化時にローカルストレージから設定を読み込み
  const storedNarrowMode = localStorage.getItem("fescheduler_narrow");
  if (storedNarrowMode !== null) {
    isNarrowMode.value = storedNarrowMode === "true";
  }
});

watch(isNarrowMode, (newVal) => {
  localStorage.setItem("fescheduler_narrow", String(newVal));
});

// 選択中イベントの本体データ（ステージ・タイムテーブル）は、
// eventId が変わるたびに動的import で読み込む（一覧画面や404では読み込まない）。
const eventData = ref(null);
watch(
  eventId,
  async (id) => {
    eventData.value = null;
    eventLoadComplete.value = false;
    if (!eventExists(id)) return;
    const data = await loadEventData(id);
    // 読み込み中に別のイベントへ遷移していた場合は結果を捨てる
    if (eventId.value === id) {
      eventData.value = data;
      eventLoadComplete.value = true;
    }
  },
  { immediate: true },
);

// --- 決戦モード ---
const {
  isBattleMode,
  setMode,
  statusOf,
  setStatus,
  resetBattle,
  battleEvents,
  securedSchedules,
  summary: battleSummary,
  securedConflictsOf,
  isBattleBlocked,
  alternativesFor,
  alternativeIds,
  secureAlternative,
  applyToPlan,
  undoApplyToPlan,
  planBackup,
} = useBattle({ eventId, eventData, favorites, isSharedMode });

// グリッドでタップした公演（決戦モードの結果入力シートに表示）
const battleSheetEventId = ref(null);
const battleSheetEvent = computed(() =>
  battleSheetEventId.value === null
    ? null
    : (eventData.value?.schedules.find(
        (s) => s.id === battleSheetEventId.value,
      ) ?? null),
);
watch(eventId, () => (battleSheetEventId.value = null));

// 決戦モードへの切替。初めて使うときだけ、おすすめのリスト表示で開く
// （計画を上から順にチェックしていく使い方が基本なので）
const BATTLE_INTRO_KEY = "fescheduler_battle_intro_seen";
const switchToBattle = () => {
  if (!localStorage.getItem(BATTLE_INTRO_KEY)) {
    localStorage.setItem(BATTLE_INTRO_KEY, "1");
    viewMode.value = "list";
  }
  setMode("battle");
};

const confirmResetBattle = () => {
  if (confirm("このイベント（この日）の決戦の結果をすべて消しますか？")) {
    resetBattle();
  }
};

const startHour = computed(() => eventData.value?.startHour ?? 10);
const endHour = computed(() => eventData.value?.endHour ?? 21);
const startMinutes = computed(() => startHour.value * 60);

// --- Computed: ステージ表示・グルーピング制御 ---

const visibleStagesRaw = computed(() => {
  if (!eventData.value) return [];
  return eventData.value.stages.filter(
    (s) => !hiddenStageIds.value.includes(s.id),
  );
});

const hiddenStages = computed(() => {
  if (!eventData.value) return [];
  return eventData.value.stages.filter((s) =>
    hiddenStageIds.value.includes(s.id),
  );
});

const groupedVisibleStages = computed(() => {
  const stages = visibleStagesRaw.value;
  const result = [];
  let currentGroup = null;

  stages.forEach((stage) => {
    const gName = stage.group || "";
    if (!currentGroup || currentGroup.name !== gName) {
      currentGroup = { name: gName, stages: [] };
      result.push(currentGroup);
    }
    currentGroup.stages.push(stage);
  });

  return result;
});

const toggleStageVisibility = (stageId) => {
  if (hiddenStageIds.value.includes(stageId)) {
    hiddenStageIds.value = hiddenStageIds.value.filter((id) => id !== stageId);
  } else {
    hiddenStageIds.value = [...hiddenStageIds.value, stageId];
  }
};

// --- お気に入り管理 ---
const loadFavorites = () => {
  // eventData は動的importで遅れて届くため、ここではID存在チェックだけで判定する
  if (!eventExists(eventId.value)) return;

  let queryString = "";
  if (window.location.hash.includes("?")) {
    queryString = window.location.hash.split("?")[1];
  } else if (window.location.search) {
    queryString = window.location.search.substring(1);
  }

  const params = new URLSearchParams(queryString);
  const sharedIds = params.get("ids");

  if (sharedIds) {
    try {
      const parsed = sharedIds
        .split(",")
        .map(Number)
        .filter((n) => !isNaN(n));
      if (parsed.length > 0) {
        favorites.value = parsed;
        isSharedMode.value = true;
        return;
      }
    } catch (e) {
      console.error(e);
    }
  }

  isSharedMode.value = false;
  const key = `fescheduler_favs_${eventId.value}`;
  const stored = localStorage.getItem(key);
  if (stored) favorites.value = JSON.parse(stored);
  else favorites.value = [];
};

watch(
  eventLoadComplete,
  () => {
    favorites.value = [];
    hiddenStageIds.value = [];
    isMenuOpen.value = false;
    loadFavorites();
  },
  { immediate: true },
);

watch(
  favorites,
  (newVal) => {
    if (eventData.value && !isSharedMode.value) {
      localStorage.setItem(
        `fescheduler_favs_${eventId.value}`,
        JSON.stringify(newVal),
      );
    }
  },
  { deep: true },
);

const importSharedSchedule = () => {
  if (
    !confirm(
      "現在表示中のスケジュールを、自分のスケジュールとして保存（上書き）しますか？",
    )
  ) {
    return;
  }

  isSharedMode.value = false;

  localStorage.setItem(
    `fescheduler_favs_${eventId.value}`,
    JSON.stringify(favorites.value),
  );

  const baseUrl = window.location.href.split("?")[0];
  window.history.replaceState(null, "", baseUrl);

  alert("スケジュールを保存しました。編集可能になります。");
};

const exitSharedMode = () => {
  const baseUrl = window.location.href.split("?")[0];
  window.history.replaceState(null, "", baseUrl);

  isSharedMode.value = false;
  loadFavorites();
};

const toggleFavorite = (id) => {
  if (isSharedMode.value) return;

  if (favorites.value.includes(id)) {
    favorites.value = favorites.value.filter((i) => i !== id);
  } else {
    favorites.value = [...favorites.value, id];
  }
};

const handleCopyLink = () => {
  const currentUrl = window.location.href;
  const baseUrl = currentUrl.includes("?")
    ? currentUrl.split("?")[0]
    : currentUrl;

  const params =
    favorites.value.length > 0 ? `?ids=${favorites.value.join(",")}` : "";
  const url = `${baseUrl}${params}`;

  navigator.clipboard.writeText(url).then(() => {
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  });
};

const handleTwitterShare = () => {
  const currentUrl = window.location.href;
  const baseUrl = currentUrl.includes("?")
    ? currentUrl.split("?")[0]
    : currentUrl;

  const params =
    favorites.value.length > 0 ? `?ids=${favorites.value.join(",")}` : "";
  const url = `${baseUrl}${params}`;
  const text = `${eventData.value.title}のマイタイムテーブルを作成しました！\n\n#${APP_NAME}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  window.open(twitterUrl, "_blank");
};

// --- データ算出 ---
const favoriteEvents = computed(() => {
  if (!eventData.value) return [];
  return eventData.value.schedules.filter((e) =>
    favorites.value.includes(e.id),
  );
});

// Myタイムテーブルに追加されたイベントの合計参加費を計算
const totalFee = computed(() => {
  return favoriteEvents.value.reduce((sum, event) => {
    const fee = Number(event.fee);
    if (
      !isNaN(fee) &&
      event.fee !== null &&
      event.fee !== undefined &&
      event.fee !== ""
    ) {
      return sum + fee;
    }
    return sum;
  }, 0);
});

// 時間帯の帯・列のグレーアウトの基準にする公演
// 計画モードでは計画（お気に入り）、決戦モードでは確保できた公演
const activeSelectedEvents = computed(() =>
  isBattleMode.value ? securedSchedules.value : favoriteEvents.value,
);

const blockedBandsEvents = computed(() => {
  if (!eventData.value) return [];
  return activeSelectedEvents.value.filter((fav) => {
    const stageInfo = eventData.value.stages.find((s) => s.id === fav.stageId);
    // allowOverlapが設定されているステージのイベントは帯を出さない
    return !stageInfo?.allowOverlap;
  });
});

const displayedEvents = computed(() => {
  if (!eventData.value) return [];
  if (!showOnlyFavorites.value) return eventData.value.schedules;
  if (isBattleMode.value) {
    // 決戦モードの「Myのみ」：計画・確保・落選に加え、代わりの候補も出す
    const ids = new Set(battleEvents.value.map((e) => e.id));
    return eventData.value.schedules.filter(
      (e) => ids.has(e.id) || alternativeIds.value.has(e.id),
    );
  }
  return favoriteEvents.value;
});

// 計画モードでも「確保済みかどうか」を見分けられるように（共有表示中は自分の結果を出さない）
const isSecured = (id) =>
  !isSharedMode.value && statusOf(id) === "secured";

const handleEventClick = (event) => {
  if (isBattleMode.value) {
    battleSheetEventId.value = event.id;
    return;
  }
  if (!isBlocked(event)) toggleFavorite(event.id);
};

// 売り切れの公演：灰色にするが、確保できている人もいるのでクリックは可能
const SOLD_OUT_CELL_CLASS =
  "z-0 grayscale opacity-60 border-l-4 border-gray-300 cursor-pointer hover:opacity-90";

// グリッドの公演セルの見た目（決戦モード）
const battleCellClass = (event) => {
  const status = statusOf(event.id);
  if (status === "secured")
    return "z-10 ring-2 ring-emerald-500 shadow-md bg-emerald-50 border-emerald-500 cursor-pointer";
  if (status === "failed")
    return "z-10 ring-2 ring-rose-400 bg-rose-50 border-rose-300 opacity-70 cursor-pointer";
  if (status === "pending")
    return "z-10 ring-2 ring-amber-400 shadow-md bg-amber-50 border-amber-400 cursor-pointer";
  if (alternativeIds.value.has(event.id))
    return "z-10 outline-2 outline-dashed outline-amber-500 outline-offset-1 shadow-md border-l-4 cursor-pointer";
  if (isBattleBlocked(event))
    return "z-0 opacity-40 grayscale bg-gray-200 border-gray-300 cursor-pointer";
  if (isSoldOut(event)) return SOLD_OUT_CELL_CLASS;
  return "shadow-sm border-l-4 opacity-90 hover:opacity-100 hover:z-20 cursor-pointer";
};

// --- エリア間の移動の警告 ---
// 計画モードでは計画、決戦モードでは「取れなかった」以外（確保＋未確定）の公演で、
// 隣り合う公演が違うエリアにあり、移動の目安時間より間が短い組を探す
const moveCheckEvents = computed(() =>
  isBattleMode.value
    ? battleEvents.value.filter((e) => statusOf(e.id) !== "failed")
    : favoriteEvents.value,
);
const moveWarnings = computed(() =>
  findMoveWarnings(moveCheckEvents.value, eventData.value),
);
// 前の公演のID → 警告（リストで、前の公演の下に出す）
const moveWarningAfter = computed(
  () => new Map(moveWarnings.value.map((w) => [w.from.id, w])),
);
// 次の公演のID → 警告（タイムテーブルで、次の公演のマスに印を出す）
const moveWarningBefore = computed(
  () => new Map(moveWarnings.value.map((w) => [w.to.id, w])),
);
const moveWarningText = (w) =>
  `${w.fromArea}→${w.toArea}の移動：次の公演まで${w.gap}分（目安${w.need}分）`;

// --- イベントのお知らせ ---
// 閉じたら、同じ文面の間は出さない（文面が変わったらまた出す）
const noticeKey = (id) => `fescheduler_notice_closed_${id}`;
const noticeClosedText = ref(null);
watch(
  eventId,
  (id) => (noticeClosedText.value = id ? localStorage.getItem(noticeKey(id)) : null),
  { immediate: true },
);
const showNotice = computed(
  () =>
    !!eventData.value?.notice &&
    noticeClosedText.value !== eventData.value.notice,
);
const closeNotice = () => {
  localStorage.setItem(noticeKey(eventId.value), eventData.value.notice);
  noticeClosedText.value = eventData.value.notice;
};

const sortedFavorites = computed(() => {
  return [...favoriteEvents.value].sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime),
  );
});

const timeSlots = computed(() => {
  const slots = [];
  for (let h = startHour.value; h <= endHour.value; h++) {
    slots.push(`${h}:00`);
    if (h !== endHour.value) slots.push(`${h}:30`);
  }
  return slots;
});

// イベント選択時に前後何分ぶんをブロックするか（各イベントデータの blockMargin に定義）
const blockMargin = computed(() => eventData.value?.blockMargin ?? 0);

const isStageBlocked = (stageId) => {
  const stageInfo = eventData.value?.stages.find((s) => s.id === stageId);
  if (stageInfo?.allowMultiple) return false;
  // allowOverlap が設定されているステージは縦の列のグレーアウトもしない
  if (stageInfo?.allowOverlap) return false;
  return activeSelectedEvents.value.some((f) => f.stageId === stageId);
};

const isBlocked = (targetEvent) => {
  // すでにお気に入りになっているものは常に選択可能
  if (favorites.value.includes(targetEvent.id)) return false;

  // 同じ列（ステージ）のブロック設定をチェック
  if (isStageBlocked(targetEvent.stageId)) {
    return true;
  }

  const targetStageInfo = eventData.value?.stages.find(
    (s) => s.id === targetEvent.stageId,
  );
  // 時間被りを許容する（横のブロックをしない）設定があればチェックをパス
  if (targetStageInfo?.allowOverlap) {
    return false;
  }

  // 時間かぶりのブロックチェック
  const tStart = timeToMinutes(targetEvent.startTime);
  const tEnd = timeToMinutes(targetEvent.endTime);
  return favoriteEvents.value.some((f) => {
    const fStageInfo = eventData.value?.stages.find((s) => s.id === f.stageId);
    // すでに登録されている予定が時間被り許容設定なら無視する
    if (fStageInfo?.allowOverlap) {
      return false;
    }

    const fStart = timeToMinutes(f.startTime) - blockMargin.value;
    const fEnd = timeToMinutes(f.endTime) + blockMargin.value;
    return tStart < fEnd && tEnd > fStart;
  });
};

const getStageName = (id) => {
  return eventData.value?.stages.find((s) => s.id === id)?.name || id;
};

const withCloseMenu = (fn) => {
  fn();
  isMenuOpen.value = false;
};
</script>

<template>
  <div
    class="flex flex-col h-screen bg-gray-50 font-sans text-gray-800 overflow-hidden select-none"
  >
    <!-- ========================================== -->
    <!--  イベント一覧 (Landing Page) -->
    <!-- ========================================== -->
    <div
      v-if="currentView === 'list'"
      class="flex-1 overflow-y-auto bg-gray-50 flex flex-col w-full"
    >
      <header
        class="bg-white border-b border-gray-200 py-4 px-6 shadow-sm flex items-center justify-between"
      >
        <div class="flex items-center gap-2">
          <Calendar class="w-8 h-8" />
          <h1 class="text-2xl font-bold text-indigo-600">{{ APP_NAME }}</h1>
        </div>
        <a
          href="https://note.com/asami_konno/n/naa04f372012a"
          target="_blank"
          rel="noopener noreferrer"
          class="ml-auto text-gray-400 hover:text-indigo-600 transition-colors"
          title="ヘルプページを開く"
        >
          <HelpCircle class="w-7 h-7" />
        </a>
      </header>
      <main class="flex-1 max-w-4xl mx-auto w-full p-6">
        <h2 class="text-xl font-bold text-gray-800 mb-6">イベント一覧</h2>
        <div class="grid gap-4 md:grid-cols-2">
          <a
            v-for="data in visibleEventList"
            :key="data.key"
            :href="`#/${data.key}`"
            class="block group"
          >
            <div
              class="bg-white rounded-xl shadow-sm border border-gray-200 p-6 transition-all group-hover:shadow-md group-hover:border-indigo-300 flex justify-between items-center"
            >
              <div>
                <h3
                  class="text-xl font-bold text-gray-800 group-hover:text-indigo-600 mb-2"
                >
                  {{ data.title }}
                </h3>
              </div>
              <ChevronRight
                class="w-6 h-6 text-gray-300 group-hover:text-indigo-500"
              />
            </div>
          </a>
        </div>
        <button
          v-if="hiddenEventCount > 0"
          @click="showAllEvents = !showAllEvents"
          class="mt-4 w-full flex items-center justify-center gap-1 py-2.5 rounded-xl border border-dashed border-gray-300 text-sm font-bold text-gray-500 hover:bg-white hover:text-indigo-600 hover:border-indigo-300 transition-colors"
        >
          <ChevronDown
            class="w-4 h-4 transition-transform"
            :class="showAllEvents ? 'rotate-180' : ''"
          />
          {{
            showAllEvents
              ? "過去のイベントを閉じる"
              : `過去のイベントを表示（${hiddenEventCount}件）`
          }}
        </button>
        <!-- お知らせ（周知が済んだら削除してよい） -->
        <div
          class="mt-8 flex items-start gap-3 bg-rose-50 border border-rose-200 rounded-xl p-4 text-sm text-gray-700"
        >
          <Swords class="w-5 h-5 text-rose-600 flex-none mt-0.5" />
          <div>
            <b class="text-rose-700">【決戦モード】を追加しました。</b><br />
            チケット発売当日に、計画した公演が取れたかを記録できます。取れなかった公演は、別の時間の回を候補として表示します。<br />
            詳しくは右上の
            <a
              href="https://note.com/asami_konno/n/naa04f372012a"
              target="_blank"
              rel="noopener noreferrer"
              class="text-indigo-600 hover:underline"
              >ヘルプ</a
            >をご覧ください。
          </div>
        </div>
        <h2 class="text-xl font-bold text-gray-800 mt-10 mb-6">注意事項</h2>
        <div class="grid gap-4 md:grid-cols-1">
          このアプリは個人で作成されたものであり、イベントの主催者とは一切関係ありません。<br />
          ご自由にお使いいただけますが、掲載されているイベント情報が最新のものである保証はありません。<br />
          <b>最新の情報は、公式の発表やウェブサイトをご確認ください。</b><br />
          <div class="border border-blue-400 p-4">
            <ul>
              <li>
                大阪最宴祭16については、
                <a
                  href="https://nazotoki-timetable.github.io/saienfes16/"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-indigo-600 hover:underline"
                  >公式のタイムテーブル作成サイト</a
                >があります。
              </li>
            </ul>
          </div>
          <br />
          このアプリの利用により生じたいかなる損害についても、作者は一切の責任を負いかねますので、ご了承ください。<br />
          また、バグ報告・機能要望は歓迎いたしますが、対応をお約束するものではありません。
          <a
            href="https://twitter.com/asami_konno"
            target="_blank"
            class="text-indigo-600 hover:underline"
            >ご連絡はこちらまでお願いします</a
          ><br />
        </div>
      </main>
      <footer class="text-center py-6 text-gray-400 text-sm">
        &copy; {{ APP_NAME }} created by 小判
      </footer>
    </div>

    <!-- ========================================== -->
    <!--  404 Not Found -->
    <!-- ========================================== -->
    <div
      v-else-if="currentView === '404'"
      class="flex flex-col items-center justify-center h-screen bg-gray-50 p-4 w-full"
    >
      <AlertCircle class="w-12 h-12 text-gray-400 mb-4" />
      <h2 class="text-xl font-bold text-gray-800 mb-2">
        イベントが見つかりません
      </h2>
      <p class="text-gray-600 mb-6">
        ID: {{ eventId }} は存在しないか、削除されました。
      </p>
      <a
        href="#/"
        class="px-6 py-2 bg-indigo-600 text-white rounded-full font-bold hover:bg-indigo-700 transition-colors"
      >
        イベント一覧へ戻る
      </a>
    </div>

    <!-- ========================================== -->
    <!--  タイムテーブル画面 -->
    <!-- ========================================== -->
    <template v-else>
      <!-- イベントデータを動的importで読み込み中 -->
      <div
        v-if="!eventData"
        class="flex flex-col items-center justify-center h-screen bg-gray-50 w-full text-gray-400 gap-2"
      >
        読み込み中…
      </div>
      <template v-else>
        <!-- 共有モード時のインフォメーションバー -->
        <div
          v-if="isSharedMode"
          class="flex-none bg-indigo-600 text-white px-4 py-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-sm shadow-md z-40 relative"
        >
          <div class="flex items-center gap-2">
            <AlertCircle class="w-4 h-4 text-indigo-200 flex-shrink-0" />
            <span class="font-bold">共有されたスケジュールを表示中</span>
          </div>
          <div class="flex items-center gap-2 w-full sm:w-auto">
            <button
              @click="exitSharedMode"
              class="flex-1 sm:flex-none text-indigo-100 px-3 py-1.5 rounded-full text-xs font-bold hover:bg-indigo-700 hover:text-white flex items-center justify-center gap-1 transition-all border border-indigo-400/50"
            >
              <LogOut class="w-3 h-3" />
              通常モードに戻る
            </button>
            <button
              @click="importSharedSchedule"
              class="flex-1 sm:flex-none bg-white text-indigo-700 px-3 py-1.5 rounded-full text-xs font-bold hover:bg-indigo-50 flex items-center justify-center gap-1 shadow-sm transition-all"
            >
              <Import class="w-3 h-3" />
              自分の予定として保存
            </button>
          </div>
        </div>

        <header
          class="flex-none bg-white border-b border-gray-200 shadow-sm z-30"
        >
          <div
            class="max-w-7xl mx-auto px-4 py-3 flex justify-between items-center gap-2"
          >
            <div class="flex items-center gap-2 flex-1 min-w-0">
              <a
                href="#/"
                class="p-1.5 -ml-2 rounded-full hover:bg-gray-100 text-gray-500 transition-colors"
                title="一覧に戻る"
              >
                <Home class="w-5 h-5" />
              </a>
              <h1
                class="text-lg font-bold flex items-center gap-2 text-gray-900 truncate"
              >
                <Calendar class="w-5 h-5 text-indigo-600 flex-shrink-0" />
                <span class="truncate">{{ eventData.title }}</span>
              </h1>
            </div>

            <!-- PC用メニュー (md以上で表示) -->
            <div class="hidden md:flex items-center gap-2">
              <!-- 計画 / 決戦 モード切替（共有表示中は計画のみ） -->
              <div
                v-if="!isSharedMode"
                class="flex bg-gray-100 rounded-lg p-1 mr-1"
              >
                <button
                  @click="setMode('plan')"
                  :class="`flex items-center gap-1 px-2.5 py-1 rounded-md text-sm font-bold transition-all ${!isBattleMode ? 'bg-white shadow-sm text-indigo-600' : 'text-gray-400'}`"
                  title="理想のタイムテーブルを組む"
                >
                  <NotebookPen class="w-4 h-4" />計画
                </button>
                <button
                  @click="switchToBattle"
                  :class="`flex items-center gap-1 px-2.5 py-1 rounded-md text-sm font-bold transition-all ${isBattleMode ? 'bg-rose-600 shadow-sm text-white' : 'text-gray-400'}`"
                  title="チケットが取れたかを記録する"
                >
                  <Swords class="w-4 h-4" />決戦
                </button>
              </div>

              <div class="flex bg-gray-100 rounded-lg p-1 mr-1">
                <button
                  @click="viewMode = 'grid'"
                  :class="`p-1.5 rounded-md transition-all ${viewMode === 'grid' ? 'bg-white shadow-sm text-indigo-600' : 'text-gray-400'}`"
                  title="タイムテーブル表示"
                >
                  <Grid class="w-4 h-4" />
                </button>
                <button
                  @click="viewMode = 'list'"
                  :class="`p-1.5 rounded-md transition-all ${viewMode === 'list' ? 'bg-white shadow-sm text-indigo-600' : 'text-gray-400'}`"
                  title="リスト表示"
                >
                  <List class="w-4 h-4" />
                </button>
              </div>

              <!-- 共有モード時・決戦モード時はシェアボタンを隠す（共有するのは計画） -->
              <template v-if="!isSharedMode && !isBattleMode">
                <button
                  @click="handleCopyLink"
                  :class="`flex items-center justify-center w-9 h-9 rounded-full text-sm font-bold transition-all border ${copied ? 'bg-green-100 text-green-700 border-green-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`"
                  title="リンクをコピー"
                >
                  <Check v-if="copied" class="w-4 h-4" />
                  <LinkIcon v-else class="w-4 h-4" />
                </button>

                <button
                  @click="handleTwitterShare"
                  class="flex items-center justify-center px-3 py-2 rounded-full text-sm font-bold transition-all bg-black text-white border border-black hover:bg-gray-800 shadow-sm gap-1.5"
                  title="X(Twitter)でポスト"
                >
                  <Twitter class="w-4 h-4" />
                  <span>ポスト</span>
                </button>
              </template>

              <!-- タイムテーブル時の表示切替フィルター -->
              <div
                v-if="viewMode === 'grid'"
                class="flex items-center gap-2 ml-1"
              >
                <button
                  @click="isNarrowMode = !isNarrowMode"
                  :class="`flex items-center justify-center px-3 py-2 rounded-full text-sm font-bold transition-all gap-1.5 ${isNarrowMode ? 'bg-indigo-100 text-indigo-700 shadow-inner' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`"
                  title="列幅の切り替え"
                >
                  <Minimize v-if="!isNarrowMode" class="w-4 h-4" />
                  <Maximize v-else class="w-4 h-4" />
                  <span>{{ isNarrowMode ? "スリム幅" : "通常幅" }}</span>
                </button>

                <button
                  @click="showOnlyFavorites = !showOnlyFavorites"
                  :class="`flex items-center justify-center px-4 py-2 rounded-full text-sm font-bold transition-all gap-2 ${showOnlyFavorites ? 'bg-pink-500 text-white shadow-md' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`"
                  title="フィルター切り替え"
                >
                  <Heart
                    :class="`w-4 h-4 ${showOnlyFavorites ? 'fill-current' : ''}`"
                  />
                  <span>{{ showOnlyFavorites ? "Myのみ" : "全て" }}</span>
                </button>
              </div>

              <a
                href="https://note.com/asami_konno/n/naa04f372012a"
                target="_blank"
                rel="noopener noreferrer"
                class="ml-auto pl-2 text-gray-400 hover:text-indigo-600 transition-colors"
                title="ヘルプページを開く"
              >
                <HelpCircle class="w-7 h-7" />
              </a>
            </div>

            <!-- スマホ用メニューボタン (md未満で表示) -->
            <button
              class="md:hidden p-2 text-gray-600 hover:bg-gray-100 rounded-full"
              @click="isMenuOpen = true"
            >
              <Menu class="w-6 h-6" />
            </button>
          </div>
          <!-- スマホでもモードが一目で分かるように、ヘッダー直下に切替を常時表示 -->
          <div
            v-if="!isSharedMode"
            class="md:hidden flex border-t border-gray-100 text-sm font-bold"
          >
            <button
              @click="setMode('plan')"
              :class="`flex-1 flex items-center justify-center gap-1 py-1.5 transition-colors ${!isBattleMode ? 'text-indigo-600 bg-indigo-50' : 'text-gray-400'}`"
            >
              <NotebookPen class="w-4 h-4" />計画モード
            </button>
            <button
              @click="switchToBattle"
              :class="`flex-1 flex items-center justify-center gap-1 py-1.5 transition-colors ${isBattleMode ? 'text-white bg-rose-600' : 'text-gray-400'}`"
            >
              <Swords class="w-4 h-4" />決戦モード
            </button>
          </div>
          <div
            v-if="isBattleMode && viewMode === 'grid'"
            class="bg-rose-50 text-rose-700 text-xs font-bold px-4 py-1 text-center border-t border-rose-100"
          >
            公演をタップして結果を記録
            <span class="hidden sm:inline"
              >／点線の枠は「取れなかった公演」の代わりの候補</span
            >
            <div class="font-normal text-rose-600/90">
              計画が決まっているなら
              <button
                @click="viewMode = 'list'"
                class="font-bold underline underline-offset-2 hover:text-rose-800"
              >
                リスト表示</button
              >がおすすめ
            </div>
          </div>
        </header>

        <!-- イベントごとのお知らせ（Events シートの notice） -->
        <div
          v-if="showNotice"
          class="flex-none bg-amber-50 border-b border-amber-200 text-amber-900 text-xs sm:text-sm px-4 py-2 flex items-start gap-2 z-30"
        >
          <Megaphone class="w-4 h-4 flex-none mt-0.5 text-amber-600" />
          <p class="flex-1 whitespace-pre-line">{{ eventData.notice }}</p>
          <button
            @click="closeNotice"
            class="flex-none p-0.5 rounded hover:bg-amber-100 text-amber-700"
            title="閉じる"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- スマホ用メニューモーダル -->
        <transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="opacity-0"
          enter-to-class="opacity-100"
          leave-active-class="transition duration-150 ease-in"
          leave-from-class="opacity-100"
          leave-to-class="opacity-0"
        >
          <div
            v-if="isMenuOpen"
            class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm md:hidden"
            @click="isMenuOpen = false"
          >
            <div
              class="absolute right-0 top-0 bottom-0 w-72 bg-white shadow-2xl p-4 overflow-y-auto"
              @click.stop
            >
              <div class="flex justify-between items-center mb-6">
                <h2 class="text-lg font-bold text-gray-800">Menu</h2>
                <a
                  href="https://note.com/asami_konno/n/naa04f372012a"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ml-auto text-gray-400 hover:text-indigo-600 transition-colors"
                  title="ヘルプページを開く"
                >
                  <HelpCircle class="w-7 h-7" />
                </a>
                <button
                  @click="isMenuOpen = false"
                  class="p-2 text-gray-500 hover:bg-gray-100 rounded-full"
                >
                  <X class="w-6 h-6" />
                </button>
              </div>

              <div class="space-y-6">
                <!-- 共有モード時のインポートボタン（スマホ用） -->
                <div v-if="isSharedMode">
                  <div class="flex flex-col gap-2">
                    <button
                      @click="withCloseMenu(importSharedSchedule)"
                      class="w-full bg-indigo-600 text-white px-4 py-3 rounded-xl font-bold hover:bg-indigo-700 flex items-center justify-center gap-2 shadow-md transition-all"
                    >
                      <Import class="w-5 h-5" />
                      自分の予定として保存
                    </button>
                    <button
                      @click="withCloseMenu(exitSharedMode)"
                      class="w-full bg-white text-gray-700 border border-gray-300 px-4 py-3 rounded-xl font-bold hover:bg-gray-50 flex items-center justify-center gap-2 transition-all"
                    >
                      <LogOut class="w-5 h-5" />
                      通常モードに戻る
                    </button>
                  </div>
                  <p class="text-xs text-gray-500 mt-2 text-center">
                    現在は共有モード（閲覧専用）です
                  </p>
                </div>

                <!-- セクション: 表示切り替え -->
                <div>
                  <h3
                    class="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2"
                  >
                    表示モード
                  </h3>
                  <div class="flex bg-gray-100 rounded-lg p-1">
                    <button
                      @click="withCloseMenu(() => (viewMode = 'grid'))"
                      class="flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-bold transition-all"
                      :class="
                        viewMode === 'grid'
                          ? 'bg-white shadow-sm text-indigo-600'
                          : 'text-gray-500'
                      "
                    >
                      <Grid class="w-4 h-4" />
                      タイムテーブル
                    </button>
                    <button
                      @click="withCloseMenu(() => (viewMode = 'list'))"
                      class="flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-bold transition-all"
                      :class="
                        viewMode === 'list'
                          ? 'bg-white shadow-sm text-indigo-600'
                          : 'text-gray-500'
                      "
                    >
                      <List class="w-4 h-4" />
                      リスト
                    </button>
                  </div>
                </div>

                <!-- セクション: フィルター・表示設定 -->
                <div v-if="viewMode === 'grid'">
                  <h3
                    class="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2"
                  >
                    フィルター・表示
                  </h3>
                  <div class="flex flex-col gap-2">
                    <button
                      @click="
                        withCloseMenu(
                          () => (showOnlyFavorites = !showOnlyFavorites),
                        )
                      "
                      :class="`w-full flex items-center justify-between px-4 py-3 rounded-xl font-bold transition-all ${showOnlyFavorites ? 'bg-pink-500 text-white shadow-md' : 'bg-gray-100 text-gray-700'}`"
                    >
                      <span class="flex items-center gap-2">
                        <Heart
                          :class="`w-5 h-5 ${showOnlyFavorites ? 'fill-current' : ''}`"
                        />
                        My予定のみ表示
                      </span>
                      <div
                        class="w-10 h-6 bg-black/10 rounded-full relative transition-colors"
                      >
                        <div
                          class="absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform"
                          :class="showOnlyFavorites ? 'translate-x-4' : ''"
                        ></div>
                      </div>
                    </button>

                    <button
                      @click="
                        withCloseMenu(() => (isNarrowMode = !isNarrowMode))
                      "
                      :class="`w-full flex items-center justify-between px-4 py-3 rounded-xl font-bold transition-all ${isNarrowMode ? 'bg-indigo-500 text-white shadow-md' : 'bg-gray-100 text-gray-700'}`"
                    >
                      <span class="flex items-center gap-2">
                        <Minimize class="w-5 h-5" />
                        スリム幅で表示
                      </span>
                      <div
                        class="w-10 h-6 bg-black/10 rounded-full relative transition-colors"
                      >
                        <div
                          class="absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform"
                          :class="isNarrowMode ? 'translate-x-4' : ''"
                        ></div>
                      </div>
                    </button>
                  </div>
                </div>

                <!-- セクション: シェア（共有するのは計画なので、決戦モード中は隠す） -->
                <div v-if="!isSharedMode && !isBattleMode">
                  <h3
                    class="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2"
                  >
                    シェア・共有
                  </h3>
                  <div class="grid grid-cols-2 gap-3">
                    <button
                      @click="withCloseMenu(handleCopyLink)"
                      class="flex flex-col items-center justify-center gap-2 p-3 bg-gray-50 border border-gray-200 rounded-xl hover:bg-gray-100 transition-colors"
                    >
                      <div
                        class="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-sm text-gray-600"
                      >
                        <Check v-if="copied" class="w-5 h-5 text-green-500" />
                        <LinkIcon v-else class="w-5 h-5" />
                      </div>
                      <span class="text-xs font-bold text-gray-600"
                        >リンクコピー</span
                      >
                    </button>
                    <button
                      @click="withCloseMenu(handleTwitterShare)"
                      class="flex flex-col items-center justify-center gap-2 p-3 bg-gray-50 border border-gray-200 rounded-xl hover:bg-gray-100 transition-colors"
                    >
                      <div
                        class="w-10 h-10 bg-black text-white rounded-full flex items-center justify-center shadow-sm"
                      >
                        <Twitter class="w-5 h-5" />
                      </div>
                      <span class="text-xs font-bold text-gray-600"
                        >Xでポスト</span
                      >
                    </button>
                  </div>
                </div>

                <!-- セクション: その他 -->
                <div class="pt-4 border-t border-gray-100">
                  <a
                    href="#/"
                    class="flex items-center gap-3 p-3 text-gray-600 hover:bg-gray-50 rounded-lg transition-colors font-medium"
                  >
                    <Home class="w-5 h-5" />
                    イベント一覧に戻る
                  </a>
                </div>
              </div>
            </div>
          </div>
        </transition>

        <!-- 決戦モード：グリッドでタップした公演の結果入力シート -->
        <transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="opacity-0"
          enter-to-class="opacity-100"
          leave-active-class="transition duration-150 ease-in"
          leave-from-class="opacity-100"
          leave-to-class="opacity-0"
        >
          <div
            v-if="isBattleMode && battleSheetEvent"
            class="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center"
            @click="battleSheetEventId = null"
          >
            <div
              class="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto bg-gray-50 rounded-t-2xl sm:rounded-2xl shadow-2xl p-3"
              @click.stop
            >
              <div class="flex justify-end">
                <button
                  @click="battleSheetEventId = null"
                  class="p-1.5 text-gray-500 hover:bg-gray-200 rounded-full"
                >
                  <X class="w-5 h-5" />
                </button>
              </div>
              <BattleEventCard
                :event="battleSheetEvent"
                :stage-name="getStageName(battleSheetEvent.stageId)"
                :status="statusOf(battleSheetEvent.id)"
                :in-plan="favorites.includes(battleSheetEvent.id)"
                :secured-conflicts="securedConflictsOf(battleSheetEvent)"
                :alternatives="
                  statusOf(battleSheetEvent.id) === 'failed'
                    ? alternativesFor(battleSheetEvent)
                    : null
                "
                @set-status="(s) => setStatus(battleSheetEvent.id, s)"
                @secure="secureAlternative"
              />
            </div>
          </div>
        </transition>

        <!-- Content Area -->
        <div
          v-if="viewMode === 'list'"
          class="flex-1 overflow-y-auto bg-gray-50 p-4"
        >
          <!-- 決戦モードのリスト -->
          <div v-if="isBattleMode" class="max-w-2xl mx-auto">
            <h2
              class="text-xl font-bold flex items-center gap-2 text-gray-800 mb-4"
            >
              <Swords class="w-6 h-6 text-rose-600" />決戦モード
            </h2>
            <BattleSummary
              :summary="battleSummary"
              :can-undo="!!planBackup"
              @apply="applyToPlan"
              @undo="undoApplyToPlan"
              @reset="confirmResetBattle"
            />
            <div
              v-if="battleEvents.length === 0"
              class="text-center py-20 bg-white rounded-2xl shadow-sm border border-gray-100"
            >
              <p class="text-gray-500 font-medium mb-4">
                計画が登録されていません
              </p>
              <button
                @click="setMode('plan')"
                class="text-indigo-600 font-bold hover:underline"
              >
                計画モードで予定を組む
              </button>
            </div>
            <div v-else class="space-y-4">
              <template v-for="event in battleEvents" :key="event.id">
              <BattleEventCard
                :event="event"
                :stage-name="getStageName(event.stageId)"
                :status="statusOf(event.id)"
                :in-plan="favorites.includes(event.id)"
                :secured-conflicts="securedConflictsOf(event)"
                :alternatives="
                  statusOf(event.id) === 'failed'
                    ? alternativesFor(event)
                    : null
                "
                @set-status="(s) => setStatus(event.id, s)"
                @secure="secureAlternative"
              />
              <div
                v-if="moveWarningAfter.get(event.id)"
                class="flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-100 border border-amber-300 rounded-lg px-3 py-2"
              >
                <Footprints class="w-4 h-4 flex-none" />
                {{ moveWarningText(moveWarningAfter.get(event.id)) }}
              </div>
              </template>
            </div>
          </div>

          <div v-else class="max-w-2xl mx-auto">
            <div class="flex justify-between items-end mb-6">
              <h2
                class="text-xl font-bold flex items-center gap-2 text-gray-800 mb-0"
              >
                <Heart class="w-6 h-6 fill-pink-500 text-pink-500" />My
                タイムテーブル
              </h2>

              <!-- 合計参加費の表示 -->
              <div
                v-if="totalFee > 0"
                class="text-right bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm"
              >
                <span class="text-xs text-gray-500 font-medium"
                  >合計参加費</span
                >
                <span class="ml-2 text-lg font-extrabold text-gray-800"
                  >¥{{ totalFee.toLocaleString() }}</span
                >
              </div>
            </div>

            <div
              v-if="sortedFavorites.length === 0"
              class="text-center py-20 bg-white rounded-2xl shadow-sm border border-gray-100"
            >
              <p class="text-gray-500 font-medium mb-4">
                スケジュールが登録されていません
              </p>
              <button
                @click="viewMode = 'grid'"
                class="text-indigo-600 font-bold hover:underline"
              >
                タイムテーブルから探す
              </button>
            </div>

            <div v-else class="space-y-4">
              <template v-for="event in sortedFavorites" :key="event.id">
              <div
                class="bg-white rounded-xl p-4 shadow-sm border-l-4 relative"
                :class="event.color.replace('bg-', 'border-').split(' ')[0]"
              >
                <div class="flex justify-between items-start mb-2">
                  <span
                    class="text-indigo-600 font-bold font-mono bg-indigo-50 px-2 py-1 rounded text-sm"
                    >{{ event.startTime }} - {{ event.endTime }}</span
                  >
                  <div class="flex items-center gap-1.5">
                    <span
                      v-if="isSecured(event.id)"
                      class="inline-flex items-center gap-0.5 text-[10px] font-bold text-white bg-emerald-600 px-1.5 py-0.5 rounded-full"
                      ><CircleCheck class="w-3 h-3" />確保済</span
                    >
                    <span
                      v-else-if="!isSharedMode"
                      class="text-[10px] font-bold text-pink-600 bg-pink-50 px-1.5 py-0.5 rounded-full"
                      >計画</span
                    >
                    <span
                      class="text-gray-500 text-xs font-bold bg-gray-100 px-2 py-1 rounded-full"
                      >{{ getStageName(event.stageId) }}</span
                    >
                  </div>
                </div>
                <h3 class="text-lg font-bold text-gray-800 mb-1">
                  {{ event.title }}
                </h3>

                <div class="flex flex-col gap-1.5">
                  <p class="text-gray-600 text-sm">{{ event.artist }}</p>
                  <p
                    v-if="event.note"
                    class="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded px-2 py-1 w-max max-w-full"
                  >
                    ※{{ event.note }}
                  </p>
                  <span
                    v-if="isSoldOut(event)"
                    class="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-gray-600 text-white w-max"
                    >売切</span
                  >
                  <!-- 参加費が設定されている場合のみ表示 -->
                  <span
                    v-if="
                      event.fee !== null &&
                      event.fee !== undefined &&
                      event.fee !== ''
                    "
                    class="inline-flex items-center px-2 py-1 rounded text-xs font-bold bg-emerald-50 text-emerald-700 w-max mb-1"
                  >
                    ¥{{ Number(event.fee).toLocaleString() }}
                  </span>
                </div>

                <button
                  v-if="!isSharedMode"
                  @click="toggleFavorite(event.id)"
                  class="absolute bottom-4 right-4 text-xs font-bold text-gray-400 hover:text-red-500 flex items-center gap-1"
                >
                  <Heart class="w-3.5 h-3.5 fill-current" />削除
                </button>
              </div>
              <div
                v-if="moveWarningAfter.get(event.id)"
                class="flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-100 border border-amber-300 rounded-lg px-3 py-2"
              >
                <Footprints class="w-4 h-4 flex-none" />
                {{ moveWarningText(moveWarningAfter.get(event.id)) }}
              </div>
              </template>
            </div>
          </div>
        </div>

        <div v-else class="flex-1 overflow-hidden relative flex flex-row">
          <!-- Main Timeline (Scrollable) -->
          <div
            class="flex-1 overflow-auto relative bg-white touch-pan-x touch-pan-y"
          >
            <div class="flex min-w-[800px] md:min-w-full relative">
              <!-- Left Axis -->
              <div
                class="sticky left-0 z-20 w-14 bg-gray-50 border-r border-gray-200 flex-none shadow-[2px_0_5px_rgba(0,0,0,0.05)]"
              >
                <div
                  class="h-10 border-b border-gray-200 bg-gray-100 sticky top-0 z-30"
                ></div>
                <!-- グループヘッダー分の高さ調整 -->
                <div
                  v-if="groupedVisibleStages.some((g) => g.name)"
                  class="h-6 bg-gray-50 border-b border-gray-200 sticky top-10 z-30"
                ></div>

                <div
                  class="relative"
                  :style="{
                    height: `${(endHour - startHour) * 60 * PIXELS_PER_MINUTE}px`,
                  }"
                >
                  <div
                    v-for="time in timeSlots"
                    :key="time"
                    class="absolute w-full text-center text-[10px] text-gray-400 font-semibold border-t border-gray-200"
                    :style="{
                      top: `${(timeToMinutes(time) - startMinutes) * PIXELS_PER_MINUTE}px`,
                    }"
                  >
                    <span class="-top-2.5 relative bg-gray-50 px-1">{{
                      time
                    }}</span>
                  </div>
                </div>
              </div>

              <!-- Stage & Events Area -->
              <div class="flex-1 relative">
                <!-- Sticky Header (2段構成) -->
                <div
                  class="sticky top-0 z-20 bg-gray-50/95 backdrop-blur shadow-sm border-b border-gray-200 flex"
                >
                  <!-- グループごとのブロック -->
                  <div
                    v-for="group in groupedVisibleStages"
                    :key="group.name + group.stages[0]?.id"
                    class="flex flex-col border-r border-gray-200 last:border-r-0"
                    :class="group.name ? 'border-r' : ''"
                  >
                    <!-- グループ名 (1段目) -->
                    <div
                      v-if="group.name"
                      class="h-6 text-center text-xs font-bold text-gray-700 bg-gray-100/80 border-b border-gray-200 flex items-center justify-center w-full truncate px-1"
                    >
                      {{ group.name }}
                    </div>
                    <div
                      v-else
                      class="h-6 bg-gray-50/0 border-b border-gray-200"
                    ></div>

                    <!-- ステージ名 (2段目) -->
                    <div class="flex h-10">
                      <div
                        v-for="stage in group.stages"
                        :key="stage.id"
                        @click="toggleStageVisibility(stage.id)"
                        :class="[
                          'flex-1 flex items-center justify-center font-bold text-xs border-r border-gray-200 last:border-r-0 cursor-pointer group relative transition-colors select-none',
                          isNarrowMode ? 'min-w-[100px]' : 'min-w-[180px]',
                          isStageBlocked(stage.id) && !showOnlyFavorites
                            ? 'bg-gray-200 text-gray-500 hover:bg-gray-300'
                            : 'text-gray-600 hover:bg-gray-100',
                        ]"
                        title="クリックして非表示"
                      >
                        <span class="truncate px-2">{{ stage.name }}</span>
                        <EyeOff
                          class="w-3.5 h-3.5 absolute right-2 text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 bg-gray-100"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Grid -->
                <div
                  class="relative flex"
                  :style="{
                    height: `${(endHour - startHour) * 60 * PIXELS_PER_MINUTE}px`,
                  }"
                >
                  <!-- Grid Lines -->
                  <div class="absolute inset-0 z-0 pointer-events-none">
                    <div
                      v-for="time in timeSlots"
                      :key="`grid-${time}`"
                      class="absolute w-full border-t border-gray-100 border-dashed"
                      :style="{
                        top: `${(timeToMinutes(time) - startMinutes) * PIXELS_PER_MINUTE}px`,
                      }"
                    ></div>
                  </div>

                  <!-- Blocked Bands -->
                  <template v-if="!showOnlyFavorites">
                    <div
                      v-for="fav in blockedBandsEvents"
                      :key="`band-${fav.id}`"
                      class="absolute w-full bg-gray-600/10 pointer-events-none z-0 border-y border-gray-600/20 mix-blend-multiply"
                      :style="{
                        top: `${Math.max(timeToMinutes(fav.startTime) - blockMargin - startMinutes, 0) * PIXELS_PER_MINUTE}px`,
                        height: `${(timeToMinutes(fav.endTime) - timeToMinutes(fav.startTime) + blockMargin * 2) * PIXELS_PER_MINUTE}px`,
                      }"
                    ></div>
                  </template>

                  <!-- Event Columns: Group Loop -> Stage Loop -->
                  <div
                    v-for="group in groupedVisibleStages"
                    :key="group.name + group.stages[0]?.id"
                    class="flex border-r border-gray-200 last:border-r-0"
                  >
                    <div
                      v-for="stage in group.stages"
                      :key="stage.id"
                      :class="[
                        'flex-1 relative border-r border-gray-100 group last:border-r-0 transition-colors',
                        isNarrowMode ? 'min-w-[100px]' : 'min-w-[180px]',
                        isStageBlocked(stage.id) && !showOnlyFavorites
                          ? 'bg-gray-500/10'
                          : '',
                      ]"
                    >
                      <div
                        v-for="event in displayedEvents.filter(
                          (e) => e.stageId === stage.id,
                        )"
                        :key="event.id"
                        @click="handleEventClick(event)"
                        :class="[
                          'absolute inset-x-1 rounded-md flex flex-col justify-start transition-all overflow-hidden',
                          isNarrowMode ? 'p-1 text-[10px]' : 'p-2 text-xs',
                          event.color,
                          isBattleMode
                            ? battleCellClass(event)
                            : favorites.includes(event.id)
                            ? isSecured(event.id)
                              ? 'z-10 ring-2 ring-emerald-500 shadow-md bg-emerald-50 border-emerald-500'
                              : 'z-10 ring-2 ring-pink-500 shadow-md bg-pink-100 border-pink-500'
                            : isBlocked(event)
                              ? 'z-0 opacity-40 grayscale pointer-events-none bg-gray-200 border-gray-300'
                              : isSoldOut(event)
                                ? SOLD_OUT_CELL_CLASS
                              : isSharedMode // 共有モード時はカーソルを変更
                                ? 'shadow-sm border-l-4 opacity-90 cursor-default'
                                : 'shadow-sm border-l-4 opacity-90 hover:opacity-100 hover:z-20 cursor-pointer',
                        ]"
                        :style="{
                          top: `${(timeToMinutes(event.startTime) - startMinutes) * PIXELS_PER_MINUTE}px`,
                          height: `${(timeToMinutes(event.endTime) - timeToMinutes(event.startTime)) * PIXELS_PER_MINUTE - 2}px`,
                        }"
                      >
                        <div
                          class="flex justify-between items-start pointer-events-none font-bold leading-tight"
                          :class="isNarrowMode ? 'mb-0' : 'mb-0.5'"
                        >
                          <span class="line-clamp-2">{{ event.title }}</span>
                          <template v-if="isBattleMode">
                            <CircleCheck
                              v-if="statusOf(event.id) === 'secured'"
                              class="w-3.5 h-3.5 text-emerald-600 flex-shrink-0 ml-0.5"
                            />
                            <CircleX
                              v-else-if="statusOf(event.id) === 'failed'"
                              class="w-3.5 h-3.5 text-rose-500 flex-shrink-0 ml-0.5"
                            />
                            <Hourglass
                              v-else-if="statusOf(event.id) === 'pending'"
                              class="w-3.5 h-3.5 text-amber-600 flex-shrink-0 ml-0.5"
                            />
                          </template>
                          <template v-else-if="favorites.includes(event.id)">
                            <CircleCheck
                              v-if="isSecured(event.id)"
                              class="w-3.5 h-3.5 text-white bg-emerald-600 rounded-full flex-shrink-0 ml-0.5"
                            />
                            <Heart
                              v-else
                              class="w-3.5 h-3.5 fill-pink-500 text-pink-500 flex-shrink-0 ml-0.5"
                            />
                          </template>
                        </div>
                        <div
                          class="truncate pointer-events-none"
                          :class="isNarrowMode ? 'mb-0' : 'mb-0.5'"
                        >
                          {{ event.artist }}
                        </div>
                        <div
                          v-if="isSoldOut(event) || moveWarningBefore.get(event.id)"
                          class="pointer-events-none flex flex-wrap gap-0.5"
                        >
                          <span
                            v-if="isSoldOut(event)"
                            class="inline-block px-1 rounded bg-gray-600 text-white text-[9px] font-bold leading-4"
                            >売切</span
                          >
                          <!-- 前の公演から違うエリアへの移動が間に合わないかも -->
                          <span
                            v-if="moveWarningBefore.get(event.id)"
                            class="inline-flex items-center gap-0.5 px-1 rounded bg-amber-500 text-white text-[9px] font-bold leading-4"
                            ><Footprints class="w-2.5 h-2.5" />移動{{
                              moveWarningBefore.get(event.id).gap
                            }}分</span
                          >
                        </div>
                        <!-- 注記は計画モードのみ表示 -->
                        <div
                          v-if="!isBattleMode && event.note"
                          class="pointer-events-none text-[9px] leading-tight text-gray-600 line-clamp-2"
                        >
                          ※{{ event.note }}
                        </div>
                        <div
                          v-if="!isNarrowMode"
                          class="mt-auto text-[10px] flex items-center gap-1 pointer-events-none text-gray-500"
                        >
                          <Clock class="w-3 h-3" />{{ event.startTime }} -
                          {{ event.endTime }}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Hidden Stages Sidebar (Right) -->
          <div
            v-if="hiddenStages.length > 0"
            class="flex-none w-10 border-l border-gray-200 bg-gray-100 flex flex-col items-center py-4 gap-3 z-30 shadow-inner overflow-y-auto"
          >
            <div
              v-for="stage in hiddenStages"
              :key="stage.id"
              @click="toggleStageVisibility(stage.id)"
              class="group cursor-pointer p-2 bg-white rounded-md shadow-sm border border-gray-200 hover:border-indigo-300 hover:text-indigo-600 transition-all flex flex-col items-center gap-2"
              title="クリックして復帰"
            >
              <!-- 縦書き風の表示 (CSS writing-mode) -->
              <span
                class="text-xs font-bold text-gray-500 group-hover:text-indigo-600 [writing-mode:vertical-rl] tracking-widest"
                >{{ stage.name }}</span
              >
              <LogIn
                class="w-4 h-4 text-gray-300 group-hover:text-indigo-500"
              />
            </div>
          </div>
        </div>

        <!-- 決戦モード（カレンダー表示）のフッター：進捗と「結果を計画に反映」 -->
        <footer
          v-if="isBattleMode && viewMode === 'grid'"
          class="flex-none bg-white border-t border-gray-200 shadow-[0_-2px_6px_rgba(0,0,0,0.04)] px-3 py-2 flex items-center gap-2 z-40"
        >
          <div class="flex items-center gap-1.5 text-xs font-bold min-w-0">
            <span class="text-gray-500 hidden sm:inline">計画の確保</span>
            <span class="text-gray-800 text-sm"
              >{{ battleSummary.securedInPlan
              }}<span class="text-gray-400">/{{ battleSummary.planCount }}</span></span
            >
            <span
              class="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700"
              >確保 {{ battleSummary.securedTotal }}</span
            >
            <span class="px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-600"
              >落選 {{ battleSummary.failed }}</span
            >
            <span
              class="hidden sm:inline px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700"
              >未確定 {{ battleSummary.pending }}</span
            >
          </div>
          <div class="ml-auto flex items-center gap-1.5 flex-none">
            <button
              v-if="planBackup"
              @click="undoApplyToPlan"
              class="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold bg-white text-gray-600 border border-gray-200 hover:bg-gray-50"
              title="反映前の計画に戻す"
            >
              <Undo2 class="w-4 h-4" /><span class="hidden sm:inline"
                >反映前に戻す</span
              >
            </button>
            <button
              @click="applyToPlan"
              class="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm"
              title="確保した公演＋まだ結果のない計画（確保と被らないもの）で計画を上書きします"
            >
              <ClipboardCheck class="w-4 h-4" />結果を計画に反映
            </button>
          </div>
        </footer>
      </template>
    </template>
  </div>
</template>
