<script setup lang="ts">
import type { EventBuff, EventBuffStatOption } from "../data/eventBuffs";

const buffs = defineModel<EventBuff[]>({ required: true });
const props = defineProps<{ stats: readonly EventBuffStatOption[] }>();

const unitOf = (stat: string) => props.stats.find((s) => s.id === stat)?.unit;
const add = () => buffs.value.push({ stat: props.stats[0].id, value: 0, active: true });
</script>

<template>
    <div v-for="(buff, idx) in buffs" :key="idx" class="eb-row">
        <el-checkbox v-model="buff.active" :aria-label="`啟用第 ${idx + 1} 筆活動 Buff`" />
        <el-select v-model="buff.stat" size="small" style="width: 160px" :aria-label="`第 ${idx + 1} 筆活動 Buff 的能力`">
            <el-option v-for="s in stats" :key="s.id" :value="s.id" :label="s.label" />
        </el-select>
        <el-input-number v-model="buff.value" :min="0" :value-on-clear="0" size="small" style="width: 120px" :aria-label="`第 ${idx + 1} 筆活動 Buff 的數值`" />
        <span class="eb-unit">{{ unitOf(buff.stat) }}</span>
        <el-button size="small" type="danger" plain :aria-label="`刪除第 ${idx + 1} 筆活動 Buff`" @click="buffs.splice(idx, 1)">✕</el-button>
    </div>
    <div class="eb-row">
        <el-button size="small" plain @click="add">新增活動 Buff</el-button>
    </div>
</template>

<style scoped>
.eb-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.83rem;
}
.eb-unit {
    color: var(--color-text-muted, #9ca3af);
    font-size: 0.75rem;
}
</style>
