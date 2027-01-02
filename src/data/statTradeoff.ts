import { SPECIAL_REFORM_STAGES } from "./combatBonus";
import type { HolyWaterStat, HolyWaterTotals } from "./holyWater";
import { EQUIP_SETS, type EquipSet } from "./mabinogiCombat";

/**
 * A／B 兩個提升項目的取捨：沿著某一項（主要攻擊力或暴擊傷害%）變動，量兩者各自的總輸出增幅，找出交叉點。
 * 每個取樣點都完整重算總輸出，其他設定維持目前值。各計算器提供自己的 TradeoffModel。
 */
export interface TradeoffStatOption {
    readonly id: string;
    readonly label: string;
    readonly unit: string;
    readonly defaultAmount: number;
    /** 擇一的套裝：沒有數值，選到時兩項都以「沒穿套裝」為基準比較 */
    readonly set?: EquipSet;
    /** 擇一的武器特殊改造：選到時兩項都以「沒有特殊改造」為基準比較 */
    readonly reform?: SpecialReform;
}

export interface SpecialReform {
    readonly kind: "R" | "S";
    readonly stage: number;
}

export interface TradeoffAxisOption<S> {
    /** 同時是 stats 裡某一項的 id：沿軸移動就是加那一項 */
    readonly id: string;
    readonly label: string;
    readonly short: string;
    readonly unit: string;
    /** scale：目前值的 0.4～2 倍；offset：目前值 −200～+300 */
    readonly range: "scale" | "offset";
    /** x 軸最低值（例如魔攻不能低於常數魔攻） */
    readonly floor?: number;
    readonly current: (settings: S) => number;
}

export interface TradeoffModel<S> {
    readonly stats: readonly TradeoffStatOption[];
    readonly axes: readonly TradeoffAxisOption<S>[];
    readonly withStat: (settings: S, stat: string, amount: number) => S;
    /** 換成指定套裝（暮光／日月／戶外擇一）；fightSeconds：日月只算這段時間的平均，沒給就用長期平均 */
    readonly withSet?: (settings: S, set: EquipSet, fightSeconds?: number) => S;
    /** 武器特殊改造：先拿掉目前的 R／S（含 S 已算在面板裡的攻擊力），再換成指定的；null = 沒有改造 */
    readonly reform: {
        readonly stages: (settings: S) => number[];
        readonly apply: (settings: S, reform: SpecialReform | null) => S;
        readonly note: string;
    };
    /** 聖水：stats 第 1 項是攻擊力、第 2 項是暴擊傷害；apply 會把目前已填的換成指定合計 */
    readonly holyWater: {
        readonly stats: readonly HolyWaterStat[];
        readonly current: (settings: S) => HolyWaterTotals;
        readonly apply: (settings: S, totals: HolyWaterTotals) => S;
        readonly note: string;
    };
    /** 變身；沒有變身加成資料的職業不填 */
    readonly transformation?: {
        /** 有變身加成、而且不是已經算在面板裡 */
        readonly available: (settings: S) => boolean;
        readonly active: (settings: S) => boolean;
        readonly apply: (settings: S, on: boolean) => S;
    };
    /** 套裝比較的配裝前提（圖下說明），沒給就用通用說明 */
    readonly setNote?: string;
    readonly total: (settings: S) => number;
    /** 主要數值已經填了（沒填時不畫圖） */
    readonly ready: (settings: S) => boolean;
    readonly emptyHint: string;
    readonly note: string;
}

export interface TradeoffOption {
    stat: string;
    amount: number;
}

export interface TradeoffPoint {
    x: number;
    /** 總輸出增幅% */
    a: number;
    b: number;
}

export interface TradeoffResult {
    /** 目前設定在 x 軸上的位置 */
    currentX: number;
    now: TradeoffPoint;
    points: TradeoffPoint[];
    /** 兩條線交叉的 x（由小到大） */
    crossovers: number[];
}

const SAMPLE_COUNT = 41;

/** 各計算器共用的套裝選項，接在 stats 最後（model 要有 withSet） */
export const SET_STATS: TradeoffStatOption[] = EQUIP_SETS.filter((o) => o.id !== "none").map((o) => ({ id: `set-${o.id}`, label: `${o.label}套裝`, unit: "", defaultAmount: 1, set: o.id }));

/** 有任一項是套裝時，以沒穿套裝為基準 */
export const comparesSet = <S>(model: TradeoffModel<S>, ...options: TradeoffOption[]) => options.some((o) => model.stats.find((s) => s.id === o.stat)?.set);

/** 特殊改造比較的選項（R1～8、S1～8） */
export const REFORM_STATS: TradeoffStatOption[] = (["R", "S"] as const).flatMap((kind) =>
    SPECIAL_REFORM_STAGES.map((stage) => ({ id: `reform-${kind}${stage}`, label: `特殊改造 ${kind}${stage}`, unit: "", defaultAmount: 1, reform: { kind, stage } })),
);
const optionOf = <S>(model: TradeoffModel<S>, o: TradeoffOption) => [...model.stats, ...REFORM_STATS].find((s) => s.id === o.stat);

/** 總輸出為 0（沒填面板或技能次數）時回傳 null */
export function calculateTradeoff<S>(model: TradeoffModel<S>, current: S, optionA: TradeoffOption, optionB: TradeoffOption, axisId: string): TradeoffResult | null {
    const withoutSet = model.withSet && comparesSet(model, optionA, optionB) ? model.withSet(current, "none") : current;
    const settings = [optionA, optionB].some((o) => optionOf(model, o)?.reform) ? model.reform.apply(withoutSet, null) : withoutSet;
    if (!model.ready(settings) || model.total(settings) <= 0) return null;
    const axis = model.axes.find((a) => a.id === axisId) ?? model.axes[0];

    const currentX = axis.current(settings);
    const min = Math.max(axis.floor ?? 100, axis.range === "scale" ? Math.round(currentX * 0.4) : currentX - 200);
    const max = axis.range === "scale" ? Math.round(currentX * 2) : currentX + 300;

    const sample = (x: number): TradeoffPoint => {
        const at = model.withStat(settings, axis.id, x - currentX);
        const base = model.total(at);
        const apply = (o: TradeoffOption) => {
            const { set, reform } = optionOf(model, o) ?? {};
            if (reform) return model.reform.apply(at, reform);
            return set && model.withSet ? model.withSet(at, set) : model.withStat(at, o.stat, o.amount);
        };
        const gain = (o: TradeoffOption) => (model.total(apply(o)) / base - 1) * 100;
        return { x, a: gain(optionA), b: gain(optionB) };
    };
    const points = Array.from({ length: SAMPLE_COUNT }, (_, i) => sample(min + ((max - min) * i) / (SAMPLE_COUNT - 1)));

    const crossovers: number[] = [];
    for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1].a - points[i - 1].b;
        const next = points[i].a - points[i].b;
        // 差距在浮點誤差內視為相同（同一種項目、同樣數值），不算交叉
        if (Math.abs(prev - next) < 1e-9 || prev > 0 === next > 0) continue;
        crossovers.push(points[i - 1].x + ((points[i].x - points[i - 1].x) * prev) / (prev - next));
    }
    return { currentX, now: sample(currentX), points, crossovers };
}

// ── 三套套裝比較 ──
export type SetCompareAxis = "main" | "time";
/** 副本時間軸的上限（分鐘） */
export const FIGHT_MINUTES_MAX = 20;

/** 要害貫通：開場發動，持續 3 分鐘，冷卻 10 分鐘 */
const VITAL_PIERCE_DURATION = 180;
const VITAL_PIERCE_COOLDOWN = 600;
/** 副本時間內要害貫通生效的時間比例 */
export const vitalPierceUptime = (seconds: number) =>
    (Math.floor(seconds / VITAL_PIERCE_COOLDOWN) * VITAL_PIERCE_DURATION + Math.min(seconds % VITAL_PIERCE_COOLDOWN, VITAL_PIERCE_DURATION)) / seconds;

/** 套裝比較要讀寫的戰鬥狀態，四個計算器的設定都有 */
export interface CombatState {
    finalIncreaseDamage: { fatalPierceActive: boolean; comboStrikeActive: boolean; comboStrikeChanceSetActive: boolean };
}
export interface SetCompareConditions {
    vitalPierce: boolean;
    /** 連續攻擊套裝（發動機率 5% → 6%） */
    comboSet: boolean;
    /** 開場變身持續幾分鐘：0 = 不變身，Infinity = 全程 */
    transformMinutes: number;
}

export interface SetCompareResult {
    sets: { id: EquipSet; label: string }[];
    currentX: number;
    /** 目前位置各套比「沒穿套裝」多的總輸出%（順序同 sets） */
    now: number[];
    points: { x: number; gains: number[] }[];
    /** 沿 x 軸最高的是哪一套（best = sets 的索引） */
    segments: { from: number; to: number; best: number }[];
}

/** main：主要攻擊力（axes[0]）從 300 到目前值的 2 倍（低攻擊力才看得到日月的分界），打 minutes 分鐘；time：主要攻擊力維持目前值，副本時間 0.5～20 分鐘 */
export function compareSets<S extends CombatState>(model: TradeoffModel<S>, current: S, axis: SetCompareAxis, minutes: number, conditions: SetCompareConditions): SetCompareResult | null {
    const final = current.finalIncreaseDamage;
    const withPierce = (s: S, on: boolean): S => ({ ...s, finalIncreaseDamage: { ...s.finalIncreaseDamage, fatalPierceActive: on } });
    const settings: S = {
        ...current,
        finalIncreaseDamage: { ...final, comboStrikeActive: final.comboStrikeActive || conditions.comboSet, comboStrikeChanceSetActive: conditions.comboSet },
    };
    const transformation = model.transformation?.available(settings) ? model.transformation : null;
    const { withSet } = model;
    if (!withSet || !model.ready(settings) || model.total(settings) <= 0) return null;
    const sets = EQUIP_SETS.filter((s) => s.id !== "none");
    const main = model.axes[0];
    const mainNow = main.current(settings);
    const gainsAt = (x: number) => {
        const at = axis === "main" ? model.withStat(settings, main.id, x - mainNow) : settings;
        const seconds = (axis === "main" ? minutes : x) * 60;
        // 要害貫通和變身都從開場開始：把整場分成「兩個都有／只有其一／都沒有」四段，各自重算再依時間平均
        const pierced = conditions.vitalPierce ? vitalPierceUptime(seconds) : 0;
        const transformSeconds = transformation ? Math.min(seconds, conditions.transformMinutes * 60) : 0;
        const transformed = transformSeconds / seconds;
        const both = conditions.vitalPierce && transformSeconds > 0 ? (vitalPierceUptime(transformSeconds) * transformSeconds) / seconds : 0;
        const phases = [
            { pierce: true, transform: true, share: both },
            { pierce: true, transform: false, share: pierced - both },
            { pierce: false, transform: true, share: transformed - both },
            { pierce: false, transform: false, share: 1 - pierced - transformed + both },
        ].filter((p) => p.share > 1e-9);
        const total = (state: S) =>
            phases.reduce((sum, p) => {
                const at = withPierce(state, p.pierce);
                return sum + p.share * model.total(transformation ? transformation.apply(at, p.transform) : at);
            }, 0);
        const base = total(withSet(at, "none"));
        return sets.map((s) => (total(withSet(at, s.id, seconds)) / base - 1) * 100);
    };
    const currentX = axis === "main" ? mainNow : minutes;
    const min = axis === "main" ? Math.max(main.floor ?? 0, Math.min(300, Math.round(mainNow * 0.4))) : 0.5;
    const max = axis === "main" ? Math.round(mainNow * 2) : FIGHT_MINUTES_MAX;
    const points = Array.from({ length: SAMPLE_COUNT - 1 }, (_, i) => min + ((max - min) * i) / (SAMPLE_COUNT - 2)).map((x) => ({ x, gains: gainsAt(x) }));

    const segments: SetCompareResult["segments"] = [];
    points.forEach((p, i) => {
        const last = segments[segments.length - 1];
        const best = p.gains.indexOf(Math.max(...p.gains));
        // 差距在顯示精度內視為相同，不換最高的套裝
        if (last && (best === last.best || p.gains[best] - p.gains[last.best] < 0.005)) {
            last.to = p.x;
            return;
        }
        let from = p.x;
        if (last) {
            const prev = points[i - 1];
            const before = Math.max(0, prev.gains[last.best] - prev.gains[best]);
            const after = p.gains[best] - p.gains[last.best];
            from = prev.x + ((p.x - prev.x) * before) / (before + after);
            last.to = from;
        }
        segments.push({ from, to: p.x, best });
    });
    return { sets, currentX, now: gainsAt(currentX), points, segments };
}
