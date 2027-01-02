<script setup lang="ts">
// 傷害計算機共用：武器特殊改造。R（暴擊傷害）與 S（通用額外）只能擇一，選了一種就把另一種歸零
import { computed } from "vue";
import { SPECIAL_REFORM_STAGE_COUNT, specialReformRCrit, specialReformSExtra } from "../data/combatBonus";

const r = defineModel<number>("r", { required: true });
const s = defineModel<number>("s", { required: true });
const props = withDefaults(defineProps<{ label?: string; minStage?: number; maxStage?: number }>(), { label: "武器特殊改造", minStage: 1, maxStage: SPECIAL_REFORM_STAGE_COUNT });

type Kind = "none" | "R" | "S";
function select(kind: Kind, stage: number) {
    r.value = kind === "R" ? stage : 0;
    s.value = kind === "S" ? stage : 0;
}
const kind = computed<Kind>({
    get: () => (s.value > 0 ? "S" : r.value > 0 ? "R" : "none"),
    set: (k) => select(k, stage.value || Math.min(7, props.maxStage)),
});
const stage = computed<number>({
    get: () => s.value || r.value,
    set: (n) => select(kind.value, n),
});
const stages = computed(() => Array.from({ length: props.maxStage - props.minStage + 1 }, (_, i) => props.minStage + i));
</script>

<template>
    <div class="cf-row">
        <span class="cf-label">{{ label }}</span>
        <el-radio-group v-model="kind" size="small" :aria-label="`${label}種類`">
            <el-radio-button value="none">無</el-radio-button>
            <el-radio-button value="R">R（暴擊傷害）</el-radio-button>
            <el-radio-button value="S">S（追加傷害）</el-radio-button>
        </el-radio-group>
        <el-select v-if="kind !== 'none'" v-model="stage" size="small" class="cf-input" :aria-label="`${label}階段`">
            <el-option v-for="n in stages" :key="n" :value="n" :label="`${kind}${n}（+${kind === 'S' ? specialReformSExtra(n) : specialReformRCrit(n)}%）`" />
        </el-select>
    </div>
    <div class="cf-hint">R 與 S 只能擇一。S 附帶的攻擊數值已含在面板裡，這裡只算追加傷害（加進通用額外）。<slot /></div>
</template>

<style scoped src="./calcFields.css"></style>
