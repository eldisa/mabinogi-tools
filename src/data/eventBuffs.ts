/** 活動 Buff：每次活動給的項目和數值不同，由使用者自行新增（各計算器共用，能力清單各自定義） */
export interface EventBuff<S extends string = string> {
    stat: S;
    value: number;
    active: boolean;
}

export interface EventBuffStatOption {
    readonly id: string;
    readonly label: string;
    readonly unit: string;
}

/** 同一種能力的多筆相加 */
export function sumEventBuffs<S extends string>(buffs: EventBuff<S>[], stat: S): number {
    return buffs.reduce((sum, b) => sum + (b.active && b.stat === stat && Number.isFinite(b.value) ? b.value : 0), 0);
}

/** 讀檔／匯入用：只收認得的項目與有限數值 */
export function sanitizeEventBuffs<S extends string>(raw: unknown, stats: readonly { readonly id: S }[]): EventBuff<S>[] {
    return (Array.isArray(raw) ? (raw as Partial<EventBuff<S>>[]) : [])
        .filter((b) => stats.some((s) => s.id === b?.stat) && Number.isFinite(b.value))
        .map((b) => ({ stat: b.stat as S, value: b.value as number, active: b.active !== false }));
}
