/**
 * A／B 兩個提升項目的取捨：沿著「面板最大傷害」或「暴擊傷害%」變動，量兩者各自的總輸出增幅，找出交叉點。
 * 每個取樣點都完整重算總輸出，其他設定維持目前值。
 */
import { calculateAll, calculateTotalOutput, type ShieldKnightSettings } from "./shieldKnightCalculator";

export const TRADEOFF_STATS = [
    { id: "maxDamage", label: "大傷", unit: "", defaultAmount: 25 },
    { id: "criticalDamage", label: "暴擊傷害", unit: "%", defaultAmount: 5 },
    { id: "extraDamage", label: "額外傷害", unit: "%", defaultAmount: 1 },
    { id: "arcaneExtraDamage", label: "秘法額外傷害", unit: "%", defaultAmount: 1 },
    { id: "smash", label: "重擊細工", unit: " 級", defaultAmount: 1 },
    { id: "windmill", label: "風車細工", unit: " 級", defaultAmount: 1 },
    { id: "charge", label: "突擊細工", unit: " 級", defaultAmount: 1 },
] as const;

export type TradeoffStat = (typeof TRADEOFF_STATS)[number]["id"];
export type TradeoffAxis = "maxDamage" | "criticalDamage";

export interface TradeoffOption {
    stat: TradeoffStat;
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

function withStat(settings: ShieldKnightSettings, stat: TradeoffStat, amount: number): ShieldKnightSettings {
    switch (stat) {
        case "maxDamage":
            return { ...settings, panelMaxDamage: settings.panelMaxDamage + amount };
        case "smash":
        case "windmill":
        case "charge": {
            // 細工總等級是各部位加總，借武器欄位加上去（不受單一部位上限限制）
            const weapon = { ...settings.reforge.weapon, [stat]: settings.reforge.weapon[stat] + amount };
            return { ...settings, reforge: { ...settings.reforge, weapon } };
        }
        default:
            // 這三種能力和活動 buff 進同一個加總
            return { ...settings, eventBuffs: [...settings.eventBuffs, { stat, value: amount, active: true }] };
    }
}

/** 總輸出為 0（沒填面板或技能次數）時回傳 null */
export function calculateTradeoff(settings: ShieldKnightSettings, optionA: TradeoffOption, optionB: TradeoffOption, axis: TradeoffAxis): TradeoffResult | null {
    const total = (s: ShieldKnightSettings) => calculateTotalOutput(s, s.skillUsageCounts);
    if (settings.panelMaxDamage <= 0 || total(settings) <= 0) return null;

    const currentX = axis === "maxDamage" ? settings.panelMaxDamage : calculateAll(settings).criticalDamagePercent;
    const min = axis === "maxDamage" ? Math.max(100, Math.round(currentX * 0.4)) : Math.max(100, currentX - 200);
    const max = axis === "maxDamage" ? Math.round(currentX * 2) : currentX + 300;

    const sample = (x: number): TradeoffPoint => {
        const at = withStat(settings, axis, x - currentX);
        const base = total(at);
        const gain = (o: TradeoffOption) => (total(withStat(at, o.stat, o.amount)) / base - 1) * 100;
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
