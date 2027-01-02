/** 傷害計算機共用的數字格式 */
export const fmtInt = (n: number): string => Math.round(n).toLocaleString("zh-Hant");
/** 最多兩位小數，不補 0 */
export const fmtRatio = (n: number): string => String(Math.round(n * 100) / 100);
/** 比例轉百分比文字，0.35 → 35% */
export const fmtPct = (ratio: number): string => `${fmtRatio(ratio * 100)}%`;
export const fmtMultiplier = (n: number): string => `×${n.toFixed(4)}`;
/** 增幅比例轉百分比文字，0.01 → +1.000% */
export const fmtGain = (ratio: number, digits = 3): string => `${ratio >= 0 ? "+" : ""}${(ratio * 100).toFixed(digits)}%`;
