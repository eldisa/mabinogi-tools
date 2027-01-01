<script setup lang="ts" generic="S extends string">
// 傷害計算機共用：連續技卡片 6 格；預設 slot 放各頁自己的說明
import { computed } from "vue";
import { COMBO_CARD_FULL_PERCENTS, COMBO_CARD_MAX_PERCENT, comboCardAverage, type ComboCardLayout, type ComboCardSkillOption, type ComboCardSlot } from "../data/comboCard";

const slots = defineModel<ComboCardSlot<S>[]>({ required: true });
/** layouts：單一技能以外的常用排列；extraSummary：接在平均加成後面的說明（例如組合魔法）；counts：有給就依使用次數分配到各格 */
const props = defineProps<{ skills: readonly ComboCardSkillOption<S>[]; layouts?: readonly ComboCardLayout<S>[]; extraSummary?: string; counts?: Partial<Record<S, number>> }>();

const allLayouts = computed<ComboCardLayout<S>[]>(() => [{ label: "清除", skills: ["none"] }, ...props.skills.map((o) => ({ label: o.label, skills: [o.id] })), ...(props.layouts ?? [])]);
const summary = computed(() =>
    [
        ...props.skills.filter((o) => slots.value.some((x) => x.skill === o.id)).map((o) => `${o.label} +${Number(comboCardAverage(slots.value, o.id, props.counts?.[o.id]).toFixed(2))}%`),
        ...(props.extraSummary ? [props.extraSummary] : []),
    ].join("｜"),
);

function applyLayout(skills: ComboCardLayout<S>["skills"]) {
    slots.value = slots.value.map((x, i) => ({ ...x, skill: skills[i % skills.length] }));
}
function fillPercents() {
    slots.value = slots.value.map((x, i) => ({ ...x, percent: COMBO_CARD_FULL_PERCENTS[i] }));
}
</script>

<template>
    <div class="cf-row">
        <span class="cf-label">快速設定技能</span>
        <el-button v-for="o in allLayouts" :key="o.label" size="small" plain class="combo-layout-btn" @click="applyLayout(o.skills)">{{ o.label }}</el-button>
    </div>
    <div class="combo-slots">
        <div v-for="(slot, i) in slots" :key="i" class="combo-slot">
            <span>第 {{ i + 1 }} 下</span>
            <el-select v-model="slot.skill" size="small" class="combo-slot-skill" :aria-label="`第 ${i + 1} 下的技能`">
                <el-option value="none" label="無" />
                <el-option v-for="o in skills" :key="o.id" :value="o.id" :label="o.label" />
            </el-select>
            <el-input-number v-model="slot.percent" :min="0" :max="COMBO_CARD_MAX_PERCENT" :value-on-clear="0" :controls="false" size="small" class="combo-slot-percent" :aria-label="`第 ${i + 1} 下的加成 %`" />
            <span>%</span>
        </div>
    </div>
    <div class="cf-row">
        <el-button size="small" plain @click="fillPercents">數值填滿值</el-button>
        <span v-if="summary">平均加成：{{ summary }}</span>
    </div>
    <div class="cf-hint">卡片數值會浮動，請照自己的卡修改。技能傷害與總輸出都用平均加成計算，前提是照卡片順序施放。<slot /></div>
</template>

<style scoped src="./calcFields.css"></style>
<style scoped>
.combo-layout-btn {
    margin-left: 0;
}
.combo-slots {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 0.4rem 1rem;
    font-size: 0.83rem;
    color: var(--color-text-secondary, #d1d5db);
}
.combo-slot {
    display: flex;
    align-items: center;
    gap: 0.4rem;
}
.combo-slot > * {
    flex: none;
}
.combo-slot .combo-slot-skill {
    width: 90px;
}
.combo-slot .combo-slot-percent {
    width: 64px !important; /* 蓋過其他頁面外漏的 !important */
}
.combo-slot-percent :deep(.el-input__wrapper) {
    padding: 0 7px !important;
}
</style>
