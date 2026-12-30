/** 秘法額外傷害：各傷害計算機共用的欄位、公式、讀檔與說明（畫面見 components/ArcaneExtraFields.vue） */
export interface ArcaneExtraDamageState {
    /** 秘法覺醒等級 0~50（0 = 未覺醒） */
    awakeningLevel: number;
    /** 布里萊赫的硬幣 0.15~3% */
    brireheCoinPercent: number;
    /** 不完美的空想王冠光環 */
    imperfectCrownAuraActive: boolean;
    /** 穆利亞斯的遺物（月餅）接尾賦予，每個 +1% */
    muliasRelicCount: number;
    /** 其他合計 % */
    otherPercent: number;
}

export const ARCANE_EXTRA_LIMITS = { awakeningLevel: 50, brireheCoinPercent: 3, muliasRelicCount: 3, otherPercent: 300 } as const;
export const IMPERFECT_CROWN_PERCENT = 3;
export const ARCANE_EXTRA_DETAIL = "秘法額外傷害 = 秘法覺醒（每級 0.1%，最多 50 級）+ 布里萊赫的硬幣 + 不完美的空想王冠光環 3% + 穆利亞斯的遺物（月餅）接尾賦予（每個 1%，最多 3 個）+ 其他 + 活動 Buff，只有秘法技能吃，和通用額外相加。";

export const createArcaneExtraDamage = (): ArcaneExtraDamageState => ({
    awakeningLevel: 0,
    brireheCoinPercent: 0,
    imperfectCrownAuraActive: false,
    muliasRelicCount: 0,
    otherPercent: 0,
});

/** 秘法覺醒被動：每級 +0.1% */
export const arcaneAwakeningPercent = (level: number) => level / 10;

/** 秘法額外傷害 %（不含活動 Buff） */
export function calculateArcaneExtraDamagePercent(s: ArcaneExtraDamageState): number {
    return arcaneAwakeningPercent(s.awakeningLevel) + s.brireheCoinPercent + (s.imperfectCrownAuraActive ? IMPERFECT_CROWN_PERCENT : 0) + s.muliasRelicCount + s.otherPercent;
}

/** 從整份存檔讀出秘法額外傷害，數值限制在範圍內；煉金、魔法、人偶的舊存檔欄位名稱各不相同，在這裡換成共用格式 */
export function readArcaneExtraDamage(data: unknown): ArcaneExtraDamageState {
    type Fields = Record<string, unknown> | null | undefined;
    const d = (data ?? {}) as { arcaneExtraDamage?: Fields; awakeningLevel?: unknown; arcaneSources?: Fields; arcaneExtra?: Fields; extra?: Fields };
    const src: Fields = d.arcaneExtraDamage ?? {
        awakeningLevel: d.awakeningLevel,
        brireheCoinPercent: d.arcaneSources?.coin ?? d.arcaneExtra?.coinPercent,
        imperfectCrownAuraActive: d.arcaneSources?.crown ?? d.arcaneExtra?.crown,
        muliasRelicCount: d.arcaneSources?.mooncake ?? d.arcaneSources?.relicSuffix ?? d.arcaneExtra?.fragments,
        otherPercent: d.extra?.arcane,
    };
    const num = (key: keyof typeof ARCANE_EXTRA_LIMITS) => {
        const v = src[key];
        return typeof v === "number" && Number.isFinite(v) ? Math.min(ARCANE_EXTRA_LIMITS[key], Math.max(0, v)) : 0;
    };
    return {
        awakeningLevel: Math.round(num("awakeningLevel")),
        brireheCoinPercent: num("brireheCoinPercent"),
        imperfectCrownAuraActive: src.imperfectCrownAuraActive === true,
        muliasRelicCount: Math.round(num("muliasRelicCount")),
        otherPercent: num("otherPercent"),
    };
}
