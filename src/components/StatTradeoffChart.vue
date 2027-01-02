<script setup lang="ts" generic="S">
import { computed, reactive, ref, watch } from "vue";
import { calculateTradeoff, comparesSet, REFORM_STATS, type TradeoffModel, type TradeoffOption } from "../data/statTradeoff";

/** 兩個提升項目的取捨：結論一句話＋兩條增幅曲線 */
const props = defineProps<{
    settings: S;
    model: TradeoffModel<S>;
    /** 只比武器特殊改造 R／S */
    reform?: boolean;
}>();

const stats = computed(() => {
    if (!props.reform) return props.model.stats;
    const stages = props.model.reform.stages(props.settings);
    return REFORM_STATS.filter((s) => stages.includes(s.reform!.stage));
});
// 各計算器的 stats 都把主要攻擊力、暴擊傷害排在前兩項；特殊改造預設比 R7 和 S7（每種武器都有）
const option = (i: number): TradeoffOption => (props.reform ? { stat: ["reform-R7", "reform-S7"][i], amount: 1 } : { stat: stats.value[i].id, amount: stats.value[i].defaultAmount });
const a = reactive<TradeoffOption>(option(0));
const b = reactive<TradeoffOption>(option(1));
// 換成不能改到第 8 階的武器時退回預設
watch(stats, (list) => [a, b].forEach((o, i) => list.some((s) => s.id === o.stat) || Object.assign(o, option(i))), { flush: "sync" });
const options = [
    { key: "A", model: a },
    { key: "B", model: b },
];
const axisId = ref(props.model.axes[0].id);
const axis = computed(() => props.model.axes.find((x) => x.id === axisId.value) ?? props.model.axes[0]);

const meta = (stat: string) => stats.value.find((s) => s.id === stat)!;
/** 擇一的項目（套裝、特殊改造）沒有數值可填 */
const exclusive = (stat: string) => !!(meta(stat).set || meta(stat).reform);
const currentLabel = computed(() => (props.reform ? "扣掉改造後" : "目前"));
const describe = (key: string, o: TradeoffOption) => `${key}（${meta(o.stat).label}${exclusive(o.stat) ? "" : ` +${o.amount}${meta(o.stat).unit}`}）`;
function changeStat(o: TradeoffOption, stat: string) {
    o.stat = stat;
    o.amount = meta(stat).defaultAmount;
}

const result = computed(() => calculateTradeoff(props.model, props.settings, a, b, axisId.value));

const fmtX = (x: number) => `${Math.round(x).toLocaleString("zh-Hant")}${axis.value.unit}`;
const fmtGain = (n: number) => `+${n.toFixed(2)}%`;
const axisLabel = computed(() => axis.value.label);

const summary = computed(() => {
    const r = result.value;
    if (!r) return "";
    const diff = r.now.a - r.now.b;
    const now =
        Math.abs(diff) < 0.005
            ? `目前兩者幾乎相同（${fmtGain(r.now.a)}）`
            : `目前 ${diff > 0 ? describe("A", a) : describe("B", b)} 較好（A ${fmtGain(r.now.a)}、B ${fmtGain(r.now.b)}）`;
    // 有數值門檻（無條件捨去）時兩條線會來回交叉，逐一列分界反而看不懂
    if (r.crossovers.length > 2) {
        return `${now}；兩者在 ${fmtX(r.crossovers[0])}～${fmtX(r.crossovers[r.crossovers.length - 1])} 之間互有高低（交叉 ${r.crossovers.length} 次），請直接看圖。`;
    }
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

/** 交會點在線上的位置（前後兩個取樣點內插） */
const crossMarks = computed(() => {
    const r = result.value;
    if (!r) return [];
    return r.crossovers.map((x) => {
        const i = Math.max(1, r.points.findIndex((p) => p.x >= x));
        const [p, q] = [r.points[i - 1], r.points[i]];
        return { x, y: p.a + ((q.a - p.a) * (x - p.x)) / (q.x - p.x) };
    });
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
            <el-select :model-value="o.model.stat" size="small" style="width: 140px" :aria-label="`項目 ${o.key}`" @change="(v: string) => changeStat(o.model, v)">
                <el-option v-for="s in stats" :key="s.id" :value="s.id" :label="s.label" />
            </el-select>
            <el-input-number v-if="!exclusive(o.model.stat)" v-model="o.model.amount" :min="0" :value-on-clear="0" size="small" style="width: 120px" :aria-label="`項目 ${o.key} 的數值`" />
            <span class="st-muted">{{ meta(o.model.stat).unit }}</span>
        </div>
        <div class="st-row">
            <span class="st-muted">x 軸</span>
            <el-radio-group v-model="axisId" size="small">
                <el-radio-button v-for="x in model.axes" :key="x.id" :value="x.id">{{ x.short }}</el-radio-button>
            </el-radio-group>
        </div>

        <div v-if="comparesSet(model, a, b)" class="st-muted">有選套裝：A、B 都以「沒穿套裝」為基準比較。日月用長期平均；{{ model.setNote ?? "只切換套裝本身，其他裝備效果（暴擊傷害套裝等）都沿用目前設定。" }}</div>
        <div v-if="!result" class="st-muted">{{ model.emptyHint }}</div>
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
                <text :x="plot.sx(result.currentX) + 3" :y="M.top + 8">{{ currentLabel }}</text>
                <polyline class="st-line st-line--A" :points="plot.lineA" />
                <polyline class="st-line st-line--B" :points="plot.lineB" />
                <g v-for="c in crossMarks" :key="c.x">
                    <circle class="st-cross" :cx="plot.sx(c.x)" :cy="plot.sy(c.y)" r="4" />
                    <text v-if="crossMarks.length <= 2" :x="plot.sx(c.x)" :y="plot.sy(c.y) - 9" text-anchor="middle">{{ fmtX(c.x) }}</text>
                </g>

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
                <template v-if="reform">縱軸是比「沒有特殊改造」多的總輸出；已先扣掉目前的改造，所以 x 軸是扣掉後的數值，和目前改 R 或 S 無關。圓圈是交會點。{{ model.reform.note }}</template>
                <template v-else>{{ model.note }}</template>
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
