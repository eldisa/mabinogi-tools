// 連續技卡片（傷害計算機共用）：6 格各指定一個技能，照順序施放時吃該格的加成。加成怎麼乘由各計算機自己處理
export interface ComboCardSkillOption<S extends string = string> {
    id: S;
    label: string;
}
export interface ComboCardSlot<S extends string = string> {
    skill: S | "none";
    percent: number;
}
/** 一鍵套用的技能排列（不足 6 格就重複） */
export interface ComboCardLayout<S extends string = string> {
    label: string;
    skills: readonly (S | "none")[];
}

/** 第 1~6 格的滿值 %（每張卡的數值會浮動） */
export const COMBO_CARD_FULL_PERCENTS: readonly number[] = [0, 10, 22, 37, 57, 87];
export const COMBO_CARD_MAX_PERCENT = 100;

/** 6 格都是同一個技能的滿值卡 */
export function createComboCard<S extends string>(skill: S | "none" = "none"): ComboCardSlot<S>[] {
    return COMBO_CARD_FULL_PERCENTS.map((percent) => ({ skill, percent }));
}

/** 單獨施放某技能的平均加成 %：只算它自己的格子。有給次數時從第一格開始輪流分配，不足一輪就少算後面的格子 */
export function comboCardAverage<S extends string>(slots: readonly ComboCardSlot<S>[], skill: S, count = 0): number {
    const own = slots.filter((x) => x.skill === skill);
    if (!own.length) return 0;
    const casts = count > 0 ? count : own.length;
    const rounds = Math.floor(casts / own.length);
    return own.reduce((sum, x, i) => sum + x.percent * (rounds + (i < casts % own.length ? 1 : 0)), 0) / casts;
}

/** 讀檔用：逐格檢查，不認得的技能當「無」、數值不合法用滿值；存檔沒有 6 格資料時回傳 null，由各計算機轉換舊格式 */
export function readComboCardSlots<S extends string>(saved: unknown, skills: readonly ComboCardSkillOption<S>[]): ComboCardSlot<S>[] | null {
    if (!Array.isArray(saved)) return null;
    return COMBO_CARD_FULL_PERCENTS.map((full, i) => {
        const percent = saved[i]?.percent;
        return {
            skill: skills.find((o) => o.id === saved[i]?.skill)?.id ?? "none",
            percent: Number.isFinite(percent) ? Math.min(COMBO_CARD_MAX_PERCENT, Math.max(0, percent)) : full,
        };
    });
}
