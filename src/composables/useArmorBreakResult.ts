/** ProtectionBreakPanel 發出的結果；critDamagePercent 欄位名沿用，其實是暴擊時通用額外傷害（銳利目光） */
export interface ArmorBreakResult {
    protBeforePierce: number;
    pierceResist: number;
    damageTakenPercent: number;
    critDamagePercent: number;
    meleePercent: number;
}

const toCritExtra = (r: ArmorBreakResult): object => ({
    protBeforePierce: r.protBeforePierce,
    pierceResist: r.pierceResist,
    damageTakenPercent: r.damageTakenPercent,
    critExtraPercent: r.critDamagePercent,
});

/**
 * 傷害計算機共用：把破防面板的結果寫進 settings.armorBreak（是否套用由 armorBreak.enabled 決定）。
 * 讀取存檔會蓋掉 armorBreak，所以留一份面板最新結果，讀檔後呼叫 reapplyArmorBreak 套回去。
 */
export function useArmorBreakResult(settings: { armorBreak: object }, toFields = toCritExtra) {
    let latest: ArmorBreakResult | null = null;
    function onArmorBreakResult(r: ArmorBreakResult) {
        latest = r;
        Object.assign(settings.armorBreak, toFields(r));
    }
    return { onArmorBreakResult, reapplyArmorBreak: () => latest && onArmorBreakResult(latest) };
}
