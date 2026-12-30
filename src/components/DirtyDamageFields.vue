<script setup lang="ts">
// 傷害計算機共用：髒髒最大傷害（寵物、辦桌、變身）；預設 slot 放各頁自己的欄位
import { computed } from "vue";
import { PET_BONUS_OPTIONS, TRANSFORMATION_OPTIONS } from "../data/mabinogiCombat";
import { CHARACTER_BUILDS, TRANSFORMATION_REFORGE_LEVEL_OPTIONS } from "../data/shieldKnightCalculator";

const included = defineModel<boolean>("included", { required: true });
const petIds = defineModel<string[]>("petIds", { required: true });
const banquet = defineModel<number>("banquet", { required: true });
const transforming = defineModel<boolean>("transforming", { required: true });
const reforge = defineModel<number>("reforge", { required: true });
/** total：各來源合計（含活動 Buff、聖水） */
const props = defineProps<{ buildId: string; total: number }>();

const transformation = computed(() => {
    const id = (CHARACTER_BUILDS.find((b) => b.id === props.buildId) ?? CHARACTER_BUILDS[0]).transformationId;
    return TRANSFORMATION_OPTIONS.find((t) => t.id === id) ?? TRANSFORMATION_OPTIONS[0];
});
</script>

<template>
    <el-radio-group v-model="included" size="small" aria-label="面板最大傷害是否已計入髒髒加成">
        <el-radio-button :value="false">面板未計入</el-radio-button>
        <el-radio-button :value="true">面板已計入</el-radio-button>
    </el-radio-group>
    <div class="cf-hint">面板未計入（預設）：以下加成會加進面板最大傷害，一起吃攻擊係數。面板已計入：以下欄位只供參考，不重複計算。</div>
    <div class="cf-row">
        <span class="cf-label">寵物加成</span>
        <el-checkbox-group v-model="petIds" :disabled="included" aria-label="寵物加成">
            <el-checkbox v-for="p in PET_BONUS_OPTIONS" :key="p.id" :value="p.id">{{ p.label }}（+{{ p.bonus }}）</el-checkbox>
        </el-checkbox-group>
    </div>
    <div class="cf-row">
        <span class="cf-label">辦桌</span>
        <el-input-number v-model="banquet" :min="0" :max="999" :precision="0" :value-on-clear="0" :disabled="included" size="small" class="cf-input" aria-label="辦桌最大傷害" />
    </div>
    <slot />
    <div class="cf-row">
        <el-checkbox v-model="transforming" :disabled="included || transformation.id === 'none'">變身中：{{ transformation.label }}（固定 +{{ transformation.baseDamage }}）</el-checkbox>
    </div>
    <div v-if="transforming && transformation.id !== 'none'" class="cf-row">
        <span class="cf-label">變身專屬細工等級</span>
        <el-select v-model="reforge" :disabled="included" size="small" class="cf-input" aria-label="變身專屬細工等級">
            <el-option v-for="o in TRANSFORMATION_REFORGE_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <span>未突破 +{{ transformation.untamedDamage }}，27~33 突破 +{{ transformation.brokenDamage }}</span>
    </div>
    <div class="cf-hint">髒髒最大傷害合計：+{{ total }}（含活動 Buff 與聖水）{{ included ? "，面板已計入，不另外加" : "" }}</div>
</template>

<style scoped src="./calcFields.css"></style>
