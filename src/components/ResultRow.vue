<script setup lang="ts">
// 傷害計算機共用：最終面板的一列「名稱 ⓘ ……… 數值」。數值放預設 slot；說明用 detail，要排版時改用 #detail
import InfoTip from "./InfoTip.vue";

defineProps<{ label: string; detail?: string; /** 重點數值，字比較大 */ main?: boolean }>();
</script>

<template>
    <div class="result-row">
        <span class="result-label">
            {{ label }}
            <InfoTip v-if="detail || $slots.detail" :label="`${label} 說明`"><slot name="detail">{{ detail }}</slot></InfoTip>
        </span>
        <span v-if="$slots.default" class="result-value" :class="{ main }"><slot /></span>
    </div>
</template>

<style scoped>
.result-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 0.2rem 0;
    gap: 0.5rem;
}
.result-label {
    display: inline-flex;
    align-items: center;
    font-size: 0.85rem;
    color: var(--color-text-muted, #9ca3af);
}
.result-value {
    font-size: 0.95rem;
    font-weight: 600;
    font-family: var(--font-family-mono, monospace);
    color: var(--color-text-secondary, #9ca3af);
    white-space: nowrap;
}
.result-value.main {
    font-size: 1.35rem;
    font-weight: 700;
    color: var(--color-text-primary, #f9fafb);
}
</style>
