<script setup lang="ts">
// 傷害計算機共用：總輸出增幅的橫向柱狀圖（每條都直接標數值，不需要另外看表）
import { computed } from "vue";
import { fmtGain } from "../utils/calcFormat";

export interface GainBar {
    id: string;
    label: string;
    /** 0.01 = 1% */
    gain: number;
    best?: boolean;
}
const props = defineProps<{ bars: GainBar[] }>();
const max = computed(() => Math.max(...props.bars.map((b) => b.gain), 0) || 1);
</script>

<template>
    <ul class="gb">
        <li v-for="b in bars" :key="b.id" class="gb-row" :class="{ 'gb-row--best': b.best }">
            <span class="gb-label">{{ b.label }}{{ b.best ? "（最高）" : "" }}</span>
            <span class="gb-track" aria-hidden="true"><i class="gb-bar" :style="{ width: `${(Math.max(0, b.gain) / max) * 100}%` }"></i></span>
            <span class="gb-value">{{ fmtGain(b.gain) }}</span>
        </li>
    </ul>
</template>

<style scoped>
.gb {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-width: 560px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.78rem;
    color: var(--color-text-secondary, #d1d5db);
}
.gb-row {
    display: grid;
    grid-template-columns: minmax(7em, 34%) 1fr 5.2em;
    align-items: center;
    gap: 0.5rem;
    padding: 0.15rem 0.25rem;
}
.gb-row:hover {
    background: rgba(14, 165, 233, 0.1);
}
.gb-row--best {
    font-weight: 700;
}
.gb-track {
    border-left: 1px solid var(--color-border-primary, #374151);
}
.gb-bar {
    display: block;
    height: 12px;
    border-radius: 0 4px 4px 0;
    background: #0ea5e9;
}
.gb-value {
    text-align: right;
    font-variant-numeric: tabular-nums;
}
</style>
