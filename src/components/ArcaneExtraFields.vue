<script setup lang="ts">
// 傷害計算機共用：秘法額外傷害的來源欄位
import { InfoFilled } from "@element-plus/icons-vue";
import { ARCANE_EXTRA_LIMITS as MAX, arcaneAwakeningPercent, IMPERFECT_CROWN_PERCENT, type ArcaneExtraDamageState } from "../data/arcaneExtra";

const state = defineModel<ArcaneExtraDamageState>({ required: true });
/** 合計 %（含活動 Buff） */
defineProps<{ total: number }>();

const fmt = (n: number) => String(Math.round(n * 100) / 100);
</script>

<template>
    <div class="ae-row">
        <span class="ae-label">秘法覺醒等級</span>
        <el-input-number v-model="state.awakeningLevel" :min="0" :max="MAX.awakeningLevel" :precision="0" :value-on-clear="0" size="small" class="ae-input" aria-label="秘法覺醒等級" />
        <span>+{{ fmt(arcaneAwakeningPercent(state.awakeningLevel)) }}%（每級 +{{ arcaneAwakeningPercent(1) }}%）</span>
    </div>
    <div class="ae-row">
        <span class="ae-label">布里萊赫的硬幣 %</span>
        <el-input-number v-model="state.brireheCoinPercent" :min="0" :max="MAX.brireheCoinPercent" :step="0.15" :precision="2" :value-on-clear="0" size="small" class="ae-input" aria-label="布里萊赫的硬幣 秘法額外傷害 %" />
        <span>0.15～3%，沒有填 0</span>
    </div>
    <div class="ae-row">
        <el-checkbox v-model="state.imperfectCrownAuraActive">不完美的空想王冠光環（+{{ IMPERFECT_CROWN_PERCENT }}%）</el-checkbox>
    </div>
    <div class="ae-row">
        <span class="ae-label">遺物（月餅）接尾賦予數量</span>
        <el-input-number v-model="state.muliasRelicCount" :min="0" :max="MAX.muliasRelicCount" :precision="0" :value-on-clear="0" size="small" class="ae-input" aria-label="穆利亞斯的遺物（月餅）接尾賦予數量" />
        <span>每個 +1%，最多 3 個</span>
        <el-popover trigger="click" :width="280">
            <template #reference>
                <button type="button" class="ae-info" aria-label="遺物接尾賦予說明"><el-icon><InfoFilled /></el-icon></button>
            </template>
            接尾賦予包含：管理者／後悔／片段（魔攻）／自我（煉金），填身上這幾種的總數量。
        </el-popover>
    </div>
    <div class="ae-row">
        <span class="ae-label">其他 %</span>
        <el-input-number v-model="state.otherPercent" :min="0" :max="MAX.otherPercent" :step="0.1" :precision="1" :value-on-clear="0" size="small" class="ae-input" aria-label="其他 秘法額外傷害 %" />
    </div>
    <div class="ae-hint">秘法額外合計：+{{ fmt(total) }}%（含活動 Buff），和通用額外相加，只影響秘法技能。</div>
</template>

<style scoped>
.ae-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.83rem;
    color: var(--color-text-secondary, #d1d5db);
}
.ae-label {
    width: 140px;
    flex-shrink: 0;
    line-height: 1.3;
}
.ae-input {
    width: 120px;
}
.ae-info {
    display: inline-flex;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
}
.ae-hint {
    font-size: 0.72rem;
    color: var(--color-text-muted, #9ca3af);
}
</style>
