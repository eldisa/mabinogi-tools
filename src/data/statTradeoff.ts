/**
 * A／B 兩個提升項目的取捨：沿著某一項（主要攻擊力或暴擊傷害%）變動，量兩者各自的總輸出增幅，找出交叉點。
 * 每個取樣點都完整重算總輸出，其他設定維持目前值。各計算器提供自己的 TradeoffModel。
 */
export interface TradeoffStatOption {
    readonly id: string;
    readonly label: string;
    readonly unit: string;
    readonly defaultAmount: number;
}

export interface TradeoffAxisOption<S> {
    /** 同時是 stats 裡某一項的 id：沿軸移動就是加那一項 */
    readonly id: string;
    readonly label: string;
    readonly short: string;
    readonly unit: string;
    /** scale：目前值的 0.4～2 倍；offset：目前值 −200～+300 */
    readonly range: "scale" | "offset";
    readonly current: (settings: S) => number;
}

export interface TradeoffModel<S> {
    readonly stats: readonly TradeoffStatOption[];
    readonly axes: readonly TradeoffAxisOption<S>[];
    readonly withStat: (settings: S, stat: string, amount: number) => S;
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

/** 總輸出為 0（沒填面板或技能次數）時回傳 null */
export function calculateTradeoff<S>(model: TradeoffModel<S>, settings: S, optionA: TradeoffOption, optionB: TradeoffOption, axisId: string): TradeoffResult | null {
    if (!model.ready(settings) || model.total(settings) <= 0) return null;
    const axis = model.axes.find((a) => a.id === axisId) ?? model.axes[0];

    const currentX = axis.current(settings);
    const min = axis.range === "scale" ? Math.max(100, Math.round(currentX * 0.4)) : Math.max(100, currentX - 200);
    const max = axis.range === "scale" ? Math.round(currentX * 2) : currentX + 300;

    const sample = (x: number): TradeoffPoint => {
        const at = model.withStat(settings, axis.id, x - currentX);
        const base = model.total(at);
        const gain = (o: TradeoffOption) => (model.total(model.withStat(at, o.stat, o.amount)) / base - 1) * 100;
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
