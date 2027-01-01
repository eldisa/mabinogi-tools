<script setup lang="ts">
import { ref } from "vue";
import { isLegacyTimestamp, type CalculatorPresets } from "../composables/useNamedPresets";

const props = defineProps<{ store: CalculatorPresets }>();
const { presets, newName, loadedTimestamp, loadedPreset, save, load, remove, rename } = props.store;

const open = ref(false);
/** 舊的人偶存檔沒有記錄時間 */
const fmtDate = (ts: number) => isLegacyTimestamp(ts) ? "" : new Date(ts).toLocaleString("zh-TW", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
</script>

<template>
    <el-card class="preset-card">
        <div
            class="preset-head"
            :class="{ open: open }"
            role="button"
            tabindex="0"
            :aria-expanded="open"
            @click="open = !open"
            @keyup.enter="open = !open"
        >
            <span class="preset-head-title">💾 儲存 / 讀取</span>
            <span class="preset-head-count">{{ presets.length }} 套</span>
            <span v-if="loadedPreset" class="preset-loaded">目前讀取：{{ loadedPreset.name }}</span>
            <span class="preset-head-chevron" :style="{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }">▼</span>
        </div>
        <template v-if="open">
            <div class="preset-save-row">
                <el-input v-model="newName" placeholder="配置名稱（留空自動命名）" size="small" clearable maxlength="40" @keyup.enter="save" />
                <el-button type="primary" size="small" @click="save">儲存目前設定</el-button>
            </div>
            <div v-if="presets.length === 0" class="preset-empty">尚無儲存配置</div>
            <div v-else class="preset-list">
                <div v-for="(preset, idx) in presets" :key="preset.timestamp" class="preset-item" :class="{ 'preset-item-loaded': preset.timestamp === loadedTimestamp }">
                    <el-input :model-value="preset.name" size="small" maxlength="40" class="preset-name-input" @change="(v: string) => rename(idx, v)" />
                    <span class="preset-date">{{ fmtDate(preset.timestamp) }}</span>
                    <el-button size="small" plain @click="load(idx)">讀取</el-button>
                    <el-button size="small" type="danger" plain aria-label="刪除" @click="remove(idx)">✕</el-button>
                </div>
            </div>
        </template>
    </el-card>
</template>

<style scoped>
.preset-card {
    background: var(--color-bg-secondary, #1f2937);
    border: 1px solid var(--color-border-primary, #374151);
    border-radius: 12px;
}
.preset-card :deep(.el-card__body) {
    padding: 0.85rem 1rem;
}
.preset-head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
    user-select: none;
}
.preset-head.open {
    margin-bottom: 0.75rem;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid var(--color-border-primary, #374151);
}
.preset-head-title {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--color-text-secondary, #d1d5db);
}
.preset-head-count {
    font-size: 0.72rem;
    color: var(--color-text-disabled, #6b7280);
}
.preset-loaded {
    font-size: 0.72rem;
    color: var(--color-accent-hover, #fcd34d);
}
.preset-item-loaded {
    outline: 1px solid var(--color-accent-hover, #fcd34d);
}
.preset-head-chevron {
    margin-left: auto;
    font-size: 0.8rem;
    color: var(--color-text-muted, #9ca3af);
    transition: transform 0.2s ease;
}
.preset-save-row {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
}
.preset-empty {
    font-size: 0.78rem;
    color: var(--color-text-disabled, #6b7280);
    padding: 0.4rem 0;
}
.preset-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}
.preset-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    background: rgba(0, 0, 0, 0.25);
    border-radius: 8px;
    padding: 0.35rem 0.6rem;
}
.preset-name-input {
    flex: 1;
    min-width: 80px;
}
.preset-date {
    font-size: 0.7rem;
    color: var(--color-text-disabled, #6b7280);
    white-space: nowrap;
    flex-shrink: 0;
}
</style>
