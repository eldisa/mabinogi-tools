<script setup lang="ts">
// 傷害計算機共用：傷害效益表（分組顯示，或依總輸出增幅排序）
import { computed, ref } from "vue";
import { InfoFilled } from "@element-plus/icons-vue";
import { EFFICIENCY_TOGGLE_UNIT, type EfficiencyRow } from "../data/efficiency";
import { fmtGain } from "../utils/calcFormat";

const props = defineProps<{
    rows: EfficiencyRow[];
    /** 「等同多少面板攻擊力」那一欄的標題 */
    equivalentLabel: string;
}>();

const sortByGain = ref(false);
const topN = ref(0);
const groups = computed(() => {
    if (sortByGain.value) {
        const sorted = props.rows.filter((r) => r.gain !== null).sort((a, b) => b.gain! - a.gain!);
        return [{ label: "依總輸出增幅排序", rows: topN.value ? sorted.slice(0, topN.value) : sorted }];
    }
    const map = new Map<string, EfficiencyRow[]>();
    for (const row of props.rows) map.set(row.group, [...(map.get(row.group) ?? []), row]);
    return [...map].map(([label, rows]) => ({ label, rows }));
});
</script>

<template>
    <div class="et-controls">
        <el-checkbox v-model="sortByGain">依總輸出增幅由高到低排序</el-checkbox>
        <el-select v-if="sortByGain" v-model="topN" size="small" class="et-top" aria-label="顯示幾名">
            <el-option :value="0" label="全部" />
            <el-option :value="5" label="前 5 名" />
            <el-option :value="10" label="前 10 名" />
        </el-select>
    </div>
    <div class="ct-wrap">
        <table class="ct">
            <thead>
                <tr>
                    <th scope="col">項目</th>
                    <th scope="col">單位</th>
                    <th scope="col">{{ equivalentLabel }}</th>
                    <th scope="col">總輸出增幅</th>
                </tr>
            </thead>
            <tbody v-for="g in groups" :key="g.label">
                <tr>
                    <th colspan="4" scope="rowgroup" class="ct-group">{{ g.label }}</th>
                </tr>
                <tr v-for="r in g.rows" :key="r.id">
                    <th scope="row">
                        {{ (sortByGain && r.sortedLabel) || r.label }}
                        <el-popover v-if="r.note" trigger="click" :width="280" popper-class="detail-popover">
                            <template #reference>
                                <button type="button" class="et-info" :aria-label="`${r.label} 說明`"><el-icon><InfoFilled /></el-icon></button>
                            </template>
                            {{ r.note }}
                        </el-popover>
                    </th>
                    <td>{{ r.unit }}</td>
                    <td>{{ r.equivalent === null ? "—" : r.equivalent.toFixed(2) }}</td>
                    <td>{{ r.gain === null ? "—" : fmtGain(r.gain) }}</td>
                </tr>
            </tbody>
        </table>
    </div>
    <div class="ct-hint">
        {{ equivalentLabel }} = 該項的總輸出增幅 ÷ 面板 +1 的增幅。單位為「{{ EFFICIENCY_TOGGLE_UNIT }}」的是目前沒開的項目，數值為整組切換後的淨值（可能為負），和每 1 級／1% 不能直接比。已開啟、已達上限或沒有影響的項目不列出。
        <slot />
    </div>
</template>

<style scoped src="./calcTable.css"></style>
<style scoped>
.et-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
}
.et-top {
    width: 110px;
}
.et-info {
    display: inline-flex;
    padding: 0.1rem;
    border: 0;
    background: none;
    vertical-align: middle;
    color: var(--color-text-muted, #9ca3af);
    cursor: pointer;
}
.et-info:focus-visible {
    outline: 2px solid var(--color-accent-hover, #fcd34d);
}
</style>
