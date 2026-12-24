<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import type { ShieldKnightSettings } from "../data/shieldKnightCalculator";
import { calculateTradeoff, TRADEOFF_STATS, type TradeoffAxis, type TradeoffOption, type TradeoffStat } from "../data/statTradeoff";

/** 兩個提升項目的取捨：結論一句話＋兩條增幅曲線 */
const props = defineProps<{ settings: ShieldKnightSettings }>();

const a = reactive<TradeoffOption>({ stat: "maxDamage", amount: 25 });
const b = reactive<TradeoffOption>({ stat: "criticalDamage", amount: 5 });
const options = [
    { key: "A", model: a },
    { key: "B", model: b },
];
const axis = ref<TradeoffAxis>("maxDamage");

const meta = (stat: TradeoffStat) => TRADEOFF_STATS.find((s) => s.id === stat)!;
const describe = (key: string, o: TradeoffOption) => `${key}（${meta(o.stat).label} +${o.amount}${meta(o.stat).unit}）`;
function changeStat(o: TradeoffOption, stat: TradeoffStat) {
    o.stat = stat;
    o.amount = meta(stat).defaultAmount;
}

const result = computed(() => calculateTradeoff(props.settings, a, b, axis.value));

const fmtX = (x: number) => `${Math.round(x).toLocaleString("zh-Hant")}${axis.value === "criticalDamage" ? "%" : ""}`;
const fmtGain = (n: number) => `+${n.toFixed(2)}%`;
const axisLabel = computed(() => (axis.value === "maxDamage" ? "面板最大傷害" : "暴擊傷害"));

const summary = computed(() => {
    const r = result.value;
    if (!r) return "";
    const diff = r.now.a - r.now.b;
    const now =
        Math.abs(diff) < 0.005
            ? `目前兩者幾乎相同（${fmtGain(r.now.a)}）`
            : `目前 ${diff > 0 ? describe("A", a) : describe("B", b)} 較好（A ${fmtGain(r.now.a)}、B ${fmtGain(r.now.b)}）`;
    const changes = r.crossovers.map((x) => {
        const after = r.points.find((p) => p.x > x)!;
        const [low, high] = after.a > after.b ? ["B", "A"] : ["A", "B"];
        return `${axisLabel.value}約 ${fmtX(x)} 是分界：以下 ${low} 較好，以上 ${high} 較好`;
    });
    if (changes.length) return `${now}；${changes.join("；")}。`;
    const first = r.points[0];
    const last = r.points[r.points.length - 1];
    return `${now}；在 ${fmtX(first.x)}～${fmtX(last.x)} 範圍內兩條線沒有交叉。`;
});

// ── 圖 ──
const W = 420;
const H = 250;
const M = { left: 46, right: 12, top: 12, bottom: 34 };
const plot = computed(() => {
    const r = result.value;
    if (!r) return null;
    const xMin = r.points[0].x;
    const xMax = r.points[r.points.length - 1].x;
    const values = r.points.flatMap((p) => [p.a, p.b]);
    const pad = (Math.max(...values) - Math.min(...values)) * 0.1 || 0.1;
    const yMin = Math.max(0, Math.min(...values) - pad);
    const yMax = Math.max(...values) + pad;
    const sx = (x: number) => M.left + ((x - xMin) / (xMax - xMin)) * (W - M.left - M.right);
    const sy = (y: number) => H - M.bottom - ((y - yMin) / (yMax - yMin)) * (H - M.top - M.bottom);
    const ticks = (from: number, to: number) => Array.from({ length: 5 }, (_, i) => from + ((to - from) * i) / 4);
    return {
        sx,
        sy,
        xMin,
        xMax,
        xTicks: ticks(xMin, xMax),
        yTicks: ticks(yMin, yMax),
        lineA: r.points.map((p) => `${sx(p.x)},${sy(p.a)}`).join(" "),
        lineB: r.points.map((p) => `${sx(p.x)},${sy(p.b)}`).join(" "),
    };
});

const hoverIndex = ref<number | null>(null);
const hover = computed(() => (hoverIndex.value === null ? null : (result.value?.points[hoverIndex.value] ?? null)));
function onPointer(event: PointerEvent) {
    const r = result.value;
    if (!r) return;
    const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * W;
    const ratio = (x - M.left) / (W - M.left - M.right);
    hoverIndex.value = Math.min(r.points.length - 1, Math.max(0, Math.round(ratio * (r.points.length - 1))));
}
</script>

<template>
    <div class="st">
        <div v-for="o in options" :key="o.key" class="st-row">
            <span class="st-key" :class="`st-key--${o.key}`">{{ o.key }}</span>
            <el-select :model-value="o.model.stat" size="small" style="width: 140px" :aria-label="`項目 ${o.key}`" @change="(v: TradeoffStat) => changeStat(o.model, v)">
                <el-option v-for="s in TRADEOFF_STATS" :key="s.id" :value="s.id" :label="s.label" />
            </el-select>
            <el-input-number v-model="o.model.amount" :min="0" :value-on-clear="0" size="small" style="width: 120px" :aria-label="`項目 ${o.key} 的數值`" />
            <span class="st-muted">{{ meta(o.model.stat).unit }}</span>
        </div>
        <div class="st-row">
            <span class="st-muted">x 軸</span>
            <el-radio-group v-model="axis" size="small">
                <el-radio-button value="maxDamage">大傷</el-radio-button>
                <el-radio-button value="criticalDamage">暴擊傷害</el-radio-button>
            </el-radio-group>
        </div>

        <div v-if="!result" class="st-muted">請先填面板最大傷害和技能使用次數。</div>
        <template v-else-if="plot">
            <div class="st-summary" aria-live="polite">{{ summary }}</div>
            <svg :viewBox="`0 0 ${W} ${H}`" class="st-chart" role="img" :aria-label="`總輸出增幅對${axisLabel}的曲線。${summary}`" @pointermove="onPointer" @pointerdown="onPointer" @pointerleave="hoverIndex = null">
                <g v-for="y in plot.yTicks" :key="`y${y}`">
                    <line class="st-grid" :x1="M.left" :x2="W - M.right" :y1="plot.sy(y)" :y2="plot.sy(y)" />
                    <text :x="M.left - 4" :y="plot.sy(y) + 3" text-anchor="end">{{ y.toFixed(2) }}%</text>
                </g>
                <text v-for="x in plot.xTicks" :key="`x${x}`" :x="plot.sx(x)" :y="H - M.bottom + 14" text-anchor="middle">{{ fmtX(x) }}</text>
                <text :x="(M.left + W - M.right) / 2" :y="H - 4" text-anchor="middle">{{ axisLabel }}</text>

                <line class="st-current" :x1="plot.sx(result.currentX)" :x2="plot.sx(result.currentX)" :y1="M.top" :y2="H - M.bottom" />
                <text :x="plot.sx(result.currentX) + 3" :y="M.top + 8">目前</text>
                <polyline class="st-line st-line--A" :points="plot.lineA" />
                <polyline class="st-line st-line--B" :points="plot.lineB" />
                <circle v-for="x in result.crossovers" :key="x" class="st-cross" :cx="plot.sx(x)" :cy="plot.sy((result.points.find((p) => p.x >= x) ?? result.now).a)" r="4" />

                <template v-if="hover">
                    <line class="st-hover" :x1="plot.sx(hover.x)" :x2="plot.sx(hover.x)" :y1="M.top" :y2="H - M.bottom" />
                    <circle class="st-dot--A" :cx="plot.sx(hover.x)" :cy="plot.sy(hover.a)" r="3" />
                    <circle class="st-dot--B" :cx="plot.sx(hover.x)" :cy="plot.sy(hover.b)" r="3" />
                </template>
            </svg>
            <div class="st-legend">
                <span><i class="st-swatch st-swatch--A"></i>{{ describe("A", a) }}<b v-if="hover">　{{ fmtGain(hover.a) }}</b></span>
                <span><i class="st-swatch st-swatch--B"></i>{{ describe("B", b) }}<b v-if="hover">　{{ fmtGain(hover.b) }}</b></span>
                <span v-if="hover" class="st-muted">{{ axisLabel }} {{ fmtX(hover.x) }}</span>
            </div>
            <div class="st-muted">
                縱軸是總輸出增幅，其他設定維持目前值。細工的價值取決於「技能使用次數」；大傷指面板最大傷害，訓練所徽章之類加在面板上的大傷適用。
            </div>
        </template>
    </div>
</template>

<style scoped>
.st {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    font-size: 0.83rem;
}
.st-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}
.st-muted {
    color: var(--color-text-muted, #9ca3af);
    font-size: 0.75rem;
}
.st-key {
    width: 1.2rem;
    font-weight: 700;
}
.st-key--A {
    color: #f59e0b;
}
.st-key--B {
    color: #0ea5e9;
}
.st-summary {
    font-weight: 600;
}
.st-chart {
    width: 100%;
    max-width: 560px;
    color: var(--color-text-secondary, #9ca3af);
    touch-action: pan-y;
}
.st-chart text {
    fill: currentColor;
    font-size: 10px;
}
.st-grid {
    stroke: currentColor;
    opacity: 0.18;
}
.st-current,
.st-hover {
    stroke: currentColor;
    stroke-dasharray: 2 3;
}
.st-line {
    fill: none;
    stroke-width: 2;
}
.st-line--A {
    stroke: #f59e0b;
}
/* B 用虛線：不只靠顏色區分 */
.st-line--B {
    stroke: #0ea5e9;
    stroke-dasharray: 7 4;
}
.st-cross {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
}
.st-dot--A {
    fill: #f59e0b;
}
.st-dot--B {
    fill: #0ea5e9;
}
.st-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
}
.st-swatch {
    display: inline-block;
    width: 18px;
    margin-right: 4px;
    vertical-align: middle;
    border-top: 2px solid #f59e0b;
}
.st-swatch--B {
    border-top: 2px dashed #0ea5e9;
}
</style>
