<script setup lang="ts" generic="S extends CombatState">
import { computed, ref } from "vue";
import { compareSets, FIGHT_MINUTES_MAX, type CombatState, type SetCompareAxis, type TradeoffModel } from "../data/statTradeoff";

/** 暮光／日月／戶外三套比較：橫軸是主要攻擊力或副本時間 */
const props = defineProps<{ settings: S; model: TradeoffModel<S> }>();

const mode = ref<SetCompareAxis>("main");
const minutes = ref(10);

// 戰鬥狀態：沒動過就跟著目前設定，勾選只影響這張圖
const pierceChoice = ref<boolean>();
const comboChoice = ref<boolean>();
const transformChoice = ref<boolean>();
/** 空白 = 全程變身 */
const transformMinutes = ref<number | null>(null);
const pierce = computed({ get: () => pierceChoice.value ?? props.settings.finalIncreaseDamage.fatalPierceActive, set: (v) => (pierceChoice.value = v) });
const comboSet = computed({ get: () => comboChoice.value ?? props.settings.finalIncreaseDamage.comboStrikeChanceSetActive, set: (v) => (comboChoice.value = v) });
const canTransform = computed(() => !!props.model.transformation?.available(props.settings));
const transforming = computed({ get: () => canTransform.value && (transformChoice.value ?? props.model.transformation!.active(props.settings)), set: (v) => (transformChoice.value = v) });

const result = computed(() =>
    compareSets(props.model, props.settings, mode.value, minutes.value, {
        vitalPierce: pierce.value,
        comboSet: comboSet.value,
        transformMinutes: transforming.value ? (transformMinutes.value ?? Infinity) : 0,
    }),
);

const axisLabel = computed(() => (mode.value === "main" ? props.model.axes[0].label : "副本時間（分鐘）"));
const fmtX = (x: number) => (mode.value === "main" ? Math.round(x).toLocaleString("zh-Hant") : `${Math.round(x * 10) / 10} 分`);
const fmtGain = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

const summary = computed(() => {
    const r = result.value;
    if (!r) return "";
    const label = (i: number) => r.sets[i].label;
    const order = r.sets.map((_, i) => i).sort((a, b) => r.now[b] - r.now[a]);
    const where = mode.value === "main" ? `目前（${fmtX(r.currentX)}、${minutes.value} 分鐘）` : `${minutes.value} 分鐘`;
    const now = `${where}：${order.map((i) => `${label(i)} ${fmtGain(r.now[i])}`).join(" ＞ ")}`;
    const first = r.points[0].x;
    const last = r.points[r.points.length - 1].x;
    if (r.segments.length === 1) return `${now}。${fmtX(first)}～${fmtX(last)} 都是${label(r.segments[0].best)}最高。`;
    // 有數值門檻時會來回交換，逐段列出反而看不懂
    if (r.segments.length > 4) return `${now}。${fmtX(first)}～${fmtX(last)} 之間最高的套裝會來回交換，請直接看圖。`;
    return `${now}。${r.segments.map((s) => `${fmtX(s.from)}～${fmtX(s.to)} ${label(s.best)}最高`).join("；")}。`;
});

const W = 420;
const H = 250;
const M = { left: 46, right: 12, top: 12, bottom: 34 };
const plot = computed(() => {
    const r = result.value;
    if (!r) return null;
    const xMin = r.points[0].x;
    const xMax = r.points[r.points.length - 1].x;
    const values = r.points.flatMap((p) => p.gains);
    const yMin = Math.min(0, ...values);
    const yMax = (Math.max(...values) || 1) * 1.1;
    const sx = (x: number) => M.left + ((x - xMin) / (xMax - xMin)) * (W - M.left - M.right);
    const sy = (y: number) => H - M.bottom - ((y - yMin) / (yMax - yMin)) * (H - M.top - M.bottom);
    const ticks = (from: number, to: number) => Array.from({ length: 5 }, (_, i) => from + ((to - from) * i) / 4);
    return { sx, sy, xTicks: ticks(xMin, xMax), yTicks: ticks(yMin, yMax), lines: r.sets.map((_, i) => r.points.map((p) => `${sx(p.x)},${sy(p.gains[i])}`).join(" ")) };
});

const hoverIndex = ref<number | null>(null);
const hover = computed(() => (hoverIndex.value === null ? null : (result.value?.points[hoverIndex.value] ?? null)));
function onPointer(event: PointerEvent) {
    const r = result.value;
    if (!r) return;
    const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
    const ratio = (((event.clientX - box.left) / box.width) * W - M.left) / (W - M.left - M.right);
    const x = r.points[0].x + ratio * (r.points[r.points.length - 1].x - r.points[0].x);
    hoverIndex.value = r.points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(r.points[best].x - x) ? i : best), 0);
}
</script>

<template>
    <div class="sc">
        <div class="sc-row">
            <span class="sc-muted">x 軸</span>
            <el-radio-group v-model="mode" size="small" aria-label="套裝比較 x 軸" @change="hoverIndex = null">
                <el-radio-button value="main">{{ model.axes[0].short }}</el-radio-button>
                <el-radio-button value="time">副本時間</el-radio-button>
            </el-radio-group>
            <span class="sc-muted">副本時間</span>
            <el-input-number v-model="minutes" :min="0.5" :max="FIGHT_MINUTES_MAX" :step="0.5" :precision="1" :value-on-clear="10" size="small" style="width: 110px" aria-label="副本時間（分鐘）" />
            <span class="sc-muted">分鐘</span>
        </div>
        <div class="sc-row">
            <el-checkbox v-model="pierce" size="small">啟動要害貫通</el-checkbox>
            <el-checkbox v-model="comboSet" size="small">連續攻擊套裝（機率 5% → 6%）</el-checkbox>
            <template v-if="model.transformation">
                <el-checkbox v-model="transforming" size="small" :disabled="!canTransform">變身</el-checkbox>
                <template v-if="transforming">
                    <el-input-number v-model="transformMinutes" :min="0.5" :max="FIGHT_MINUTES_MAX" :step="0.5" :precision="1" :value-on-clear="null" placeholder="全程" size="small" style="width: 110px" aria-label="變身時間（分鐘）" />
                    <span class="sc-muted">分鐘（開場變身一次，空白＝全程）</span>
                </template>
                <span v-else-if="!canTransform" class="sc-muted">這個種族沒有變身加成，或面板已計入髒髒大傷</span>
            </template>
        </div>

        <div v-if="!result" class="sc-muted">{{ model.emptyHint }}</div>
        <template v-else-if="plot">
            <div class="sc-summary" aria-live="polite">{{ summary }}</div>
            <svg :viewBox="`0 0 ${W} ${H}`" class="sc-chart" role="img" :aria-label="`三套套裝的總輸出增幅對${axisLabel}的曲線。${summary}`" @pointermove="onPointer" @pointerdown="onPointer" @pointerleave="hoverIndex = null">
                <g v-for="y in plot.yTicks" :key="`y${y}`">
                    <line class="sc-grid" :x1="M.left" :x2="W - M.right" :y1="plot.sy(y)" :y2="plot.sy(y)" />
                    <text :x="M.left - 4" :y="plot.sy(y) + 3" text-anchor="end">{{ y.toFixed(2) }}%</text>
                </g>
                <text v-for="x in plot.xTicks" :key="`x${x}`" :x="plot.sx(x)" :y="H - M.bottom + 14" text-anchor="middle">{{ fmtX(x) }}</text>
                <text :x="(M.left + W - M.right) / 2" :y="H - 4" text-anchor="middle">{{ axisLabel }}</text>
                <line class="sc-current" :x1="plot.sx(result.currentX)" :x2="plot.sx(result.currentX)" :y1="M.top" :y2="H - M.bottom" />
                <text :x="plot.sx(result.currentX) + 3" :y="M.top + 8">目前</text>
                <polyline v-for="(line, i) in plot.lines" :key="result.sets[i].id" class="sc-line" :class="`sc-line--${result.sets[i].id}`" :points="line" />
                <line v-if="hover" class="sc-current" :x1="plot.sx(hover.x)" :x2="plot.sx(hover.x)" :y1="M.top" :y2="H - M.bottom" />
            </svg>
            <div class="sc-legend">
                <span v-for="(s, i) in result.sets" :key="s.id">
                    <svg width="22" height="8" aria-hidden="true"><line class="sc-line" :class="`sc-line--${s.id}`" x1="0" y1="4" x2="22" y2="4" /></svg>
                    {{ s.label }}<b v-if="hover">　{{ fmtGain(hover.gains[i]) }}</b>
                </span>
                <span v-if="hover" class="sc-muted">{{ fmtX(hover.x) }}</span>
            </div>
            <div class="sc-muted">
                縱軸是比「沒穿套裝」多的總輸出，其他設定維持目前值，和目前穿哪套無關。日月假設開場沒有任何狀態，之後依設定的攻擊間隔觸發；副本越短，日蝕覆蓋率越低。{{ model.setNote ?? "只切換套裝本身，其他裝備效果（暴擊傷害套裝、整套暮光 +10% 等）都沿用目前設定，實際換裝會一起變動時請另外調整。" }}
            </div>
            <div v-if="pierce" class="sc-muted">要害貫通以開場發動計算：持續 3 分鐘，冷卻 10 分鐘後再發動；沒有生效的時間，有勾選狀態支援就改算狀態支援。</div>
        </template>
    </div>
</template>

<style scoped>
.sc {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 1rem;
    font-size: 0.83rem;
}
.sc-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}
.sc-muted {
    color: var(--color-text-muted, #9ca3af);
    font-size: 0.75rem;
}
.sc-summary {
    font-weight: 600;
}
.sc-chart {
    width: 100%;
    max-width: 560px;
    color: var(--color-text-secondary, #9ca3af);
    touch-action: pan-y;
}
.sc-chart text {
    fill: currentColor;
    font-size: 10px;
}
.sc-grid {
    stroke: currentColor;
    opacity: 0.18;
}
.sc-current {
    stroke: currentColor;
    stroke-dasharray: 2 3;
}
.sc-line {
    fill: none;
    stroke-width: 2;
}
/* 三條線用不同線型：不只靠顏色區分 */
.sc-line--twilight {
    stroke: #f59e0b;
}
.sc-line--sunMoon {
    stroke: #0ea5e9;
    stroke-dasharray: 7 4;
}
.sc-line--outdoor {
    stroke: #22c55e;
    stroke-dasharray: 2 3;
}
.sc-legend svg {
    display: inline-block;
    vertical-align: middle;
}
.sc-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
}
</style>
