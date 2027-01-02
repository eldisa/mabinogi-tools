<script setup lang="ts">
// 傷害計算機共用：攻擊係數 Buff 的欄位。只共用畫面，各職業捨去小數的方式不同，公式留在各自的計算檔
const potion = defineModel<boolean>("potion", { required: true });
const statusSupport = defineModel<boolean>("statusSupport", { required: true });
const strengthGather = defineModel<boolean>("strengthGather", { required: true });
const hymnPercent = defineModel<number>("hymnPercent", { required: true });
/** 有獨立開關的計算機才傳；沒傳就只有數值（沒有填 0） */
const hymnActive = defineModel<boolean | undefined>("hymnActive", { default: undefined });
defineProps<{ potionLabel: string; hymnLabel: string; hymnNote?: string; fatalPierceActive: boolean }>();
</script>

<template>
    <div class="cf-row">
        <el-checkbox v-model="potion">{{ potionLabel }}</el-checkbox>
    </div>
    <div class="cf-row">
        <el-checkbox v-model="statusSupport">狀態支援（+12%）{{ fatalPierceActive ? "：要害貫通生效期間無效" : "" }}</el-checkbox>
    </div>
    <div class="cf-row">
        <el-checkbox v-model="strengthGather">力量團聚（+15%）</el-checkbox>
    </div>
    <div class="cf-row">
        <el-checkbox v-if="hymnActive !== undefined" v-model="hymnActive" class="cf-label">{{ hymnLabel }} %</el-checkbox>
        <span v-else class="cf-label">{{ hymnLabel }} %</span>
        <el-input-number
            v-model="hymnPercent"
            :min="0"
            :max="200"
            :step="0.1"
            :precision="2"
            :value-on-clear="0"
            :disabled="hymnActive === false"
            size="small"
            class="cf-input"
            :aria-label="`${hymnLabel} %`"
        />
        <span class="cf-hint">{{ hymnNote ?? "沒有填 0" }}</span>
    </div>
</template>

<style scoped src="./calcFields.css"></style>
