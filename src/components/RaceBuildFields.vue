<script setup lang="ts">
// 傷害計算機共用：種族與變身、種族特殊技能
import { CHARACTER_BUILDS } from "../data/shieldKnightCalculator";

const buildId = defineModel<string>("buildId", { required: true });
const raceSkill = defineModel<boolean>("raceSkill", { required: true });
/** skillApplies：目前種族的技能對這個才能有沒有效 */
defineProps<{ skillText: string; skillApplies: boolean }>();
</script>

<template>
    <div class="cf-row">
        <span class="cf-label">種族與變身</span>
        <el-select v-model="buildId" size="small" class="cf-select" aria-label="種族與變身">
            <el-option v-for="b in CHARACTER_BUILDS" :key="b.id" :value="b.id" :label="b.label" />
        </el-select>
    </div>
    <div class="cf-row">
        <el-checkbox v-model="raceSkill" :disabled="!skillApplies">種族特殊技能已開啟（主動技能，才能增加傷害）</el-checkbox>
    </div>
    <div class="cf-hint">{{ skillText }}</div>
</template>

<style scoped src="./calcFields.css"></style>
