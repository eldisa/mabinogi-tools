/** 傷害計算機共用的數字格式 */
export const fmtInt = (n: number): string => Math.round(n).toLocaleString("zh-Hant");
/** 增幅比例轉百分比文字，0.01 → +1.000% */
export const fmtGain = (ratio: number, digits = 3): string => `${ratio >= 0 ? "+" : ""}${(ratio * 100).toFixed(digits)}%`;
