<script setup lang="ts">
// 決戦モードの公演1件分のカード（結果の記録ボタン・被りの警告・代わりの候補）
import {
  CircleCheck,
  CircleX,
  Heart,
  Hourglass,
  TriangleAlert,
} from "lucide-vue-next";
import AlternativeList from "./AlternativeList.vue";
import { computed } from "vue";
import { isSoldOut, type Schedule } from "../lib/schedule";
import type {
  Alternative,
  AlternativeResult,
  BattleStatus,
} from "../lib/useBattle";

const props = defineProps<{
  event: Schedule;
  stageName: string;
  status: BattleStatus | null;
  inPlan: boolean;
  securedConflicts: Schedule[];
  alternatives: AlternativeResult | null;
}>();

const emit = defineEmits<{
  "set-status": [status: "secured" | "failed" | "none"];
  secure: [alt: Alternative];
}>();

const soldOut = computed(() => isSoldOut(props.event));

const borderClass: Record<string, string> = {
  secured: "border-emerald-500",
  failed: "border-rose-400",
  pending: "border-amber-400",
};
</script>

<template>
  <div
    class="bg-white rounded-xl p-4 shadow-sm border-l-4"
    :class="[
      status ? borderClass[status] : 'border-gray-300',
      status === 'failed' ? 'bg-rose-50/40' : '',
    ]"
  >
    <div class="flex justify-between items-start gap-2 mb-1.5">
      <span
        class="text-indigo-600 font-bold font-mono bg-indigo-50 px-2 py-1 rounded text-sm"
        >{{ event.startTime }} - {{ event.endTime }}</span
      >
      <div class="flex items-center gap-1.5 flex-wrap justify-end">
        <span
          v-if="inPlan"
          class="inline-flex items-center gap-0.5 text-[10px] font-bold text-pink-600 bg-pink-50 px-1.5 py-0.5 rounded-full"
          ><Heart class="w-3 h-3 fill-current" />計画</span
        >
        <span
          v-else
          class="text-[10px] font-bold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-full"
          >計画外</span
        >
        <span
          class="text-gray-500 text-xs font-bold bg-gray-100 px-2 py-1 rounded-full"
          >{{ stageName }}</span
        >
      </div>
    </div>

    <h3
      class="text-lg font-bold text-gray-800"
      :class="status === 'failed' ? 'line-through decoration-rose-400/70' : ''"
    >
      {{ event.title }}
    </h3>
    <p v-if="event.artist" class="text-gray-600 text-sm">{{ event.artist }}</p>
    <!-- 注記は決戦モードでは出さない。売り切れだけ示す -->
    <span
      v-if="soldOut"
      class="inline-block mt-1 px-2 py-0.5 rounded text-xs font-bold bg-gray-600 text-white"
      >売切</span
    >

    <div
      v-if="status !== 'secured' && status !== 'failed' && securedConflicts.length > 0"
      class="mt-2 flex items-start gap-1 text-xs font-bold text-amber-700 bg-amber-50 rounded px-2 py-1"
    >
      <TriangleAlert class="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
      <span
        >確保済みの
        {{ securedConflicts.map((s) => `${s.title}（${s.startTime}〜）`).join("、") }}
        と被っています</span
      >
    </div>

    <!-- 結果の記録 -->
    <div class="mt-3 grid grid-cols-3 gap-1.5 text-xs font-bold">
      <button
        @click="emit('set-status', status === 'secured' ? 'none' : 'secured')"
        :class="[
          'flex items-center justify-center gap-1 py-2 rounded-lg border transition-all',
          status === 'secured'
            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
            : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
        ]"
      >
        <CircleCheck class="w-4 h-4" />取れた
      </button>
      <button
        @click="emit('set-status', status === 'failed' ? 'none' : 'failed')"
        :class="[
          'flex items-center justify-center gap-1 py-2 rounded-lg border transition-all',
          status === 'failed'
            ? 'bg-rose-500 text-white border-rose-500 shadow-sm'
            : 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50',
        ]"
      >
        <CircleX class="w-4 h-4" />取れなかった
      </button>
      <button
        @click="emit('set-status', 'none')"
        :disabled="status === 'pending' || status === null"
        :class="[
          'flex items-center justify-center gap-1 py-2 rounded-lg border transition-all',
          status === 'pending' || status === null
            ? 'bg-amber-50 text-amber-700 border-amber-200 cursor-default'
            : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50',
        ]"
      >
        <Hourglass class="w-4 h-4" />{{ inPlan ? "未確定" : "記録なし" }}
      </button>
    </div>

    <AlternativeList
      v-if="status === 'failed' && alternatives"
      :result="alternatives"
      @secure="(alt) => emit('secure', alt)"
    />
  </div>
</template>
