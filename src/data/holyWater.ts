import type { TradeoffModel } from "./statTradeoff";

/** 聖水部位數 */
export const HOLY_WATER_SLOT_COUNT = 8;

export interface HolyWaterStat {
    readonly id: string;
    readonly label: string;
    readonly unit: string;
    /** 每格上限 */
    readonly max: number;
}

/** 各能力的合計數值；沒列的就是 0 */
export type HolyWaterTotals = Record<string, number>;

export interface HolyWaterSetup {
    /** 各能力用幾格，順序同 stats */
    slots: number[];
    /** 比「完全沒有聖水」多的總輸出，0.01 = 1% */
    gain: number;
}

export interface HolyWaterCompareResult {
    /** 目前已填的聖水 */
    current: { totals: HolyWaterTotals; gain: number };
    /** 8 格全部用同一種 */
    single: HolyWaterSetup[];
    /** 第 2 項（暴擊傷害）用 0～8 格，其餘用第 1 項（攻擊力） */
    mix: HolyWaterSetup[];
    /** 所有搭配中最高的；同樣高時取先找到的 */
    best: HolyWaterSetup;
}

/** 把 total 格分給 kinds 種能力的所有分法 */
function distributions(kinds: number, total: number): number[][] {
    if (kinds === 1) return [[total]];
    return Array.from({ length: total + 1 }, (_, i) => total - i).flatMap((n) => distributions(kinds - 1, total - n).map((rest) => [n, ...rest]));
}

/** 先扣掉目前已填的聖水，再把每種搭配整組套上去重算總輸出（門檻、上限都照實計入） */
export function compareHolyWater<S>(model: TradeoffModel<S>, settings: S, perSlot: HolyWaterTotals): HolyWaterCompareResult | null {
    const { stats, current, apply } = model.holyWater;
    if (!model.ready(settings)) return null;
    const base = model.total(apply(settings, {}));
    if (base <= 0) return null;
    const gainOf = (totals: HolyWaterTotals) => model.total(apply(settings, totals)) / base - 1;
    const setup = (slots: number[]): HolyWaterSetup => ({ slots, gain: gainOf(Object.fromEntries(stats.map((s, i) => [s.id, slots[i] * (perSlot[s.id] ?? 0)]))) });

    const all = distributions(stats.length, HOLY_WATER_SLOT_COUNT).map(setup);
    const totals = current(settings);
    return {
        current: { totals, gain: gainOf(totals) },
        single: stats.map((_, i) => all.find((x) => x.slots[i] === HOLY_WATER_SLOT_COUNT)!),
        mix: all.filter((x) => x.slots[0] + x.slots[1] === HOLY_WATER_SLOT_COUNT).sort((a, b) => a.slots[1] - b.slots[1]),
        best: all.reduce((a, b) => (b.gain > a.gain + 1e-9 ? b : a)),
    };
}
