<script setup lang="ts">
// 決戦モードの進捗と「結果を計画に反映」などの操作
import { ClipboardCheck, RotateCcw, Undo2 } from "lucide-vue-next";

defineProps<{
  summary: {
    planCount: number;
    securedInPlan: number;
    securedTotal: number;
    failed: number;
    pending: number;
  };
  canUndo: boolean;
}>();

const emit = defineEmits<{ apply: []; undo: []; reset: [] }>();
</script>

<template>
  <div class="bg-white rounded-xl border border-gray-200 shadow-sm p-4 mb-4">
    <div class="flex items-end justify-between gap-2 mb-2">
      <div>
        <div class="text-xs font-bold text-gray-500">計画の確保状況</div>
        <div class="text-2xl font-extrabold text-gray-800">
          {{ summary.securedInPlan }}
          <span class="text-base text-gray-400">/ {{ summary.planCount }}</span>
        </div>
      </div>
      <div class="flex gap-1.5 text-[11px] font-bold">
        <span class="px-2 py-1 rounded-full bg-emerald-50 text-emerald-700"
          >確保 {{ summary.securedTotal }}</span
        >
        <span class="px-2 py-1 rounded-full bg-rose-50 text-rose-600"
          >落選 {{ summary.failed }}</span
        >
        <span class="px-2 py-1 rounded-full bg-amber-50 text-amber-700"
          >未確定 {{ summary.pending }}</span
        >
      </div>
    </div>

    <!-- 進捗バー -->
    <div class="h-2 rounded-full bg-gray-100 overflow-hidden flex mb-3">
      <div
        class="bg-emerald-500"
        :style="{
          width: `${summary.planCount ? (summary.securedInPlan / summary.planCount) * 100 : 0}%`,
        }"
      ></div>
      <div
        class="bg-rose-400"
        :style="{
          width: `${summary.planCount ? (summary.failed / summary.planCount) * 100 : 0}%`,
        }"
      ></div>
    </div>

    <div class="flex flex-wrap gap-2">
      <button
        @click="emit('apply')"
        class="flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm"
        title="確保した公演＋まだ結果のない計画（確保と被らないもの）で計画を上書きします"
      >
        <ClipboardCheck class="w-4 h-4" />結果を計画に反映
      </button>
      <button
        v-if="canUndo"
        @click="emit('undo')"
        class="flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold bg-white text-gray-600 border border-gray-200 hover:bg-gray-50"
      >
        <Undo2 class="w-4 h-4" />反映前の計画に戻す
      </button>
      <button
        @click="emit('reset')"
        class="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold text-gray-400 hover:text-rose-500"
      >
        <RotateCcw class="w-3.5 h-3.5" />結果をリセット
      </button>
    </div>
  </div>
</template>
