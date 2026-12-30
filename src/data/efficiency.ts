/** 傷害效益表的一列（四個傷害計算機共用） */
export interface EfficiencyRow {
    id: string;
    group: string;
    label: string;
    /** 依增幅排序時沒有分組標題，需要補上組別才看得懂的項目用這個名稱 */
    sortedLabel?: string;
    unit: string;
    /** 1 單位的總輸出增幅，0.01 = 1%；算不出來是 null */
    gain: number | null;
    /** 等同多少面板攻擊力（各職業的面板單位）；算不出來是 null */
    equivalent: number | null;
    note?: string;
}

/** 開關類項目的單位文字 */
export const EFFICIENCY_TOGGLE_UNIT = "開關";
