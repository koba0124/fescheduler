<script setup lang="ts">
// 落選した公演に対する「代わりに行ける回」の一覧
import { computed, ref } from "vue";
import {
  ChevronRight,
  CircleCheck,
  Repeat,
  TriangleAlert,
} from "lucide-vue-next";
import { saveMode } from "../lib/schedule";
import type { Alternative, AlternativeResult } from "../lib/useBattle";

const props = defineProps<{ result: AlternativeResult }>();
const emit = defineEmits<{ secure: [alt: Alternative] }>();

// 別の日は決戦モードで開く（そのまま【結果を計画に反映】できるように）
const openOtherDay = (eventId: string) => saveMode(eventId, "battle");

// 候補は日ごとにまとめ、多い場合は最初の数件だけ出す
const COLLAPSED_COUNT = 4;
const expanded = ref<Record<string, boolean>>({});

const groups = computed(() => {
  const map = new Map<string, Alternative[]>();
  props.result.candidates.forEach((alt) => {
    const key = alt.isOtherDay ? alt.dayLabel : "";
    map.set(key, [...(map.get(key) ?? []), alt]);
  });
  return [...map.entries()].map(([label, items]) => ({
    label,
    items,
    visible: expanded.value[label] ? items : items.slice(0, COLLAPSED_COUNT),
    hiddenCount: expanded.value[label]
      ? 0
      : Math.max(items.length - COLLAPSED_COUNT, 0),
  }));
});
</script>

<template>
  <div class="mt-3 rounded-lg bg-amber-50/70 border border-amber-200 p-3">
    <div v-if="result.resolvedBy">
      <div class="flex items-center gap-1.5 text-sm font-bold text-emerald-700">
        <CircleCheck class="w-4 h-4 flex-shrink-0" />
        <span>
          {{ result.resolvedBy.isOtherDay ? result.resolvedBy.dayLabel + "の" : "" }}
          {{ result.resolvedBy.schedule.startTime }}〜の回を確保済み
        </span>
      </div>
      <!-- 別の日の回は、その日の「決戦の記録」にだけ入る。計画にはその日で反映してもらう -->
      <div
        v-if="result.resolvedBy.isOtherDay"
        class="mt-2 flex flex-wrap items-center justify-between gap-2"
      >
        <p class="text-[11px] text-gray-600">
          {{ result.resolvedBy.dayLabel }}の計画には、{{ result.resolvedBy.dayLabel }}で【結果を計画に反映】すると入ります
        </p>
        <a
          :href="`#/${result.resolvedBy.eventId}`"
          @click="openOtherDay(result.resolvedBy.eventId)"
          class="flex-shrink-0 inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-full bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm"
        >
          {{ result.resolvedBy.dayLabel }}を開く<ChevronRight class="w-3.5 h-3.5" />
        </a>
      </div>
    </div>

    <template v-else>
      <div
        class="flex items-center gap-1.5 text-xs font-bold text-amber-800 mb-2"
      >
        <Repeat class="w-3.5 h-3.5" />代わりの候補
      </div>
      <p v-if="result.candidates.length === 0" class="text-xs text-gray-500">
        確保済みの予定と被らない回はありません
      </p>
      <div v-else class="space-y-3">
        <div v-for="group in groups" :key="group.label">
          <div
            v-if="group.label"
            class="mb-1 text-[11px] font-bold text-indigo-700"
          >
            <span class="px-1.5 py-0.5 rounded bg-indigo-100">{{
              group.label
            }}</span>
            にもあります
          </div>
          <ul class="space-y-1.5">
            <li
              v-for="alt in group.visible"
              :key="alt.eventId + '-' + alt.schedule.id"
              class="flex items-center justify-between gap-2 bg-white rounded-md px-2.5 py-1.5 border border-amber-100"
            >
              <div class="min-w-0">
                <div class="text-sm font-bold text-gray-800 font-mono">
                  {{ alt.schedule.startTime }}-{{ alt.schedule.endTime }}
                  <span class="ml-1 text-[11px] text-gray-500 font-sans">{{
                    alt.stageName
                  }}</span>
                </div>
                <div
                  v-if="alt.warnings.length > 0"
                  class="flex items-start gap-1 text-[11px] text-amber-700 mt-0.5"
                >
                  <TriangleAlert class="w-3 h-3 mt-0.5 flex-shrink-0" />
                  <span>計画中の {{ alt.warnings.join("、") }} と被る</span>
                </div>
                <div v-else class="text-[11px] text-emerald-700 mt-0.5">
                  予定と被らない
                </div>
              </div>
              <button
                @click="emit('secure', alt)"
                class="flex-shrink-0 text-xs font-bold px-2.5 py-1.5 rounded-full bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm"
              >
                これを取った
              </button>
            </li>
          </ul>
          <button
            v-if="group.hiddenCount > 0"
            @click="expanded = { ...expanded, [group.label]: true }"
            class="mt-1 text-xs font-bold text-amber-700 hover:underline"
          >
            他 {{ group.hiddenCount }} 件を表示
          </button>
        </div>
      </div>
    </template>
  </div>
</template>
