<script setup lang="ts" generic="S">
// 傷害計算機共用：聖水用哪種能力最好（先扣掉目前已填的聖水再比）
import { computed, reactive } from "vue";
import GainBars from "./GainBars.vue";
import { compareHolyWater, HOLY_WATER_SLOT_COUNT, type HolyWaterSetup } from "../data/holyWater";
import type { TradeoffModel } from "../data/statTradeoff";
import { fmtGain, fmtRatio } from "../utils/calcFormat";

const props = defineProps<{ settings: S; model: TradeoffModel<S> }>();
const stats = props.model.holyWater.stats;
const perSlot = reactive<Record<string, number>>(Object.fromEntries(stats.map((s) => [s.id, s.max])));
const result = computed(() => compareHolyWater(props.model, props.settings, perSlot));

const describe = (x: HolyWaterSetup) =>
    stats
        .map((s, i) => (x.slots[i] ? `${s.label} ${x.slots[i]} 格` : ""))
        .filter(Boolean)
        .join("＋");
const describeTotals = (totals: Record<string, number>) =>
    stats
        .filter((s) => totals[s.id])
        .map((s) => `${s.label} +${fmtRatio(totals[s.id])}${s.unit}`)
        .join("、") || "沒有填";
const totalsOf = (x: HolyWaterSetup) => Object.fromEntries(stats.map((s, i) => [s.id, x.slots[i] * perSlot[s.id]]));

const rows = computed(() => {
    const r = result.value;
    if (!r) return [];
    return [
        { id: "current", label: "目前已填", detail: describeTotals(r.current.totals), gain: r.current.gain, best: false },
        { id: "best", label: "最佳搭配", detail: `${describe(r.best)}（${describeTotals(totalsOf(r.best))}）`, gain: r.best.gain, best: true },
        ...r.single.map((x, i) => ({ id: stats[i].id, label: `全部${stats[i].label}`, detail: describeTotals(totalsOf(x)), gain: x.gain, best: false })),
    ];
});
const mixBars = computed(() => {
    const r = result.value;
    if (!r) return [];
    const top = r.mix.reduce((a, b) => (b.gain > a.gain + 1e-9 ? b : a));
    return r.mix.map((x) => ({ id: String(x.slots[1]), label: `${stats[1].label} ${x.slots[1]}＋${stats[0].label} ${x.slots[0]}`, gain: x.gain, best: x === top }));
});
</script>

<template>
    <div class="hw">
        <slot />
        <div class="hw-row">
            <span class="ct-hint">每格數值</span>
            <label v-for="s in stats" :key="s.id" class="hw-field">
                {{ s.label }}
                <el-input-number v-model="perSlot[s.id]" :min="0" :max="s.max" :precision="0" :value-on-clear="s.max" size="small" style="width: 100px" :aria-label="`${s.label} 每格數值`" />
            </label>
        </div>
        <div v-if="!result" class="ct-hint">{{ model.emptyHint }}</div>
        <template v-else>
            <div class="ct-wrap">
                <table class="ct">
                    <thead>
                        <tr>
                            <th scope="col">{{ HOLY_WATER_SLOT_COUNT }} 格聖水</th>
                            <th scope="col">比沒有聖水</th>
                            <th scope="col">比目前</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="r in rows" :key="r.id">
                            <th scope="row" :class="{ 'ct-best': r.best }">{{ r.label }}<span class="ct-diff">{{ r.detail }}</span></th>
                            <td :class="{ 'ct-best': r.best }">{{ fmtGain(r.gain) }}</td>
                            <td :class="{ 'ct-best': r.best }">{{ r.id === "current" ? "—" : fmtGain((1 + r.gain) / (1 + result.current.gain) - 1) }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <div class="ct-hint">{{ stats[1].label }}和{{ stats[0].label }}各用幾格（比沒有聖水多的總輸出）</div>
            <GainBars :bars="mixBars" />
            <div class="ct-hint">先扣掉目前已填的聖水，再把整組套上去重算，剛好卡在門檻的數值也會算到。「最佳搭配」試過所有格數分配。{{ model.holyWater.note }}</div>
        </template>
    </div>
</template>

<style scoped src="./calcTable.css"></style>
<style scoped>
.hw {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 1rem;
    font-size: 0.83rem;
}
.hw-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.9rem;
}
.hw-field {
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
}
.hw .ct-diff {
    white-space: normal;
}
</style>
