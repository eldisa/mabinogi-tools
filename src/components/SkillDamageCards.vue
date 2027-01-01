<script setup lang="ts">
// 傷害計算機共用（魔法、鍊金）：最下方的技能傷害卡片，含暴擊顯示切換與乘區拆解。各職業獨有的內容放 #extra
import { ref } from "vue";
import type { CritMode } from "../composables/useCalculatorStorage";
import { fmtInt, fmtMultiplier } from "../utils/calcFormat";
import { getSkillIcon } from "../utils/image";

interface SkillCard {
    id: string;
    label: string;
    imageId: number;
    damage: number;
    formula: string;
    /** factors：乘數，或 int = true 時以整數顯示（攻擊力、傷害） */
    parts: { label: string; damage: number; factors: { label: string; value: number; note?: string; int?: boolean }[] }[];
    /** 目前不能使用的原因 */
    locked?: string;
}

defineProps<{ title: string; skills: SkillCard[] }>();
defineSlots<{ extra?(props: { id: string }): unknown }>();
const critMode = defineModel<CritMode>("critMode", { required: true });

const expanded = ref<Record<string, boolean>>({});
</script>

<template>
    <div class="skill-section">
        <div class="skill-section-header">
            <h2 class="skill-section-title">{{ title }}</h2>
            <el-radio-group v-model="critMode" size="small" aria-label="暴擊顯示">
                <el-radio-button value="noCrit">沒暴擊</el-radio-button>
                <el-radio-button value="crit">暴擊</el-radio-button>
                <el-radio-button value="expected">期望值</el-radio-button>
            </el-radio-group>
        </div>
        <div class="skill-section-hint">只影響這裡的卡片顯示；技能使用次數與總輸出固定用期望值計算。</div>
        <div class="skill-grid">
            <div v-for="skill in skills" :key="skill.id" class="skill-card" :class="{ 'skill-card-locked': skill.locked }">
                <div class="skill-card-header">
                    <span class="skill-name">
                        <img v-if="skill.imageId" width="24" height="24" :src="getSkillIcon(skill.imageId)" alt="" />
                        {{ skill.label }}
                    </span>
                    <span class="skill-damage">{{ skill.locked ? "—" : fmtInt(skill.damage) }}</span>
                </div>
                <div v-if="skill.locked" class="locked-badge">🔒 {{ skill.locked }}</div>
                <slot name="extra" :id="skill.id" />
                <div class="skill-formula">{{ skill.formula }}</div>

                <div v-if="skill.parts.length > 1" class="skill-terms">
                    <div v-for="p in skill.parts" :key="p.label" class="term-row">
                        <span>{{ p.label }}</span>
                        <span class="term-value">{{ fmtInt(p.damage) }}</span>
                    </div>
                </div>

                <button type="button" class="detail-toggle" :aria-expanded="!!expanded[skill.id]" @click="expanded[skill.id] = !expanded[skill.id]">
                    {{ expanded[skill.id] ? "▼" : "▶" }} 乘區拆解
                </button>
                <template v-if="expanded[skill.id]">
                    <div v-for="p in skill.parts" :key="p.label" class="skill-terms">
                        <div v-if="skill.parts.length > 1" class="part-label">{{ p.label }}</div>
                        <div v-for="f in p.factors" :key="f.label" class="term-row">
                            <span>
                                {{ f.label }}
                                <span v-if="f.note" class="factor-note">{{ f.note }}</span>
                            </span>
                            <span class="term-value">{{ f.int ? fmtInt(f.value) : fmtMultiplier(f.value) }}</span>
                        </div>
                    </div>
                </template>
            </div>
        </div>
    </div>
</template>

<style scoped src="./calcSkillCards.css"></style>
<style scoped>
.skill-formula {
    font-size: 0.72rem;
    font-family: var(--font-family-mono, monospace);
    color: var(--color-text-disabled, #6b7280);
    word-break: break-all;
}
.term-row {
    display: flex;
    justify-content: space-between;
}
.factor-note {
    display: block;
    font-size: 0.68rem;
    color: var(--color-text-disabled, #6b7280);
}
.part-label {
    margin-top: 0.3rem;
    font-size: 0.76rem;
    font-weight: 600;
    color: #7dd3fc;
}
</style>
