<script setup lang="ts" generic="S">
// 傷害計算機共用：傷害效益表（分組顯示，或依總輸出增幅排序）
import { computed, reactive, ref } from "vue";
import { InfoFilled } from "@element-plus/icons-vue";
import { EFFICIENCY_TOGGLE_UNIT, type EfficiencyRow } from "../data/efficiency";
import type { TradeoffModel } from "../data/statTradeoff";
import { fmtGain } from "../utils/calcFormat";
import GainBars, { type GainBar } from "./GainBars.vue";

const props = defineProps<{
    rows: EfficiencyRow[];
    /** 「等同多少面板攻擊力」那一欄的標題 */
    equivalentLabel: string;
    settings: S;
    model: TradeoffModel<S>;
    /** 符文詞條一條滿級的增幅；沒給就從 rows 裡找 */
    runes?: GainBar[];
}>();

const view = ref<"table" | "bars">("table");
const category = ref<"reforge" | "rune" | "stat">("reforge");
/** 能力項目各加多少：單位不同不能直接比，所以讓使用者填實際會拿到的量 */
const abilityStats = props.model.stats.filter((s) => !s.set && !s.label.endsWith("細工"));
const amounts = reactive<Record<string, number>>(Object.fromEntries(abilityStats.map((s) => [s.id, s.defaultAmount])));
const bars = computed<GainBar[]>(() => {
    if (view.value === "table") return [];
    const fromRows = (match: (r: EfficiencyRow) => boolean) =>
        props.rows.filter((r) => r.gain !== null && match(r)).map((r) => ({ id: r.id, label: r.label, gain: r.gain! }));
    const list = {
        reforge: () => fromRows((r) => r.label.includes("細工") || r.group.endsWith("細工")),
        rune: () => props.runes ?? fromRows((r) => r.group.includes("詞條")),
        stat: () => {
            const base = props.model.total(props.settings);
            return abilityStats.map((s) => ({
                id: s.id,
                label: `${s.label} +${amounts[s.id]}${s.unit}`,
                gain:
                    base > 0
                        ? props.model.total(props.model.withStat(props.settings, s.id, amounts[s.id])) / base - 1
                        : 0,
            }));
        },
    }[category.value]();
    return list.sort((a, b) => b.gain - a.gain);
});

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
        <el-radio-group v-model="view" size="small" aria-label="傷害效益顯示方式">
            <el-radio-button value="table">表格</el-radio-button>
            <el-radio-button value="bars">柱狀圖</el-radio-button>
        </el-radio-group>
        <el-radio-group v-if="view === 'bars'" v-model="category" size="small" aria-label="柱狀圖分類">
            <el-radio-button value="reforge">細工</el-radio-button>
            <el-radio-button value="rune">符文詞條</el-radio-button>
            <el-radio-button value="stat">能力項目</el-radio-button>
        </el-radio-group>
    </div>
    <template v-if="view === 'bars'">
        <div v-if="category === 'stat'" class="et-controls">
            <label v-for="s in abilityStats" :key="s.id" class="et-amount">
                {{ s.label }}
                <el-input-number
                    v-model="amounts[s.id]"
                    :min="0"
                    :value-on-clear="0"
                    size="small"
                    style="width: 105px"
                    :aria-label="`${s.label} 增加量`"
                />
                {{ s.unit }}
            </label>
        </div>
        <GainBars v-if="bars.length" :bars="bars" />
        <div v-else class="ct-hint">
            {{ category === "rune" ? "沒有可以比較的符文詞條（要先勾選符文版本）。" : "沒有可以再提升的項目。" }}
        </div>
        <div class="ct-hint">
            總輸出增幅，由高到低。{{
                {
                    reforge: "每項細工再加 1 級；已達上限的不列。",
                    rune: "每種詞條再加一條滿級。",
                    stat: "各項加上面填的數值，可以改成實際會拿到的量。",
                }[category]
            }}
        </div>
    </template>
    <template v-else>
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
                                    <button type="button" class="et-info" :aria-label="`${r.label} 說明`">
                                        <el-icon><InfoFilled /></el-icon>
                                    </button>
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
            {{ equivalentLabel }} = 該項的總輸出增幅 ÷ 面板 +1 的增幅。單位為「{{
                EFFICIENCY_TOGGLE_UNIT
            }}」的是目前沒開的項目，數值為整組切換後的淨值（可能為負），和每 1 級／1%
            不能直接比。已開啟、已達上限或沒有影響的項目不列出。
            <slot />
        </div>
    </template>
</template>

<style scoped src="./calcTable.css"></style>
<style scoped>
.et-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
}
.et-amount {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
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
