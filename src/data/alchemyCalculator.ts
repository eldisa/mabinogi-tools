import { COMBO_CARD_MAX_PERCENT, comboCardAverage, createComboCard, readComboCardSlots, type ComboCardSlot } from "./comboCard";
import { EFFICIENCY_TOGGLE_UNIT, type EfficiencyRow } from "./efficiency";
import { armorBreakEffect, createArmorBreak, sharpWithVitalPierce, SHARP_LEVEL_MAX, type ArmorBreakState } from "../utils/protectionCompare";
import { ARCANE_EXTRA_LIMITS, calculateArcaneExtraDamagePercent, createArcaneExtraDamage, readArcaneExtraDamage, type ArcaneExtraDamageState } from "./arcaneExtra";
import { COMBAT_BONUS_LIMITS, createCombatBonuses, critDamagePercent, critRatePercent, fatalPiercePercent, finalIncreaseMultiplier, generalExtraPercent, getEquipSet, readCombatBonuses, calculateTalentExtraDamagePercent, withEquipSet, SPECIAL_REFORM_STAGE_COUNT, SPECIAL_REFORM_STAGES, specialReformRCrit, specialReformSExtra, type CombatBonuses } from "./combatBonus";
import { sanitizeEventBuffs, sumEventBuffs, type EventBuff } from "./eventBuffs";
import { SET_STATS, type TradeoffModel } from "./statTradeoff";
import { calculateFinalMaxDamage, EQUIP_SETS } from "./mabinogiCombat";

/**
 * 鍊金術傷害計算器（2026-10-23～25 實測＋韓服計算器對照，見 docs/alchemy-calculator-notes.md、damage-formula-common.md）
 *
 * 才能技能 = 鍊金術傷害 × (技能倍率 + 鑑定) × 集氣 × 精通區 × 套裝 × (1 + 武器額外) × (1 + 通用額外 + 才能額外)
 *   精通區 = (1 + (精通效率 10% + 細工) ÷ 2) × 鋼瓶；鋼瓶獨立乘算（2026-10-25 實測）
 * 秘法技能 = [才能部分 × (1+才能額外) × 黑暗聚能 + 4 屬性平均 × 秘法倍率 × 遺物] × 元素組合 × (1 + 武器額外) × (1 + 通用額外 + 秘法額外)
 *   召喚噩夢例外：(火焰噴射 5 集氣 + 4 屬性平均) × 額外傷害值倍率（2026-10-24 實測）
 *   元素組合 = 1 + 結晶效果 × (1 + 藥草 + 效率)；秘法部分沒有平均加成、不吃精通區與黑暗聚能（2026-10-28 三套裝備實測）
 *   化學狂歡、召喚噩夢消耗能量，用扣掉「屬性能量加成」的面板（2026-10-29 實測）
 * 暴擊 = 本次傷害 + 最大傷害 × (150% + 暴擊傷害加成)，這裡一律以最大傷害計算
 */

export type CritMode = "noCrit" | "crit" | "expected";
export type Element = "fire" | "water" | "wind" | "earth";
export type ArcaneId = "spiral" | "chemical" | "nightmare";
/** 秘法技能借用的才能部分怎麼扣保護：參考（韓服計算器）／兩次減傷／雙倍銳利（聖盾、魔法計算器） */
export type ProtectionMode = "reference" | "twice" | "doublePierce";

export const ELEMENTS: Element[] = ["fire", "water", "wind", "earth"];
export const ELEMENT_LABELS: Record<Element, string> = { fire: "火", water: "水", wind: "風", earth: "土" };

/** 精通效率細工每級：說明的 0.5%（土 0.2%）÷ 2，火／水／土實測 */
export const MASTERY_REFORGE_STEP: Record<Element, number> = { fire: 0.0025, water: 0.0025, wind: 0.0025, earth: 0.001 };
export const MASTERY_REFORGE_MAX = 25;

/** 精通區 = (1 + (精通效率 10% + 細工) ÷ 2) × 鋼瓶，國服 (1 + F/2) 寫法（2026-10-25 實測） */
export const MASTERY_BASE = 1.05;

/** 鋼瓶：獨立乘算，只限說明有「使用對應屬性的鋼瓶時增加 30%」的技能（水炮、火焰噴射、高壓火爆） */
export const CYLINDER_OPTIONS = [
    { value: 0, label: "一般鋼瓶／塔座鋼瓶（×1.00）" },
    { value: 9, label: "劇場產屬性鋼瓶（×1.09，未實測）" },
    { value: 18, label: "商店進階屬性鋼瓶（×1.18，未實測）" },
    { value: 30, label: "四屬性鋼瓶（×1.30）" },
];

/** 最大傷害細工上限 33 = 手套 25 + 飾品 4 × 2 */
export const REFORGE_FIELDS = [
    { key: "waterCannon", label: "水炮最大傷害", perLevel: "倍率 +0.6%", max: 33 },
    { key: "flamer", label: "火焰噴射最大傷害", perLevel: "倍率 +0.3%", max: 33 },
    { key: "flamerDuration", label: "火焰噴射持續時間", perLevel: "+0.2 段", max: 20 },
    { key: "heatBuster", label: "高壓火爆最大傷害", perLevel: "倍率 +1%", max: 33 },
    { key: "rain", label: "造雨水炮傷害", perLevel: "造雨 +5%", max: 25 },
] as const;
export type ReforgeKey = (typeof REFORGE_FIELDS)[number]["key"];

/**
 * 符文（歐甘）詞條：每級數值 = offset + step × 等級，滿級值同台服 ogham.ts。特殊詞條（秘法）只能放特殊符文。
 * 才能詞條和細工同區，直接加進技能倍率；秘法詞條加在每顆結晶的效果上（地裂螺旋 2026-12-31 實測，化學狂歡、召喚噩夢類推）。
 * 火／水／風／土屬性鍊金術傷害詞條（各自只加該屬性，滿級 +10）已含在面板，不放進選單，只在傷害效益列出價值。
 */
export const OGHAM_OPTIONS = [
    { id: "spiral", label: "地裂螺旋（水鍊金術效果）最終傷害倍率增加", offset: 0, step: 0.1, maxLevel: 10, special: true },
    { id: "chemical", label: "化學狂歡（火鍊金術效果）主要目標最終傷害倍率增加", offset: 0, step: 0.02, maxLevel: 10, special: true },
    { id: "nightmare", label: "召喚噩夢（土鍊金術效果）最終傷害倍率增加", offset: 0, step: 0.02, maxLevel: 10, special: true },
    { id: "heatBuster", label: "高壓火爆 最大傷害倍率增加", offset: 1, step: 0.2, maxLevel: 20, special: false },
    { id: "waterCannon", label: "水炮 最大傷害倍率增加", offset: 0, step: 0.1, maxLevel: 20, special: false },
    { id: "flamer", label: "火焰噴射 最大傷害倍率增加", offset: 0, step: 0.1, maxLevel: 20, special: false },
] as const;
export type OghamOptionId = (typeof OGHAM_OPTIONS)[number]["id"];
export interface OghamSlot {
    type: "none" | "normal" | "special";
    options: { id: OghamOptionId | "none"; level: number }[];
}
export const OGHAM_SLOT_COUNT = 5;
export const OGHAM_OPTIONS_PER_SLOT = 3;
/** 組合要 1 顆特殊 + 2 顆普通符文，所以有組合時特殊符文最多 3 顆 */
export const oghamSpecialLimit = (combo: OghamComboId) => (combo === "none" ? OGHAM_SLOT_COUNT : 3);
export const oghamOptionValue = (id: OghamOptionId, level: number) => {
    const o = OGHAM_OPTIONS.find((x) => x.id === id)!;
    return Math.round((o.offset + o.step * level) * 100) / 100;
};

/** 整理符文欄位：補滿 5 顆 × 3 詞條、清掉不合規的詞條（重複、普通符文放特殊詞條），特殊符文超過上限時從後面降為普通（keep 那顆保留） */
export function normalizeOghamSlots(raw: unknown, combo: OghamComboId, keep = -1): OghamSlot[] {
    const src = Array.isArray(raw) ? (raw as Partial<OghamSlot>[]) : [];
    const types = Array.from({ length: OGHAM_SLOT_COUNT }, (_, i): OghamSlot["type"] => {
        const type = src[i]?.type;
        return type === "none" || type === "normal" || type === "special" ? type : i < 3 ? "special" : "normal";
    });
    let excess = types.filter((t) => t === "special").length - oghamSpecialLimit(combo);
    for (let i = types.length - 1; i >= 0 && excess > 0; i--) {
        if (i === keep || types[i] !== "special") continue;
        types[i] = "normal";
        excess--;
    }
    return types.map((type, i) => {
        const used = new Set<string>();
        const options = src[i]?.options;
        return {
            type,
            options: Array.from({ length: OGHAM_OPTIONS_PER_SLOT }, (_, row) => {
                const opt = Array.isArray(options) ? options[row] : undefined;
                const def = OGHAM_OPTIONS.find((o) => o.id === opt?.id);
                if (!opt || !def || type === "none" || (def.special && type !== "special") || used.has(def.id)) return { id: "none" as const, level: 1 };
                used.add(def.id);
                return { id: def.id, level: Number.isFinite(opt.level) ? Math.min(def.maxLevel, Math.max(1, Math.round(opt.level))) : 1 };
            }),
        };
    });
}

/** 各詞條加總（%）；沒開符文版本時全部為 0 */
export function calculateOghamTotals(s: AlchemySettings): Record<OghamOptionId, number> {
    const totals = Object.fromEntries(OGHAM_OPTIONS.map((o) => [o.id, 0])) as Record<OghamOptionId, number>;
    if (!s.oghamEnabled) return totals;
    for (const slot of s.oghamSlots) for (const opt of slot.options) if (opt.id !== "none") totals[opt.id] += oghamOptionValue(opt.id, opt.level);
    for (const o of OGHAM_OPTIONS) totals[o.id] += s.oghamProbe?.[o.id] ?? 0;
    return totals;
}

/** 舊存檔填的是各詞條 % 合計：換成最少條數的詞條放進欄位 */
function legacyOghamSlots(percents: Partial<Record<OghamOptionId, unknown>>, combo: OghamComboId): OghamSlot[] {
    const slots = normalizeOghamSlots(Array.from({ length: OGHAM_SLOT_COUNT }, () => ({ type: "special" })), combo);
    for (const o of OGHAM_OPTIONS) {
        let rest = Number(percents[o.id]) || 0;
        for (const slot of slots) {
            const free = slot.options.find((x) => x.id === "none");
            if (rest < o.step / 2) break;
            if (!free || (o.special && slot.type !== "special")) continue;
            free.id = o.id;
            free.level = Math.min(o.maxLevel, Math.max(1, Math.round((rest - o.offset) / o.step)));
            rest -= oghamOptionValue(o.id, free.level);
        }
    }
    return slots;
}

/** 瑪奇魔法陣：和細工同區，每級加進技能倍率的 %（火焰噴射的魔法陣只加攻擊角度，不影響傷害） */
export const MAGIC_CIRCLE_FIELDS = [
    { key: "waterCannon", label: "水炮", perLevel: 0.9 },
    { key: "heatBuster", label: "高壓火爆", perLevel: 1 },
] as const;
export type MagicCircleKey = (typeof MAGIC_CIRCLE_FIELDS)[number]["key"];
export const MAGIC_CIRCLE_MAX_LEVEL = 10;

/** 符文組合「地裂螺旋：凝聚」5～9 級：地裂整發 × (base + perImpact × 衝擊次數)，次數 1～5、常態 5（台服玩家實測，使用者 2026-12-25 提供） */
export const SPIRAL_CONDENSE: Record<number, { base: number; perImpact: number }> = {
    5: { base: 1, perImpact: 0.38 },
    6: { base: 1.05, perImpact: 0.41 },
    7: { base: 1.1, perImpact: 0.44 },
    8: { base: 1.15, perImpact: 0.47 },
    9: { base: 1.2, perImpact: 0.5 },
};
export const SPIRAL_CONDENSE_MAX_IMPACTS = 5;
export function spiralCondenseMultiplier(s: AlchemySettings): number {
    const c = s.oghamEnabled && s.oghamCombo.id === "condense" ? SPIRAL_CONDENSE[s.oghamCombo.level] : undefined;
    return c ? c.base + c.perImpact * Math.min(Math.max(Math.round(s.oghamCombo.impacts), 1), SPIRAL_CONDENSE_MAX_IMPACTS) : 1;
}

/** 符文組合「化學狂歡：爆燃」5～9 級：後續爆炸合併成 1 段，倍率 = 50%（基礎 30% + 同步 20%）+ 此值，再 ×(能量 + 1)（倍率為台服玩家實測，能量比例由使用者 2026-12-25 決定） */
export const CHEMICAL_BLAZE: Record<number, number> = { 5: 1.1, 6: 1.2, 7: 1.3, 8: 1.4, 9: 1.5 };
export const chemicalBlazeBonus = (s: AlchemySettings) => (s.oghamEnabled && s.oghamCombo.id === "blaze" ? (CHEMICAL_BLAZE[s.oghamCombo.level] ?? 0) : 0);

/** 符文組合：5 格只放得下一組 */
export const OGHAM_COMBOS = [
    { id: "none", label: "無" },
    { id: "condense", label: "地裂螺旋：凝聚" },
    { id: "blaze", label: "化學狂歡：爆燃" },
] as const;
export type OghamComboId = (typeof OGHAM_COMBOS)[number]["id"];
export const OGHAM_COMBO_LEVELS = [5, 6, 7, 8, 9];

/**
 * 元素組合：每個結晶的最終傷害（地裂螺旋 水 20%、化學狂歡 火 3.75%（主目標，第一次與後續爆炸都吃）、召喚噩夢 土 5%）
 */
export const COMBO_META: Record<ArcaneId, { element: Element; perCrystal: number; effect: string; herb: string }> = {
    spiral: { element: "water", perCrystal: 0.2, effect: "水鍊金術效果：技能最終傷害", herb: "魔力藥草" },
    chemical: { element: "fire", perCrystal: 0.0375, effect: "火鍊金術效果：主目標最終傷害", herb: "生命藥草" },
    nightmare: { element: "earth", perCrystal: 0.05, effect: "土鍊金術效果：技能最終傷害", herb: "基礎藥草" },
};
export const COMBO_MAX_CRYSTALS = 4;

/** 遺物 0~10 級。地裂螺旋、化學狂歡：秘法部分 ×(1 + 說明數字 ÷ 10)，即每級 2%／3%（地裂 1、10 級，化學 3、5 級實測）；召喚噩夢：4 能量倍率 +5%／級 */
export const RELIC_MAX_LEVEL = 10;
export const RELIC_ARCANE_STEP: Record<"spiral" | "chemical", number> = { spiral: 0.02, chemical: 0.03 };
/** 遺物說明原文（台服），數字 = 每級 × 等級 */
export const RELIC_DESC: Record<ArcaneId, (lv: number) => string> = {
    spiral: (lv) => `地裂螺旋傷害增加 ${lv * 20}%（上限 200%）`,
    chemical: (lv) => `化學狂歡傷害增加 ${lv * 30}%（上限 300%）`,
    nightmare: (lv) => `召喚噩夢消耗 4 個屬性能量，額外傷害值倍率增加 ${lv * 5}%（最大 50%）`,
};

/** 召喚噩夢：消耗屬性能量 0~4 個的額外傷害值倍率（不累加；0、1、4 能量實測，2、3 照參考） */
export const NIGHTMARE_RATIOS = [2, 2, 2.5, 3.3, 4.8];

/** 化學狂歡後續爆炸：段數 = 消耗能量 + 1（0～4），每段 = (高壓火爆部分 + 平均 × 900% × 50% × 遺物) × 元素組合（每次施放各段同值） */
export const CHEMICAL_FOLLOW_UP_AVG_RATIO = 0.5;

/** 鍊金常數攻擊力（不吃藥水係數與 buff%）：4 屬性鍊金術傷害 +200、精靈武器 4 屬 +30、一代宗師戰鬥鍊金術師 火 20／水 15／風 30／土 30（屬性共鳴面板實測吻合） */
export const ARCANE_PASSIVE_CONSTANT = 200;
export const SPIRIT_WEAPON_ALCH_CONSTANT = 30;
export const RESONANCE_RATE = 1.03;
export const GRANDMASTER_CONSTANT: Record<Element, number> = { fire: 20, water: 15, wind: 30, earth: 30 };
/** 臨時鍊金術傷害：寵物倉鼠 +40 */
export const HAMSTER_ALCH_DAMAGE = 40;
/** 武器額外傷害常見值（主手／副手各自選，或自訂） */
export const WEAPON_EXTRA_OPTIONS = [56, 42, 28, 14];
/** 火焰噴射固定 5 集氣 */
export const FLAMER_CHARGE = 5;

export const SKILL_META = [
    { id: "waterCannon", label: "水炮（5 集氣）", imageId: 35004, arcane: false },
    { id: "flamer", label: "火焰噴射（整段）", imageId: 35008, arcane: false },
    { id: "heatBuster", label: "高壓火爆（壓力 100%）", imageId: 35014, arcane: false },
    { id: "spiral", label: "地裂螺旋", imageId: 59145, arcane: true },
    { id: "chemical", label: "化學狂歡", imageId: 59144, arcane: true },
    { id: "nightmare", label: "召喚噩夢", imageId: 59143, arcane: true },
] as const;
export type SkillId = (typeof SKILL_META)[number]["id"];

/** 技能使用次數樣本：使用者實戰紀錄（2027-01-02）；沒列的技能為 0 */
export const USAGE_SAMPLES: { id: string; label: string; counts: Partial<Record<SkillId, number>> }[] = [
    { id: "battle", label: "鍊金（實戰）", counts: { waterCannon: 38, spiral: 15, chemical: 6, nightmare: 1 } },
];

interface ComboSettings {
    crystals: number;
    elementHerb: boolean; // 屬性藥草 +10%
    mandrake: boolean; // 曼德拉草 +5%
}


export const ALCHEMY_EVENT_BUFF_STATS = [
    { id: "alchDamage", label: "鍊金術傷害", unit: "" },
    { id: "criticalDamage", label: "暴擊傷害", unit: "%" },
    { id: "criticalRate", label: "暴擊率上限", unit: "%" },
    { id: "extraDamage", label: "額外傷害", unit: "%" },
    { id: "talentExtraDamage", label: "才能額外傷害", unit: "%" },
    { id: "arcaneExtraDamage", label: "秘法額外傷害", unit: "%" },
    { id: "finalDamage", label: "最終傷害（獨立乘算）", unit: "%" },
] as const;
export type AlchemyEventBuffStat = (typeof ALCHEMY_EVENT_BUFF_STATS)[number]["id"];

/** 第二稱號：四屬性鍊金術傷害已在面板、額外傷害由使用者填進通用額外，這裡只列要另外計算的水炮最大傷害 %（和水炮細工同區） */
export const SECONDARY_TITLE_OPTIONS = [
    { id: "none", label: "無", waterCannon: 0 },
    { id: "tasha", label: "塔莎（禁忌煉金士：水炮最大傷害 +3%）", waterCannon: 3 },
] as const;
export type SecondaryTitleId = (typeof SECONDARY_TITLE_OPTIONS)[number]["id"];

export interface AlchemySettings extends CombatBonuses {
    eventBuffs: EventBuff<AlchemyEventBuffStat>[];
    alchDamage: Record<Element, number>; // 角色資訊的鍊金術傷害
    tempAlch: { included: boolean; hamster: boolean; banquet: number }; // 臨時四屬性鍊金術傷害：寵物倉鼠 +40、辦桌（活動走 eventBuffs）；included = 面板已計入
    energyBonus: number; // 屬性能量累積觸發的四屬性提升（面板含此值）；化學狂歡、召喚噩夢消耗能量後扣掉
    // 鍊金術傷害 buff：面板填沒開這些 buff 的數值，依「(基礎 × 係數 + 常數) × Π(1 + buff% × 係數)」換算
    holyWaterAlchDamage: number; // 面板鍊金術傷害裡有多少來自聖水（只用在聖水比較，不影響傷害）
    specialReformSAlchDamage: number; // 特殊改造 S 附帶的鍊金術傷害（已含在面板，只用在 R／S 比較）
    weaponSpecialReformSStage: number; // 鋼瓶特殊改造 S（R 在 criticalDamage），只能擇一，兩者都有時以 S 為準
    attackBuff: { battlefieldPercent: number; statusSupport: boolean; strengthGather: boolean; potion: boolean; arcanePassive: boolean; grandmaster: boolean };
    resonance: boolean; // 屬性共鳴：攻擊係數 ×1.03（buff% 也吃），且有完整造雨加成
    secondaryTitle: SecondaryTitleId;
    catalyst: boolean; // 觸媒效應（4 火＋全藥草）：通用額外 + 8% × (1 + 15% + 火效率) + floor(平均 ÷ 500)%
    cylinderPercent: number;
    masteryReforge: Record<Element, number>;
    reforge: Record<ReforgeKey, number>;
    oghamEnabled: boolean; // 符文版本：關閉時詞條與組合都不計
    oghamSlots: OghamSlot[];
    oghamProbe?: Partial<Record<OghamOptionId, number>>; // 只給傷害效益試算用的額外詞條 %，不存檔
    magicCircles: Record<MagicCircleKey, number>; // 瑪奇魔法陣等級 0~10，0 = 沒有
    oghamCombo: { id: OghamComboId; level: number; impacts: number }; // 符文組合、等級 5~9、凝聚的衝擊次數 1~5
    heatBusterWeaponPercent: number; // 聚能 S50「高壓火爆傷害 +300%」
    darkCondensation: number; // 黑暗聚能等級 0～50，每級「鍊金術才能技能傷害增加」+0.12%，獨立乘算
    sets: { waterCannon: boolean; flamer: boolean }; // 克萊希達套裝 +15%
    comboCardSlots: ComboCardSlot<ComboCardSkill>[]; // 連續技能傷害卡，用平均加成獨立乘算
    nightmareEnergy: number; // 召喚噩夢消耗的屬性能量 0~4
    chemicalEnergy: number; // 化學狂歡消耗的屬性能量 0~4
    rain: boolean;
    elementWave: boolean; // 元素波動：高壓火爆 +25%（化學狂歡不吃）
    combo: Record<ArcaneId, ComboSettings>;
    relic: Record<ArcaneId, number>;
    // 武器額外 = 主手 + 副手；talent／arcane 為下列來源以外的其他值
    extra: { weaponMain: number; weaponOff: number };
    arcaneExtraDamage: ArcaneExtraDamageState;
    protectionMode: ProtectionMode;
    pierceLevel: number;
    armorBreak: ArmorBreakState;
    usage: Record<SkillId, number>;
}

const defaultCombo = (): ComboSettings => ({ crystals: 4, elementHerb: true, mandrake: true });

export function createDefaultSettings(): AlchemySettings {
    return {
        alchDamage: { fire: 2000, water: 2000, wind: 2000, earth: 2000 },
        eventBuffs: [],
        tempAlch: { included: false, hamster: false, banquet: 0 },
        energyBonus: 0,
        holyWaterAlchDamage: 0,
        specialReformSAlchDamage: 33,
        weaponSpecialReformSStage: 0,
        attackBuff: { battlefieldPercent: 80, statusSupport: true, strengthGather: false, potion: true, arcanePassive: true, grandmaster: true },
        resonance: true,
        catalyst: true,
        cylinderPercent: 30,
        masteryReforge: { fire: 20, water: 20, wind: 0, earth: 0 },
        reforge: { waterCannon: 20, flamer: 0, flamerDuration: 15, heatBuster: 20, rain: 20 },
        oghamEnabled: true,
        oghamSlots: normalizeOghamSlots(null, "none"),
        magicCircles: { waterCannon: 0, heatBuster: 0 },
        oghamCombo: { id: "none", level: 9, impacts: SPIRAL_CONDENSE_MAX_IMPACTS },
        heatBusterWeaponPercent: 300,
        darkCondensation: 30,
        sets: { waterCannon: true, flamer: true },
        comboCardSlots: createComboCard(),
        nightmareEnergy: 4,
        chemicalEnergy: 4,
        rain: true,
        elementWave: true,
        combo: { spiral: defaultCombo(), chemical: defaultCombo(), nightmare: defaultCombo() },
        relic: { spiral: 0, chemical: 0, nightmare: 0 },
        ...createCombatBonuses(),
        secondaryTitle: "none",
        extra: { weaponMain: 56, weaponOff: 56 },
        arcaneExtraDamage: createArcaneExtraDamage(),
        protectionMode: "reference",
        pierceLevel: 0,
        armorBreak: createArmorBreak(),
        usage: Object.fromEntries(SKILL_META.map((s) => [s.id, 0])) as Record<SkillId, number>,
    };
}

/** 讀檔用：只收預設設定裡存在、且型別相同的欄位（巢狀物件遞迴），其餘丟掉 */
export const DARK_CONDENSATION_MAX_LEVEL = 50;
export const DARK_CONDENSATION_PER_LEVEL = 0.12;
/** 連續技能傷害卡可選的技能：只有水炮實測過（其他才能技能未測，秘法技能不吃） */
export const COMBO_CARD_SKILLS = [{ id: "waterCannon", label: "水炮" }] as const;
export type ComboCardSkill = (typeof COMBO_CARD_SKILLS)[number]["id"];

export function mergeSettings(data: unknown): AlchemySettings {
    const merge = (base: Record<string, unknown>, src: unknown): Record<string, unknown> => {
        if (!src || typeof src !== "object" || Array.isArray(src)) return base;
        const s = src as Record<string, unknown>;
        for (const key of Object.keys(base)) {
            if (!Object.prototype.hasOwnProperty.call(s, key)) continue;
            const bv = base[key];
            const sv = s[key];
            if (bv && typeof bv === "object") base[key] = merge(bv as Record<string, unknown>, sv);
            else if (typeof sv === typeof bv && (typeof sv !== "number" || Number.isFinite(sv))) base[key] = sv;
        }
        return base;
    };
    const merged = merge(createDefaultSettings() as unknown as Record<string, unknown>, data) as unknown as AlchemySettings;
    merged.arcaneExtraDamage = readArcaneExtraDamage(data);
    merged.weaponSpecialReformSStage = Math.min(SPECIAL_REFORM_STAGE_COUNT, Math.max(0, Math.round(merged.weaponSpecialReformSStage)));
    Object.assign(merged, readCombatBonuses(data, createDefaultSettings()));
    if (!["reference", "twice", "doublePierce"].includes(merged.protectionMode)) merged.protectionMode = "reference";
    if (!SECONDARY_TITLE_OPTIONS.some((o) => o.id === merged.secondaryTitle)) merged.secondaryTitle = "none";
    if (!OGHAM_COMBOS.some((o) => o.id === merged.oghamCombo.id)) merged.oghamCombo.id = "none";
    if (!OGHAM_COMBO_LEVELS.includes(merged.oghamCombo.level)) merged.oghamCombo.level = 9;
    const legacy = data as { oghamSlots?: unknown; oghamTalent?: Record<string, unknown>; combo?: Partial<Record<ArcaneId, { oghamPercent?: unknown }>> } | null;
    merged.oghamSlots = legacy?.oghamSlots
        ? normalizeOghamSlots(legacy.oghamSlots, merged.oghamCombo.id)
        : legacyOghamSlots(
              { ...legacy?.oghamTalent, spiral: legacy?.combo?.spiral?.oghamPercent, chemical: legacy?.combo?.chemical?.oghamPercent, nightmare: legacy?.combo?.nightmare?.oghamPercent },
              merged.oghamCombo.id,
          );
    merged.darkCondensation = Math.min(DARK_CONDENSATION_MAX_LEVEL, Math.max(0, Math.round(merged.darkCondensation)));
    // 舊存檔只存水炮的平均加成 % → 6 格都填平均值，傷害不變
    const card = data as { comboCardSlots?: unknown; comboCardPercent?: unknown } | null;
    const oldPercent = Number(card?.comboCardPercent) || 0;
    merged.comboCardSlots =
        readComboCardSlots(card?.comboCardSlots, COMBO_CARD_SKILLS) ??
        (oldPercent > 0 ? createComboCard<ComboCardSkill>("waterCannon").map((x) => ({ ...x, percent: Math.min(COMBO_CARD_MAX_PERCENT, oldPercent) })) : createComboCard());
    // 舊存檔：武器額外只有一個欄位、臨時鍊金術傷害只有一個數字 → 分別放進主手、活動
    const old = data as { extra?: Record<string, unknown>; tempAlchDamage?: unknown; tempAlch?: { event?: unknown }; eventBuffs?: unknown } | null;
    merged.eventBuffs = sanitizeEventBuffs(old?.eventBuffs, ALCHEMY_EVENT_BUFF_STATS);
    const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
    if (old?.extra && finite(old.extra.weapon) && !("weaponMain" in old.extra)) merged.extra.weaponMain = old.extra.weapon;
    // 舊版的單一「活動加成」欄位（更早是整個臨時鍊金術傷害一個數字）轉成一筆活動 buff
    const legacyEvent = old?.tempAlch === undefined ? old?.tempAlchDamage : old.tempAlch.event;
    if (finite(legacyEvent) && legacyEvent) merged.eventBuffs.push({ stat: "alchDamage", value: legacyEvent, active: true });
    // 舊存檔：黑暗聚能存的是 %，換回等級
    if (old?.extra && finite(old.extra.talentSkill) && !("darkCondensation" in old))
        merged.darkCondensation = Math.min(DARK_CONDENSATION_MAX_LEVEL, Math.max(0, Math.round(old.extra.talentSkill / DARK_CONDENSATION_PER_LEVEL)));
    return merged;
}

export interface Factor {
    label: string;
    /** 乘數（例如 1.35） */
    value: number;
    note?: string;
    /** 以整數顯示（鍊金術傷害、傷害），否則顯示為乘數 */
    int?: boolean;
}
export interface DamagePart {
    label: string;
    damage: number;
    factors: Factor[];
}
export interface SkillResult {
    id: SkillId;
    label: string;
    imageId: number;
    damage: number;
    parts: DamagePart[];
    formula: string;
}

/** 實際銳利（穿刺）等級 = 輸入值 + 要害貫通 1 */
export const alchemyPierceLevel = (s: AlchemySettings) => sharpWithVitalPierce(s.pierceLevel, s.finalIncreaseDamage.fatalPierceActive);

const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
const product = (factors: Factor[]) => factors.reduce((p, f) => p * f.value, 1);

const calculateArmor = (s: AlchemySettings) => armorBreakEffect(s.armorBreak, alchemyPierceLevel(s));

/** 鍊金常數攻擊力（各屬性） */
export function calculateAlchConstant(s: AlchemySettings, el: Element): number {
    const b = s.attackBuff;
    return (b.arcanePassive ? ARCANE_PASSIVE_CONSTANT : 0) + (s.criticalDamage.spiritWeaponCritActive ? SPIRIT_WEAPON_ALCH_CONSTANT : 0) + (b.grandmaster ? GRANDMASTER_CONSTANT[el] : 0);
}

export function calculateAlchDamage(s: AlchemySettings, spent = false) {
    const b = s.attackBuff;
    const buffState = {
        physicalPotionActive: b.potion,
        tripleEnchantActive: false,
        // 要害貫通無法與狀態支援的增加效果同時套用
        statusSupportActive: b.statusSupport && !s.finalIncreaseDamage.fatalPierceActive,
        strengthGatherActive: b.strengthGather,
        battlefieldActive: b.battlefieldPercent > 0,
        battlefieldPercent: b.battlefieldPercent,
        battleCryActive: false,
        battleCryReforgeLevel: 0,
        coefficientMultiplier: s.resonance ? RESONANCE_RATE : 1,
    };
    // 臨時加成不吃係數：面板已計入時先從面板扣掉，最後再加回
    const total = calculateTempAlchDamage(s);
    const temp = (e: Element) => (s.tempAlch.included ? Math.min(total, s.alchDamage[e]) : total);
    const buffed = (e: Element) => {
        const constant = calculateAlchConstant(s, e);
        // 屬性共鳴 ×1.03 乘在攻擊係數上（和藥水相乘，buff% 也吃），常數部分不乘（2026-10-27、10-29 實測）
        const base = s.alchDamage[e] - (s.tempAlch.included ? temp(e) : 0) - (spent ? s.energyBonus : 0) - constant;
        return calculateFinalMaxDamage(base, 0, constant, buffState);
    };
    const el = Object.fromEntries(ELEMENTS.map((e) => [e, buffed(e) + temp(e)])) as Record<Element, number>;
    return { ...el, average: ELEMENTS.reduce((sum, e) => sum + el[e], 0) / ELEMENTS.length };
}

/** 臨時鍊金術傷害（四屬性同加）= 倉鼠 40 + 辦桌 + 活動 */
export function calculateTempAlchDamage(s: AlchemySettings): number {
    return (s.tempAlch.hamster ? HAMSTER_ALCH_DAMAGE : 0) + s.tempAlch.banquet + sumEventBuffs(s.eventBuffs, "alchDamage");
}

/** 觸媒效應 = 8% × (1 + 藥草 15% + 火效率) + floor(平均 ÷ 500)%，配方固定 4 火＋生命藥草＋曼德拉草（2026-10-27、10-29 實測） */
export function calculateCatalyst(s: AlchemySettings, average: number): number {
    if (!s.catalyst) return 0;
    const fireEff = 0.1 + s.masteryReforge.fire * MASTERY_REFORGE_STEP.fire * 2;
    return 0.08 * (1 + 0.15 + fireEff) + Math.floor(average / 500) / 100;
}

/** 精通區 = (1 + (精通效率 10% + 細工) ÷ 2) × 鋼瓶 */
export function calculateMasteryZone(s: AlchemySettings, el: Element): number {
    return (MASTERY_BASE + s.masteryReforge[el] * MASTERY_REFORGE_STEP[el]) * (1 + s.cylinderPercent / 100);
}

/** 暴擊傷害％（含基礎 100% 與活動 Buff；10/30 385% 實測） */
export const calculateCritDamagePercent = (s: AlchemySettings) => critDamagePercent(s, s.weaponSpecialReformSStage > 0 ? 0 : specialReformRCrit(s.criticalDamage.weaponSpecialReforgeTier)) + sumEventBuffs(s.eventBuffs, "criticalDamage");

/** 才能額外％（含活動 Buff） */
export const calculateTalentExtraPercent = (s: AlchemySettings) => calculateTalentExtraDamagePercent(s.extraDamage) + sumEventBuffs(s.eventBuffs, "talentExtraDamage");

/** 秘法額外 %（含活動 Buff） */
export function calculateArcaneExtraPercent(s: AlchemySettings): number {
    return calculateArcaneExtraDamagePercent(s.arcaneExtraDamage) + sumEventBuffs(s.eventBuffs, "arcaneExtraDamage");
}

export function calculateCritRatePercent(s: AlchemySettings): number {
    return Math.min(100, Math.max(0, critRatePercent(s) + sumEventBuffs(s.eventBuffs, "criticalRate")));
}

/** 火焰噴射段數 = 5 + 0.2 × 持續時間細工：火焰噴射本身無條件捨去，召喚噩夢保留小數（8.6 段實測） */
export const flamerHits = (s: AlchemySettings) => 5 + 0.2 * s.reforge.flamerDuration;

function calculateRun(s: AlchemySettings, isCrit: boolean, critLabel: Factor) {
    const alch = calculateAlchDamage(s);
    const alchSpent = calculateAlchDamage(s, true);
    const armor = calculateArmor(s);
    const zone = (el: Element) => calculateMasteryZone(s, el);
    const rf = (k: ReforgeKey) => s.reforge[k] ?? 0;
    const critFactor: Factor = { ...critLabel, value: isCrit ? calculateCritDamagePercent(s) / 100 : 1 };

    // ── 額外傷害與獨立乘區 ──
    const sharpEye = isCrit ? armor.critExtra : 0;
    const W = (s.extra.weaponMain + s.extra.weaponOff) / 100;
    const catalyst = calculateCatalyst(s, alch.average);
    const G = (generalExtraPercent(s, s.attackBuff.battlefieldPercent) + specialReformSExtra(s.weaponSpecialReformSStage) + sumEventBuffs(s.eventBuffs, "extraDamage")) / 100 + catalyst + sharpEye;
    const T = calculateTalentExtraPercent(s) / 100;
    const A = calculateArcaneExtraPercent(s) / 100;
    const N = finalIncreaseMultiplier(s) * (1 + sumEventBuffs(s.eventBuffs, "finalDamage") / 100);
    const gNote = (catalyst ? `（含觸媒效應 ${pct(catalyst)}）` : "") + (sharpEye ? `（含暴擊時通用額外 ${pct(sharpEye)}）` : "");
    const fWeapon: Factor = { label: "武器額外（主手＋副手）", value: 1 + W };
    const fTalentExtra: Factor[] = [fWeapon, { label: "通用額外＋才能額外", value: 1 + G + T, note: `${pct(G)}${gNote} + ${pct(T)}` }];
    const fArcaneExtra: Factor[] = [fWeapon, { label: "通用額外＋秘法額外", value: 1 + G + A, note: `${pct(G)}${gNote} + ${pct(A)}` }];
    const fT: Factor = { label: "才能額外（只有才能部分）", value: 1 + T };
    // 黑暗聚能「鍊金術才能技能傷害增加」：獨立乘算，不和才能額外（拉狄卡的氣息等）同區；秘法技能只乘才能部分（2026-10-27～28 實測）
    const fTalentSkill: Factor = { label: "鍊金術才能技能傷害增加（黑暗聚能）", value: 1 + (s.darkCondensation * DARK_CONDENSATION_PER_LEVEL) / 100 };
    const fN: Factor = { label: "獨立加成（戰鬥服務、威光、感應藥水、要害貫通、連續攻擊、其他）", value: N };
    const fTaken: Factor = { label: "所受傷害增加（破防）", value: 1 + armor.damageTaken };
    const reductionFactor = (r: number, label = "保護減傷"): Factor[] => (r ? [{ label, value: 1 - r, note: pct(r) }] : []);
    const tail = [fN, ...(armor.damageTaken ? [fTaken] : [])];
    const fAlch = (el: Element, a = alch): Factor => ({ label: `${ELEMENT_LABELS[el]}鍊金術傷害`, value: a[el], int: true });
    const fZone = (el: Element): Factor => ({
        label: `精通區（${ELEMENT_LABELS[el]}）`,
        value: zone(el),
        note: `(1 + (10% + 細工 ${pct(s.masteryReforge[el] * MASTERY_REFORGE_STEP[el] * 2)}) ÷ 2) × 鋼瓶 ${1 + s.cylinderPercent / 100}`,
    });
    const fAvg = (a = alch): Factor => ({ label: "4 屬性鍊金術傷害平均", value: a.average, int: true });

    // ── 才能技能（不含暴擊、保護、額外傷害），秘法技能也借用 ──
    // 技能倍率 = 基礎 + 細工 + 符文才能詞條 + 魔法陣 + 第二稱號（同區相加）
    const ogham = calculateOghamTotals(s);
    const ratioBonus = (k: "waterCannon" | "flamer" | "heatBuster") => {
        const circle = MAGIC_CIRCLE_FIELDS.find((f) => f.key === k);
        const level = circle ? Math.min(Math.max(s.magicCircles[circle.key], 0), MAGIC_CIRCLE_MAX_LEVEL) : 0;
        return (ogham[k] + level * (circle?.perLevel ?? 0)) / 100;
    };
    const titleWater = (SECONDARY_TITLE_OPTIONS.find((o) => o.id === s.secondaryTitle)?.waterCannon ?? 0) / 100;
    const waterRatio = 0.607 + rf("waterCannon") * 0.006 + ratioBonus("waterCannon") + titleWater;
    const rainBonus = s.rain || s.resonance ? 0.2 + rf("rain") * 0.05 : 0;
    const waterCannonCore: Factor[] = [
        fAlch("water"),
        { label: "水炮倍率", value: waterRatio, note: pct(waterRatio) },
        { label: "5 集氣", value: 6.25, note: "5 × 1.25" },
        fZone("water"),
        { label: "造雨", value: 1 + rainBonus },
        { label: "水炮強化（克萊希達套裝）", value: s.sets.waterCannon ? 1.15 : 1 },
    ];
    const flamerRatio = 0.335 + rf("flamer") * 0.003 + ratioBonus("flamer");
    const flamerCore = (charge: number, hits: number, a = alch): Factor[] => [
        fAlch("fire", a),
        { label: "火焰噴射倍率", value: flamerRatio, note: pct(flamerRatio) },
        { label: `${charge} 集氣`, value: charge },
        fZone("fire"),
        { label: "火焰噴射強化（克萊希達套裝）", value: s.sets.flamer ? 1.15 : 1 },
        { label: "段數", value: hits, note: hits === 5 ? "基礎 5 段" : `5 + 0.2 × ${rf("flamerDuration")}${Number.isInteger(hits) ? "" : "（保留小數）"}` },
    ];
    const heatRatio = 1.305 + rf("heatBuster") * 0.01 + ratioBonus("heatBuster");
    const heatBusterCore = (a = alch): Factor[] => [
        fAlch("fire", a),
        { label: "高壓火爆倍率", value: heatRatio, note: pct(heatRatio) },
        { label: "聚能 S50 高壓火爆傷害", value: 1 + s.heatBusterWeaponPercent / 100 },
        fZone("fire"),
    ];

    const part = (label: string, factors: Factor[]): DamagePart => ({ label, damage: product(factors), factors });
    const talentSkill = (label: string, core: Factor[]) =>
        part(label, [...core, critFactor, ...reductionFactor(armor.single), ...fTalentExtra, fTalentSkill, ...tail]);

    // ── 秘法：才能部分 + 秘法部分，各自依保護模式扣保護 ──
    const combo = (id: ArcaneId): Factor => {
        const c = s.combo[id];
        const meta = COMBO_META[id];
        const effect = Math.min(Math.max(c.crystals, 0), COMBO_MAX_CRYSTALS) * (meta.perCrystal + ogham[id] / 100);
        const herb = (c.elementHerb ? 0.1 : 0) + (c.mandrake ? 0.05 : 0);
        // 1 + 藥草 + 效率（10% + 細工），水火土結晶數、藥草有無、土效率 19 都實測吻合（2026-10-27～29）
        const eff = 0.1 + s.masteryReforge[meta.element] * MASTERY_REFORGE_STEP[meta.element] * 2;
        const effLabel = `${ELEMENT_LABELS[meta.element]}效率`;
        return { label: "元素組合", value: 1 + effect * (1 + herb + eff), note: `${meta.effect} ${pct(effect)} × (1 + 藥草 ${pct(herb)} + ${effLabel} ${pct(eff)})` };
    };
    const outerProtection = (): Factor[] => reductionFactor(armor.single);
    const talentPartProtection = (): Factor[] => {
        if (s.protectionMode === "doublePierce") return reductionFactor(armor.double, "保護減傷（雙倍銳利）");
        if (s.protectionMode === "twice") return [...reductionFactor(armor.single, "保護減傷（才能部分先扣一次）"), ...outerProtection()];
        const gain = armor.none < 1 ? (1 - armor.single) / (1 - armor.none) : 1;
        return [...(gain !== 1 ? [{ label: "銳利增益（參考：才能部分）", value: gain, note: "(1−銳利後減傷) ÷ (1−未銳利減傷)" }] : []), ...outerProtection()];
    };
    const arcaneSkill = (id: ArcaneId, talentLabel: string, talentCore: Factor[], fixedFactors: Factor[], shared: Factor[] = [], avg = fAvg(), avgLabel = "秘法部分") => {
        const c = [combo(id)];
        return [
            part(talentLabel, [...talentCore, fT, fTalentSkill, ...shared, ...c, critFactor, ...talentPartProtection(), ...fArcaneExtra, ...tail]),
            part(avgLabel, [avg, ...fixedFactors, ...shared, ...c, critFactor, ...outerProtection(), ...fArcaneExtra, ...tail]),
        ];
    };
    const fRelic = (id: "spiral" | "chemical"): Factor => ({
        label: "穆利亞斯的遺物",
        value: 1 + s.relic[id] * RELIC_ARCANE_STEP[id],
        note: `${s.relic[id]} 級 × ${pct(RELIC_ARCANE_STEP[id])}（說明數字 ÷ 10）`,
    });

    const skills: SkillResult[] = [];
    const push = (id: SkillId, parts: DamagePart[], formula: string) => {
        const m = SKILL_META.find((x) => x.id === id)!;
        skills.push({ id, label: m.label, imageId: m.imageId, damage: parts.reduce((sum, p) => sum + p.damage, 0), parts, formula });
    };

    // 連續技能傷害卡：和其他乘區（含黑暗聚能）都相乘（2026-12-29～30 實測）；不放進 waterCannonCore，地裂螺旋借用的水炮不吃
    const comboPercent = comboCardAverage(s.comboCardSlots, "waterCannon");
    const comboCard: Factor[] = comboPercent ? [{ label: "連續技能傷害卡（平均）", value: 1 + comboPercent / 100 }] : [];
    push("waterCannon", [talentSkill("水炮", [...waterCannonCore, ...comboCard])], `水鍊金術傷害·倍率·6.25·精通區·造雨·套裝${comboCard.length ? "·連續技能傷害卡" : ""}·暴擊·(1+武器)·(1+通用+才能)`);
    push("flamer", [talentSkill("火焰噴射", flamerCore(FLAMER_CHARGE, Math.floor(flamerHits(s))))], "火鍊金術傷害·倍率·5 集氣·精通區·套裝·段數（捨去小數）·暴擊·(1+武器)·(1+通用+才能)");
    // 元素波動 +25% 只加在高壓火爆本身，化學狂歡借用的高壓火爆部分不吃（2026-10-25 實測）
    const fElementWave: Factor = { label: "元素波動", value: s.elementWave ? 1.25 : 1 };
    push("heatBuster", [talentSkill("高壓火爆", [...heatBusterCore(), fElementWave])], "火鍊金術傷害·倍率·(1+武器加成)·元素波動·精通區·暴擊·(1+武器)·(1+通用+才能)");

    const condenseMultiplier = spiralCondenseMultiplier(s);
    const condense: Factor[] = condenseMultiplier === 1 ? [] : [{ label: "符文組合：凝聚", value: condenseMultiplier, note: `${s.oghamCombo.level} 級、衝擊 ${s.oghamCombo.impacts} 次` }];
    push(
        "spiral",
        arcaneSkill("spiral", "水炮部分（5 集氣）", waterCannonCore, [{ label: "地裂螺旋倍率", value: 10.8, note: "1080%" }, fRelic("spiral")], condense),
        `[水炮·(1+才能額外)·黑暗聚能 + 平均·1080%·遺物]${condense.length ? " × 凝聚" : ""} × 元素組合 × (1+武器)·(1+通用+秘法)`,
    );

    // 第一次爆炸 = 高壓火爆 + 平均 × 900%；後續爆炸 (能量 + 1) 段，每段 = 高壓火爆 + 平均 × 900% × 50%；遺物都乘平均部分、都吃火效果
    // 消耗能量：用扣掉屬性能量加成的面板（施放前面板全滿，傷害吻合扣完的面板，2026-10-29）
    const chemicalEnergy = Math.min(Math.max(Math.round(s.chemicalEnergy), 0), 4);
    const fChemicalRatio: Factor = { label: "化學狂歡倍率", value: 9, note: "900%" };
    const blaze = chemicalBlazeBonus(s);
    const fFollowUpAvg: Factor = {
        label: "後續爆炸倍率",
        value: 9 * (CHEMICAL_FOLLOW_UP_AVG_RATIO + blaze),
        note: blaze ? `900% × (${pct(CHEMICAL_FOLLOW_UP_AVG_RATIO)} + 爆燃 ${pct(blaze)})` : `900% × ${pct(CHEMICAL_FOLLOW_UP_AVG_RATIO)}`,
    };
    const fFollowUpHits: Factor = { label: blaze ? "爆燃能量比例（合併成 1 段）" : "後續爆炸段數", value: chemicalEnergy + 1, note: `能量 ${chemicalEnergy} + 1` };
    const spentAvg = fAvg(alchSpent);
    push(
        "chemical",
        [
            ...arcaneSkill("chemical", "第一次爆炸：高壓火爆部分", heatBusterCore(alchSpent), [fChemicalRatio, fRelic("chemical")], [], spentAvg, "第一次爆炸：平均部分"),
            ...arcaneSkill("chemical", "後續爆炸：高壓火爆部分", heatBusterCore(alchSpent), [fFollowUpAvg, fRelic("chemical")], [fFollowUpHits], spentAvg, "後續爆炸：平均部分"),
        ],
        `第一次爆炸 [高壓火爆·(1+才能額外)·黑暗聚能 + 平均·900%·遺物] + 後續 ${blaze ? "1 段（爆燃）× (能量+1)" : "(能量+1) 段"} × [高壓火爆·(1+才能額外)·黑暗聚能 + 平均·900%·${pct(CHEMICAL_FOLLOW_UP_AVG_RATIO + blaze)}·遺物]，各 × 元素組合 × (1+武器)·(1+通用+秘法)`,
    );

    // (火焰噴射 5 集氣 × 段數 + 平均) × 額外傷害值倍率；段數 5（10-24）與 8.6（持續時間 18 級）都實測吻合，平均部分不乘段數
    const energy = Math.min(Math.max(Math.round(s.nightmareEnergy), 0), NIGHTMARE_RATIOS.length - 1);
    const relicBonus = energy === 4 ? s.relic.nightmare * 0.05 : 0;
    const nightmareRatio = NIGHTMARE_RATIOS[energy] + relicBonus;
    const fNightmareRatio: Factor = {
        label: "額外傷害值倍率",
        value: nightmareRatio,
        note: `${energy} 能量 ${pct(NIGHTMARE_RATIOS[energy])}${relicBonus ? ` + 遺物 ${pct(relicBonus)}` : ""}`,
    };
    push(
        "nightmare",
        arcaneSkill("nightmare", "火焰噴射部分（5 集氣 × 段數）", flamerCore(FLAMER_CHARGE, flamerHits(s), alchSpent), [], [fNightmareRatio], spentAvg),
        "(火焰噴射 5 集氣·段數·(1+才能額外)·黑暗聚能 + 平均) × 額外傷害值倍率 × 元素組合 × (1+武器)·(1+通用+秘法)",
    );

    return {
        skills,
        alch,
        masteryZone: Object.fromEntries(ELEMENTS.map((e) => [e, zone(e)])) as Record<Element, number>,
        generalExtra: G,
        talentExtra: (1 + W) * (1 + G + T),
        arcaneExtra: (1 + W) * (1 + G + A),
        independent: N,
    };
}

export function calculateAlchemy(s: AlchemySettings, critMode: CritMode = "expected") {
    const critRatePercent = calculateCritRatePercent(s);
    const critDamagePercent = calculateCritDamagePercent(s);
    const rate = critRatePercent / 100;
    const labels: Record<CritMode, Factor> = {
        noCrit: { label: "暴擊", value: 1, note: "沒暴擊" },
        crit: { label: "暴擊", value: 1, note: `暴擊 ${critDamagePercent}%` },
        expected: { label: "暴擊（以下為暴擊時的乘區）", value: 1, note: `期望值 = 沒暴擊 + (暴擊 − 沒暴擊) × 暴擊率 ${critRatePercent}%` },
    };
    const noCrit = calculateRun(s, false, labels[critMode]);
    const crit = calculateRun(s, true, labels[critMode]);
    const skills =
        critMode === "noCrit"
            ? noCrit.skills
            : critMode === "crit"
              ? crit.skills
              : crit.skills.map((sk, i) => {
                    const nc = noCrit.skills[i];
                    const parts = sk.parts.map((p, j) => ({ ...p, damage: nc.parts[j].damage + (p.damage - nc.parts[j].damage) * rate }));
                    return { ...sk, parts, damage: parts.reduce((sum, p) => sum + p.damage, 0) };
                });
    return {
        ...noCrit,
        critRatePercent,
        critDamagePercent,
        critMultiplier: critMode === "noCrit" ? 1 : critMode === "crit" ? critDamagePercent / 100 : 1 + rate * (critDamagePercent / 100 - 1),
        armor: calculateArmor(s),
        skills,
    };
}

/** 總輸出 = Σ 單次傷害（期望值）× 使用次數 */
export function calculateTotalOutput(s: AlchemySettings): number {
    return calculateAlchemy(s, "expected").skills.reduce((sum, sk) => sum + sk.damage * (s.usage[sk.id] ?? 0), 0);
}

/** 依存檔換算，但技能使用次數與破防目標用指定的，裝備比較才有相同基準 */
export function calculatePresetOutput(data: unknown, current: Pick<AlchemySettings, "usage" | "armorBreak">) {
    const s = { ...mergeSettings(data), usage: current.usage, armorBreak: current.armorBreak };
    return { skills: calculateAlchemy(s, "expected").skills, total: calculateTotalOutput(s) };
}

type Tweak = (c: AlchemySettings) => void;
/** 在複製的設定上試改，量總輸出增幅（比例）；base = 目前總輸出，要大於 0 */
function outputGain(s: AlchemySettings, base: number, tweak: Tweak): number {
    const c = mergeSettings(JSON.parse(JSON.stringify(s)));
    tweak(c);
    return calculateTotalOutput(c) / base - 1;
}
/** 面板鍊金術傷害 +1 的增幅：取 +1 與 −1 較小的一邊，避開觸媒效應每 500 平均 +1% 的跳階 */
function alchUnitGain(s: AlchemySettings, base: number, els: Element[] = ELEMENTS): number {
    const shift = (n: number) => outputGain(s, base, (c) => els.forEach((e) => (c.alchDamage[e] += n)));
    return Math.min(shift(1), -shift(-1));
}

/**
 * 傷害效益：在目前設定上把各項加 1 單位，量總輸出增幅，換算成「四屬性面板鍊金術傷害各 +N」。
 * 開關只列目前沒開的，量整組切換後的淨值（要害貫通會失去狀態支援、換套裝會失去原套裝），所以可能是負的。
 */
export function calculateEfficiency(s: AlchemySettings): EfficiencyRow[] {
    const base = calculateTotalOutput(s);
    if (base <= 0) return [];
    const gain = (tweak: Tweak) => outputGain(s, base, tweak);
    const unitGain = alchUnitGain(s, base);
    const toggle = (id: string, group: string, label: string, on: boolean, tweak: Tweak) => ({ id, group, label, unit: EFFICIENCY_TOGGLE_UNIT, can: !on, tweak });
    const { criticalDamage: crit, extraDamage: extra, finalIncreaseDamage: final } = s;
    const items: { id: string; group: string; label: string; unit: string; can: boolean; tweak: Tweak; delta?: number }[] = [
        { id: "alchAll", group: "鍊金術傷害", label: "四屬性鍊金術傷害", unit: "+1", can: true, tweak: () => {}, delta: unitGain },
        ...ELEMENTS.map((e) => ({ id: `alch-${e}`, group: "鍊金術傷害", label: `${ELEMENT_LABELS[e]}鍊金術傷害`, unit: "+1", can: true, tweak: () => {}, delta: alchUnitGain(s, base, [e]) })),
        { id: "critRate", group: "暴擊", label: "暴擊率上限", unit: "+1%", can: calculateCritRatePercent(s) < 100, tweak: (c) => (c.criticalRate.baseCriticalRatePercent += 1) },
        { id: "critDamage", group: "暴擊", label: "暴擊傷害", unit: "+1%", can: true, tweak: (c) => (c.criticalDamage.otherPercent += 1) },
        { id: "reformR", group: "暴擊", label: "武器特殊改造 R", unit: "+1 階", can: !s.weaponSpecialReformSStage && crit.weaponSpecialReforgeTier < COMBAT_BONUS_LIMITS.criticalDamage.weaponSpecialReforgeTier, tweak: (c) => (c.criticalDamage.weaponSpecialReforgeTier += 1) },
        { id: "weapon", group: "額外傷害", label: "武器額外傷害", unit: "+1%", can: true, tweak: (c) => (c.extra.weaponMain += 1) },
        { id: "general", group: "額外傷害", label: "通用額外傷害", unit: "+1%", can: true, tweak: (c) => (c.extraDamage.otherPercent += 1) },
        { id: "talent", group: "額外傷害", label: "才能額外傷害", unit: "+1%", can: true, tweak: (c) => (c.extraDamage.talentOtherPercent += 1) },
        { id: "arcane", group: "額外傷害", label: "秘法額外傷害", unit: "+1%", can: true, tweak: (c) => (c.arcaneExtraDamage.otherPercent += 1) },
        { id: "awakening", group: "額外傷害", label: "秘法覺醒", unit: "+1 級", can: s.arcaneExtraDamage.awakeningLevel < ARCANE_EXTRA_LIMITS.awakeningLevel, tweak: (c) => (c.arcaneExtraDamage.awakeningLevel += 1) },
        { id: "independent", group: "額外傷害", label: "獨立加成", unit: "+1%", can: true, tweak: (c) => (c.finalIncreaseDamage.otherPercent += 1) },
        { id: "dark", group: "裝備", label: "黑暗聚能", unit: "+1 級", can: s.darkCondensation < DARK_CONDENSATION_MAX_LEVEL, tweak: (c) => (c.darkCondensation += 1) },
        { id: "pierce", group: "裝備", label: "銳利等級（需套用破防）", unit: "+1 級", can: s.pierceLevel < SHARP_LEVEL_MAX, tweak: (c) => (c.pierceLevel += 1) },
        toggle("s50", "裝備", "聚能 S50 高壓火爆傷害 +300%", s.heatBusterWeaponPercent > 0, (c) => (c.heatBusterWeaponPercent = 300)),
        toggle("cylinder", "裝備", "換成四屬性鋼瓶（×1.30）", s.cylinderPercent >= 30, (c) => (c.cylinderPercent = 30)),
        ...ELEMENTS.map((e) => ({
            id: `mastery-${e}`,
            group: "裝備",
            label: `精通${ELEMENT_LABELS[e]}鍊金術 效率`,
            unit: "+1 級",
            can: s.masteryReforge[e] < MASTERY_REFORGE_MAX,
            tweak: (c: AlchemySettings) => (c.masteryReforge[e] += 1),
        })),
        ...REFORGE_FIELDS.map((f) => ({ id: `reforge-${f.key}`, group: "技能細工", label: f.label, unit: "+1 級", can: s.reforge[f.key] < f.max, tweak: (c: AlchemySettings) => (c.reforge[f.key] += 1) })),
        ...MAGIC_CIRCLE_FIELDS.map((f) => ({
            id: `circle-${f.key}`,
            group: "瑪奇魔法陣",
            label: f.label,
            unit: "+1 級",
            can: s.magicCircles[f.key] < MAGIC_CIRCLE_MAX_LEVEL,
            tweak: (c: AlchemySettings) => (c.magicCircles[f.key] += 1),
        })),
        ...(["spiral", "chemical", "nightmare"] as ArcaneId[]).map((id) => ({
            id: `relic-${id}`,
            group: "穆利亞斯的遺物",
            label: SKILL_META.find((m) => m.id === id)!.label,
            unit: "+1 級",
            can: s.relic[id] < RELIC_MAX_LEVEL,
            tweak: (c: AlchemySettings) => (c.relic[id] += 1),
        })),
        ...OGHAM_COMBOS.filter((o) => o.id !== "none").map((o) =>
            toggle(`combo-${o.id}`, "符文組合", `${o.label}（${s.oghamCombo.level} 級）`, !s.oghamEnabled || s.oghamCombo.id === o.id, (c) => {
                c.oghamCombo.id = o.id;
                c.oghamSlots = normalizeOghamSlots(c.oghamSlots, o.id);
            }),
        ),
        ...SECONDARY_TITLE_OPTIONS.filter((o) => o.id !== "none").map((o) => toggle(`title2-${o.id}`, "第二稱號", o.label, s.secondaryTitle === o.id, (c) => (c.secondaryTitle = o.id))),
        ...EQUIP_SETS.filter((o) => o.id !== "none").map((o) => toggle(`set-${o.id}`, "套裝效果", `${o.label}套裝（取代目前套裝）`, getEquipSet(extra) === o.id, (c) => (c.extraDamage = withEquipSet(c.extraDamage, o.id)))),
        toggle("set-water", "套裝效果", "水炮強化 +15%", s.sets.waterCannon, (c) => (c.sets.waterCannon = true)),
        toggle("set-flamer", "套裝效果", "火焰噴射強化 +15%", s.sets.flamer, (c) => (c.sets.flamer = true)),
        toggle("set-vital", "套裝效果", "要害貫通強化（15% → 18%）", final.fatalPierceEnhancedActive, (c) => (c.finalIncreaseDamage.fatalPierceEnhancedActive = true)),
        toggle("set-combo", "套裝效果", "連續攻擊發動機率 6%", final.comboStrikeChanceSetActive, (c) => (c.finalIncreaseDamage.comboStrikeChanceSetActive = true)),
        { id: "battlefield", group: "鍊金術傷害 buff", label: "活潑板（鍊金術傷害增加）", unit: "+1%", can: true, tweak: (c) => (c.attackBuff.battlefieldPercent += 1) },
        toggle("status", "鍊金術傷害 buff", "狀態支援（+12%）", s.attackBuff.statusSupport, (c) => (c.attackBuff.statusSupport = true)),
        toggle("gather", "鍊金術傷害 buff", "力量團聚（+15%）", s.attackBuff.strengthGather, (c) => (c.attackBuff.strengthGather = true)),
        toggle("potion", "鍊金術傷害 buff", "攻擊力藥水（×1.2）", s.attackBuff.potion, (c) => (c.attackBuff.potion = true)),
        toggle("resonance", "鍊金術傷害 buff", "屬性共鳴（×1.03）", s.resonance, (c) => (c.resonance = true)),
        toggle("hamster", "鍊金術傷害 buff", `寵物加成：倉鼠（+${HAMSTER_ALCH_DAMAGE}）`, s.tempAlch.hamster, (c) => {
            c.tempAlch.hamster = true;
            // 面板已計入時，多召喚倉鼠面板也會跟著增加
            if (c.tempAlch.included) ELEMENTS.forEach((e) => (c.alchDamage[e] += HAMSTER_ALCH_DAMAGE));
        }),
        toggle("hymn", "其他開關", "聖詠演奏（活潑板的 10% 轉通用額外）", extra.hymnBattlefieldBonusActive, (c) => (c.extraDamage.hymnBattlefieldBonusActive = true)),
        toggle("catalyst", "其他開關", "觸媒效應", s.catalyst, (c) => (c.catalyst = true)),
        toggle("wave", "其他開關", "元素波動（高壓火爆 +25%）", s.elementWave, (c) => (c.elementWave = true)),
        toggle("rain", "其他開關", "造雨", s.rain, (c) => (c.rain = true)),
        toggle("vital", "其他開關", `要害貫通（+${fatalPiercePercent(s)}%、銳利 +1，狀態支援失效）`, final.fatalPierceActive, (c) => (c.finalIncreaseDamage.fatalPierceActive = true)),
        toggle("comboStrike", "其他開關", "特性：連續攻擊", final.comboStrikeActive, (c) => (c.finalIncreaseDamage.comboStrikeActive = true)),
        toggle("service", "其他開關", "戰鬥服務（VIP 已包含，+1%）", final.combatServiceBuffActive, (c) => (c.finalIncreaseDamage.combatServiceBuffActive = true)),
        toggle("glow", "其他開關", "達可達的強力威光（+5%）", final.dakotaGlowActive, (c) => (c.finalIncreaseDamage.dakotaGlowActive = true)),
        toggle("sense", "其他開關", "名匠的感應藥水（+3%）", final.masterAbrasiveActive, (c) => (c.finalIncreaseDamage.masterAbrasiveActive = true)),
        toggle("radica", "其他開關", "拉狄卡的氣息（才能額外 +5%，僅人類）", extra.radicaActive, (c) => (c.extraDamage.radicaActive = true)),
        toggle("doomRobe", "其他開關", "末日長袍（台服未開放，通用額外 +5%）", extra.doomRobeActive, (c) => (c.extraDamage.doomRobeActive = true)),
        toggle("weakness", "其他開關", "精靈武器 弱點分析（才能額外 +10%）", extra.spiritWeaknessActive, (c) => (c.extraDamage.spiritWeaknessActive = true)),
        toggle("berserk", "其他開關", "精靈武器 狂暴化（才能額外 +10%）", extra.spiritBerserkActive, (c) => (c.extraDamage.spiritBerserkActive = true)),
        toggle("transform", "其他開關", "精靈武器 實體化（才能額外 +10%）", extra.spiritTransformActive, (c) => (c.extraDamage.spiritTransformActive = true)),
        toggle("transformPlus", "其他開關", "實體化增益效果強化（才能額外再 +15%）", extra.spiritTransformEnhanceActive, (c) => (c.extraDamage.spiritTransformEnhanceActive = true)),
        toggle("crown", "其他開關", "不完美的空想王冠（秘法額外 +3%）", s.arcaneExtraDamage.imperfectCrownAuraActive, (c) => (c.arcaneExtraDamage.imperfectCrownAuraActive = true)),
    ];
    return items
        .filter((it) => it.can)
        .map((it) => {
            const delta = it.delta ?? gain(it.tweak);
            return { id: it.id, group: it.group, label: it.label, unit: it.unit, gain: delta, equivalent: unitGain > 0 ? delta / unitGain : 0 };
        })
        .filter((r) => Math.abs(r.gain) > 1e-9);
}

export interface OghamEfficiencyRow {
    id: string;
    label: string;
    note: string;
    maxLevel: number;
    /** 再加 1 級／一條滿級的總輸出增幅（比例），與相當多少四屬性面板鍊金術傷害 */
    levelDelta: number;
    levelAlch: number;
    maxDelta: number;
    maxAlch: number;
}
/** 符文詞條效益：在目前設定上再加 1 級／再加一條滿級 */
export function calculateOghamEfficiency(s: AlchemySettings): OghamEfficiencyRow[] {
    const base = s.oghamEnabled ? calculateTotalOutput(s) : 0;
    if (base <= 0) return [];
    const unitGain = alchUnitGain(s, base);
    const row = (id: string, label: string, note: string, maxLevel: number, levelDelta: number, maxDelta: number): OghamEfficiencyRow => ({
        id,
        label,
        note,
        maxLevel,
        levelDelta,
        maxDelta,
        levelAlch: unitGain > 0 ? levelDelta / unitGain : 0,
        maxAlch: unitGain > 0 ? maxDelta / unitGain : 0,
    });
    const probe = (id: OghamOptionId, amount: number) => outputGain(s, base, (c) => (c.oghamProbe = { [id]: amount }));
    return [
        ...OGHAM_OPTIONS.map((o) => row(o.id, o.label, o.special ? "特殊符文" : "", o.maxLevel, probe(o.id, o.step), probe(o.id, oghamOptionValue(o.id, o.maxLevel)))),
        ...ELEMENTS.map((e) => {
            const unit = alchUnitGain(s, base, [e]);
            return row(`alch-${e}`, `${ELEMENT_LABELS[e]}屬性鍊金術傷害增加`, "", 10, unit, unit * 10);
        }),
    ];
}

// ── A／B 取捨曲線圖 ──
const shiftAlch = (s: AlchemySettings, amount: number): AlchemySettings => ({
    ...s,
    alchDamage: Object.fromEntries(ELEMENTS.map((e) => [e, s.alchDamage[e] + amount])) as Record<Element, number>,
});

export const ALCHEMY_TRADEOFF: TradeoffModel<AlchemySettings> = {
    stats: [
        { id: "alchDamage", label: "四屬性鍊金術傷害", unit: "", defaultAmount: 25 },
        { id: "criticalDamage", label: "暴擊傷害", unit: "%", defaultAmount: 5 },
        { id: "extraDamage", label: "額外傷害", unit: "%", defaultAmount: 1 },
        { id: "talentExtraDamage", label: "才能額外傷害", unit: "%", defaultAmount: 1 },
        { id: "arcaneExtraDamage", label: "秘法額外傷害", unit: "%", defaultAmount: 1 },
        ...REFORGE_FIELDS.map((f) => ({ id: f.key, label: `${f.label}細工`, unit: " 級", defaultAmount: 1 })),
        ...SET_STATS,
    ],
    axes: [
        { id: "alchDamage", label: "面板鍊金術傷害（四屬性平均）", short: "鍊金術傷害", unit: "", range: "scale", current: (s) => ELEMENTS.reduce((sum, e) => sum + s.alchDamage[e], 0) / ELEMENTS.length },
        { id: "criticalDamage", label: "暴擊傷害", short: "暴擊傷害", unit: "%", range: "offset", current: calculateCritDamagePercent },
    ],
    withStat: (s, stat, amount) => {
        if (stat === "alchDamage") return shiftAlch(s, amount);
        const reforge = REFORGE_FIELDS.find((f) => f.key === stat);
        if (reforge) return { ...s, reforge: { ...s.reforge, [reforge.key]: s.reforge[reforge.key] + amount } };
        return { ...s, eventBuffs: [...s.eventBuffs, { stat: stat as AlchemyEventBuffStat, value: amount, active: true }] };
    },
    withSet: (s, set, sunMoonFightSeconds) => ({ ...s, extraDamage: { ...withEquipSet(s.extraDamage, set), sunMoonFightSeconds } }),
    reform: {
        stages: () => SPECIAL_REFORM_STAGES,
        apply: (s, reform) => {
            const attack = (isS: boolean) => (isS ? s.specialReformSAlchDamage : 0);
            return {
                ...shiftAlch(s, attack(reform?.kind === "S") - attack(s.weaponSpecialReformSStage > 0)),
                weaponSpecialReformSStage: reform?.kind === "S" ? reform.stage : 0,
                criticalDamage: { ...s.criticalDamage, weaponSpecialReforgeTier: reform?.kind === "R" ? reform.stage : 0 },
            };
        },
        note: "S 另外計入上面填的附帶鍊金術傷害。",
    },
    holyWater: {
        stats: [
            { id: "attack", label: "鍊金傷", unit: "", max: 50 },
            { id: "criticalDamage", label: "暴傷", unit: "%", max: 4 },
        ],
        current: (s) => ({ attack: s.holyWaterAlchDamage, criticalDamage: s.criticalDamage.holyWaterPercent }),
        apply: (s, t) => ({
            ...shiftAlch(s, (t.attack ?? 0) - s.holyWaterAlchDamage),
            holyWaterAlchDamage: t.attack ?? 0,
            criticalDamage: { ...s.criticalDamage, holyWaterPercent: t.criticalDamage ?? 0 },
        }),
        note: "",
    },
    total: calculateTotalOutput,
    ready: (s) => ELEMENTS.some((e) => s.alchDamage[e] > 0),
    emptyHint: "請先在「技能使用次數」分頁填次數。",
    note: "縱軸是總輸出增幅，其他設定維持目前值。細工的價值取決於「技能使用次數」。觸媒效應每 500 平均鍊金術傷害 +1%，跨過門檻時曲線會跳動。",
};
