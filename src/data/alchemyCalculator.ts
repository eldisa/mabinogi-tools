import { protRate, netPierceLevel, sharpWithVitalPierce } from "../utils/protectionCompare";
import { sanitizeEventBuffs, sumEventBuffs, type EventBuff } from "./eventBuffs";
import { SET_STATS, type TradeoffModel } from "./statTradeoff";
import {
    arcaneAwakeningPercent,
    calculateFinalMaxDamage,
    calculateSunMoonBonus,
    comboStrikeStats,
    CRITICAL_DAMAGE_SET_BONUS,
    EQUIP_SETS,
    TWILIGHT_EXTRA_PERCENT,
    type CriticalDamageSetTier,
    type EquipSet,
} from "./mabinogiCombat";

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

/** 符文才能詞條「最大傷害值倍率增加」：和細工同區，直接加進技能倍率；填遊戲內顯示的 % 合計。full = 一條滿級（台服 ogham.ts） */
export const OGHAM_TALENT_FIELDS = [
    { key: "waterCannon", label: "水炮", full: 2 },
    { key: "flamer", label: "火焰噴射", full: 2 },
    { key: "heatBuster", label: "高壓火爆", full: 5 },
] as const;
export type OghamTalentKey = (typeof OGHAM_TALENT_FIELDS)[number]["key"];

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
    const c = s.oghamCombo.id === "condense" ? SPIRAL_CONDENSE[s.oghamCombo.level] : undefined;
    return c ? c.base + c.perImpact * Math.min(Math.max(Math.round(s.oghamCombo.impacts), 1), SPIRAL_CONDENSE_MAX_IMPACTS) : 1;
}

/** 符文組合「化學狂歡：爆燃」5～9 級：後續爆炸合併成 1 段，倍率 = 50%（基礎 30% + 同步 20%）+ 此值，再 ×(能量 + 1)（倍率為台服玩家實測，能量比例由使用者 2026-12-25 決定） */
export const CHEMICAL_BLAZE: Record<number, number> = { 5: 1.1, 6: 1.2, 7: 1.3, 8: 1.4, 9: 1.5 };
export const chemicalBlazeBonus = (s: AlchemySettings) => (s.oghamCombo.id === "blaze" ? (CHEMICAL_BLAZE[s.oghamCombo.level] ?? 0) : 0);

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
 * 符文詞條「(X 鍊金術效果) 最終傷害倍率增加」每條最高：地裂螺旋 1%、化學狂歡／召喚噩夢 0.2%（台服 ogham.ts），最多 5 條
 */
export const COMBO_META: Record<ArcaneId, { element: Element; perCrystal: number; effect: string; herb: string; oghamPerLine: number }> = {
    spiral: { element: "water", perCrystal: 0.2, effect: "水鍊金術效果：技能最終傷害", herb: "魔力藥草", oghamPerLine: 1 },
    chemical: { element: "fire", perCrystal: 0.0375, effect: "火鍊金術效果：主目標最終傷害", herb: "生命藥草", oghamPerLine: 0.2 },
    nightmare: { element: "earth", perCrystal: 0.05, effect: "土鍊金術效果：技能最終傷害", herb: "基礎藥草", oghamPerLine: 0.2 },
};
export const COMBO_MAX_CRYSTALS = 4;
export const COMBO_OGHAM_LINES = 5;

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
/** 鋼瓶特殊改造 R 1~8 階的暴擊傷害%（1~7 和其他武器同表，R8 為 86%） */
const CYLINDER_REFORM_R_CRIT_PERCENT = [6, 16, 26, 38, 50, 62, 74, 86];
export const CYLINDER_REFORM_R_STAGES = CYLINDER_REFORM_R_CRIT_PERCENT.length;
export const cylinderReformRCrit = (stage: number) => (stage > 0 ? (CYLINDER_REFORM_R_CRIT_PERCENT[stage - 1] ?? 0) : 0);
/** 武器額外傷害常見值（主手／副手各自選，或自訂） */
export const WEAPON_EXTRA_OPTIONS = [56, 42, 28, 14];
/** 要害貫通：獨立加成 15%，套裝「要害貫通強化」提高為 18% */
export const VITAL_PIERCE_PERCENT = 15;
export const VITAL_PIERCE_ENHANCED_PERCENT = 18;
/** 火焰噴射固定 5 集氣 */
export const FLAMER_CHARGE = 5;
export { CRITICAL_DAMAGE_SET_BONUS };

export const SKILL_META = [
    { id: "waterCannon", label: "水炮（5 集氣）", imageId: 35004, arcane: false },
    { id: "flamer", label: "火焰噴射（整段）", imageId: 35008, arcane: false },
    { id: "heatBuster", label: "高壓火爆（壓力 100%）", imageId: 35014, arcane: false },
    { id: "spiral", label: "地裂螺旋", imageId: 59145, arcane: true },
    { id: "chemical", label: "化學狂歡", imageId: 59144, arcane: true },
    { id: "nightmare", label: "召喚噩夢", imageId: 59143, arcane: true },
] as const;
export type SkillId = (typeof SKILL_META)[number]["id"];

interface ComboSettings {
    crystals: number;
    elementHerb: boolean; // 屬性藥草 +10%
    mandrake: boolean; // 曼德拉草 +5%
    oghamPercent: number;
}

export interface CritDamageSettings {
    grade: boolean; // 戰鬥系一代宗師全取得 +10%
    spiritWeapon: boolean; // 精靈武器 +15%（也給 4 屬 +30 常數）
    reformR: number; // 鋼瓶特殊改造 R 階段 0~8
    setTier: CriticalDamageSetTier;
    totem: boolean; // 艾爾班訓練所圖騰 +5%
    dollBag: number;
    farm: number;
    title: number;
    coin: number; // 布里萊赫的硬幣 暴擊傷害 1~10%
    other: number;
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

export interface AlchemySettings {
    eventBuffs: EventBuff<AlchemyEventBuffStat>[];
    alchDamage: Record<Element, number>; // 角色資訊的鍊金術傷害
    tempAlch: { hamster: boolean; banquet: number }; // 面板沒有的四屬性鍊金術傷害：寵物倉鼠 +40、辦桌（活動走 eventBuffs）
    energyBonus: number; // 屬性能量累積觸發的四屬性提升（面板含此值）；化學狂歡、召喚噩夢消耗能量後扣掉
    // 鍊金術傷害 buff：面板填沒開這些 buff 的數值，依「(基礎 × 係數 + 常數) × Π(1 + buff% × 係數)」換算
    attackBuff: { battlefieldPercent: number; statusSupport: boolean; strengthGather: boolean; potion: boolean; arcanePassive: boolean; grandmaster: boolean };
    resonance: boolean; // 屬性共鳴：攻擊係數 ×1.03（buff% 也吃），且有完整造雨加成
    catalyst: boolean; // 觸媒效應（4 火＋全藥草）：通用額外 + 8% × (1 + 15% + 火效率) + floor(平均 ÷ 500)%
    cylinderPercent: number;
    masteryReforge: Record<Element, number>;
    reforge: Record<ReforgeKey, number>;
    oghamTalent: Record<OghamTalentKey, number>; // 符文才能詞條 % 合計
    magicCircles: Record<MagicCircleKey, number>; // 瑪奇魔法陣等級 0~10，0 = 沒有
    oghamCombo: { id: OghamComboId; level: number; impacts: number }; // 符文組合、等級 5~9、凝聚的衝擊次數 1~5
    heatBusterWeaponPercent: number; // 聚能 S50「高壓火爆傷害 +300%」
    darkCondensation: number; // 黑暗聚能等級 0～50，每級「鍊金術才能技能傷害增加」+0.12%，獨立乘算
    sets: { waterCannon: boolean; flamer: boolean; vitalPierce: boolean }; // 克萊希達套裝 +15%；要害貫通強化 15% → 18%
    nightmareEnergy: number; // 召喚噩夢消耗的屬性能量 0~4
    chemicalEnergy: number; // 化學狂歡消耗的屬性能量 0~4
    rain: boolean;
    elementWave: boolean; // 元素波動：高壓火爆 +25%（化學狂歡不吃）
    combo: Record<ArcaneId, ComboSettings>;
    relic: Record<ArcaneId, number>;
    crit: { panelRatePercent: number };
    critDamage: CritDamageSettings;
    // 武器額外 = 主手 + 副手；talent／arcane 為下列來源以外的其他值
    extra: { weaponMain: number; weaponOff: number; general: number; talent: number; arcane: number };
    spiritWeakness: boolean; // 精靈武器弱點分析 5 等：目標有出血／暈眩／防保減少時才能額外 +10%
    talentSources: { radica: boolean; spiritBerserk: boolean; spiritTransform: boolean; spiritTransformEnhance: boolean };
    arcaneSources: { coin: number; crown: boolean; mooncake: number }; // 布里萊赫的硬幣 0.15~3%、不完美的空想王冠 3%、月餅賦予接尾捲 1% × 0~3
    independent: { battleService: boolean; sensePotion: boolean; vitalPierce: boolean; otherPercent: number };
    equipSet: EquipSet; // 裝備套裝擇一。日月只有日蝕的通用額外 +5% 影響鍊金（太陽加最大傷害、月亮加魔攻）
    sunMoonTriggerSeconds: number;
    sunMoonFightSeconds?: number; // 只給套裝比較圖用，不存檔
    awakeningLevel: number; // 秘法覺醒等級 0~50（被動：每級秘法額外 +0.1%）
    comboStrike: { active: boolean; chanceSet: boolean }; // 特性：連續攻擊；套裝效果發動機率 6%
    protectionMode: ProtectionMode;
    pierceLevel: number;
    armorBreak: { enabled: boolean; protBeforePierce: number; pierceResist: number; damageTakenPercent: number; critExtraPercent: number };
    usage: Record<SkillId, number>;
}

const defaultCombo = (): ComboSettings => ({ crystals: 4, elementHerb: true, mandrake: true, oghamPercent: 0 });

export function createDefaultSettings(): AlchemySettings {
    return {
        alchDamage: { fire: 2000, water: 2000, wind: 2000, earth: 2000 },
        eventBuffs: [],
        tempAlch: { hamster: false, banquet: 0 },
        energyBonus: 0,
        attackBuff: { battlefieldPercent: 80, statusSupport: true, strengthGather: false, potion: true, arcanePassive: true, grandmaster: true },
        resonance: true,
        catalyst: true,
        cylinderPercent: 30,
        masteryReforge: { fire: 20, water: 20, wind: 0, earth: 0 },
        reforge: { waterCannon: 20, flamer: 0, flamerDuration: 15, heatBuster: 20, rain: 20 },
        oghamTalent: { waterCannon: 0, flamer: 0, heatBuster: 0 },
        magicCircles: { waterCannon: 0, heatBuster: 0 },
        oghamCombo: { id: "none", level: 9, impacts: SPIRAL_CONDENSE_MAX_IMPACTS },
        heatBusterWeaponPercent: 300,
        darkCondensation: 30,
        sets: { waterCannon: true, flamer: true, vitalPierce: false },
        nightmareEnergy: 4,
        chemicalEnergy: 4,
        rain: true,
        elementWave: true,
        combo: { spiral: defaultCombo(), chemical: defaultCombo(), nightmare: defaultCombo() },
        relic: { spiral: 0, chemical: 0, nightmare: 0 },
        crit: { panelRatePercent: 50 },
        critDamage: { grade: true, spiritWeapon: true, reformR: 0, setTier: "none", totem: false, dollBag: 0, farm: 0, title: 0, coin: 0, other: 0 },
        extra: { weaponMain: 56, weaponOff: 56, general: 0, talent: 0, arcane: 0 },
        spiritWeakness: false,
        talentSources: { radica: false, spiritBerserk: false, spiritTransform: false, spiritTransformEnhance: false },
        arcaneSources: { coin: 0, crown: false, mooncake: 0 },
        independent: { battleService: true, sensePotion: false, vitalPierce: false, otherPercent: 0 },
        equipSet: "none",
        sunMoonTriggerSeconds: 1,
        awakeningLevel: 0,
        comboStrike: { active: true, chanceSet: false },
        protectionMode: "reference",
        pierceLevel: 0,
        armorBreak: { enabled: false, protBeforePierce: 0, pierceResist: 0, damageTakenPercent: 0, critExtraPercent: 0 },
        usage: Object.fromEntries(SKILL_META.map((s) => [s.id, 0])) as Record<SkillId, number>,
    };
}

/** 讀檔用：只收預設設定裡存在、且型別相同的欄位（巢狀物件遞迴），其餘丟掉 */
export const DARK_CONDENSATION_MAX_LEVEL = 50;
export const DARK_CONDENSATION_PER_LEVEL = 0.12;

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
    if (!["reference", "twice", "doublePierce"].includes(merged.protectionMode)) merged.protectionMode = "reference";
    if (!(merged.critDamage.setTier in CRITICAL_DAMAGE_SET_BONUS)) merged.critDamage.setTier = "none";
    if (!EQUIP_SETS.some((o) => o.id === merged.equipSet)) merged.equipSet = "none";
    if (!OGHAM_COMBOS.some((o) => o.id === merged.oghamCombo.id)) merged.oghamCombo.id = "none";
    if (!OGHAM_COMBO_LEVELS.includes(merged.oghamCombo.level)) merged.oghamCombo.level = 9;
    merged.darkCondensation = Math.min(DARK_CONDENSATION_MAX_LEVEL, Math.max(0, Math.round(merged.darkCondensation)));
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
export const alchemyPierceLevel = (s: AlchemySettings) => sharpWithVitalPierce(s.pierceLevel, s.independent.vitalPierce);

const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
const product = (factors: Factor[]) => factors.reduce((p, f) => p * f.value, 1);

/** 破防：保護先扣破防、再扣銳利（每級 −5，扣除怪物銳利抵抗）後查減傷表 */
export function calculateArmor(s: AlchemySettings) {
    const ab = s.armorBreak;
    const netPierce = netPierceLevel(alchemyPierceLevel(s), ab.pierceResist);
    const reduction = (times: number) => (ab.enabled ? protRate(Math.max(0, ab.protBeforePierce - netPierce * 5 * times)) : 0);
    return {
        none: ab.enabled ? protRate(ab.protBeforePierce) : 0,
        single: reduction(1),
        double: reduction(2),
        damageTaken: ab.enabled ? ab.damageTakenPercent / 100 : 0,
        critExtra: ab.enabled ? ab.critExtraPercent / 100 : 0,
    };
}

/** 鍊金常數攻擊力（各屬性） */
export function calculateAlchConstant(s: AlchemySettings, el: Element): number {
    const b = s.attackBuff;
    return (b.arcanePassive ? ARCANE_PASSIVE_CONSTANT : 0) + (s.critDamage.spiritWeapon ? SPIRIT_WEAPON_ALCH_CONSTANT : 0) + (b.grandmaster ? GRANDMASTER_CONSTANT[el] : 0);
}

export function calculateAlchDamage(s: AlchemySettings, spent = false) {
    const b = s.attackBuff;
    const buffState = {
        physicalPotionActive: b.potion,
        tripleEnchantActive: false,
        // 要害貫通無法與狀態支援的增加效果同時套用
        statusSupportActive: b.statusSupport && !s.independent.vitalPierce,
        strengthGatherActive: b.strengthGather,
        battlefieldActive: b.battlefieldPercent > 0,
        battlefieldPercent: b.battlefieldPercent,
        battleCryActive: false,
        battleCryReforgeLevel: 0,
        coefficientMultiplier: s.resonance ? RESONANCE_RATE : 1,
    };
    const buffed = (e: Element) => {
        const constant = calculateAlchConstant(s, e);
        // 屬性共鳴 ×1.03 乘在攻擊係數上（和藥水相乘，buff% 也吃），常數部分不乘（2026-10-27、10-29 實測）
        const base = s.alchDamage[e] - (spent ? s.energyBonus : 0) - constant;
        return calculateFinalMaxDamage(base, 0, constant, buffState);
    };
    const temp = calculateTempAlchDamage(s);
    const el = Object.fromEntries(ELEMENTS.map((e) => [e, buffed(e) + temp])) as Record<Element, number>;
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

/** 暴擊傷害％（含基礎 100%）= 250（100 + 暴擊 150）+ 一代宗師 10 + 精靈武器 15 + 鋼瓶 R + 套裝 + 圖騰 5 + 娃娃背包 + 農場 + 稱號 + 硬幣 + 其他（10/30 385% 實測） */
export function calculateCritDamagePercent(s: AlchemySettings): number {
    const cd = s.critDamage;
    return (
        250 +
        (cd.grade ? 10 : 0) +
        (cd.spiritWeapon ? 15 : 0) +
        cylinderReformRCrit(cd.reformR) +
        CRITICAL_DAMAGE_SET_BONUS[cd.setTier] +
        (cd.totem ? 5 : 0) +
        cd.dollBag +
        cd.farm +
        cd.title +
        cd.coin +
        cd.other +
        sumEventBuffs(s.eventBuffs, "criticalDamage")
    );
}

/** 才能額外％ = 拉狄卡的氣息 5 + 弱點分析 10 + 狂暴化 10 + 實體化 10（強化再 +15）+ 其他 */
export function calculateTalentExtraPercent(s: AlchemySettings): number {
    const t = s.talentSources;
    return (
        s.extra.talent +
        sumEventBuffs(s.eventBuffs, "talentExtraDamage") +
        (t.radica ? 5 : 0) +
        (s.spiritWeakness ? 10 : 0) +
        (t.spiritBerserk ? 10 : 0) +
        (t.spiritTransform ? 10 + (t.spiritTransformEnhance ? 15 : 0) : 0)
    );
}

/** 秘法額外％ = 布里萊赫的硬幣 + 不完美的空想王冠 3 + 月餅賦予接尾捲 1 × 個數 + 其他 */
export function calculateArcaneExtraPercent(s: AlchemySettings): number {
    const a = s.arcaneSources;
    return s.extra.arcane + a.coin + (a.crown ? 3 : 0) + a.mooncake + arcaneAwakeningPercent(s.awakeningLevel) + sumEventBuffs(s.eventBuffs, "arcaneExtraDamage");
}

/** 套裝帶來的通用額外%：暮光 +5%、日月的日蝕平均 */
export function calculateAlchemySetExtraPercent(s: AlchemySettings): number {
    if (s.equipSet === "twilight") return TWILIGHT_EXTRA_PERCENT;
    return calculateSunMoonBonus({ sunMoonActive: s.equipSet === "sunMoon", sunMoonTriggerSeconds: s.sunMoonTriggerSeconds, sunMoonFightSeconds: s.sunMoonFightSeconds }).extraDamagePercent;
}

/** 要害貫通%：套裝「要害貫通強化」或戶外套裝為 18% */
export const alchemyVitalPiercePercent = (s: AlchemySettings) => (s.sets.vitalPierce || s.equipSet === "outdoor" ? VITAL_PIERCE_ENHANCED_PERCENT : VITAL_PIERCE_PERCENT);

export function calculateCritRatePercent(s: AlchemySettings): number {
    return Math.min(100, Math.max(0, s.crit.panelRatePercent + sumEventBuffs(s.eventBuffs, "criticalRate")));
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
    const setExtra = calculateAlchemySetExtraPercent(s) / 100;
    const G = (s.extra.general + sumEventBuffs(s.eventBuffs, "extraDamage")) / 100 + setExtra + catalyst + sharpEye;
    const T = calculateTalentExtraPercent(s) / 100;
    const A = calculateArcaneExtraPercent(s) / 100;
    const vitalPierce = s.independent.vitalPierce ? alchemyVitalPiercePercent(s) / 100 : 0;
    // 連續攻擊以期望值計：機率 × 追加傷害
    const comboStrike = s.comboStrike.active ? comboStrikeStats(s.comboStrike.chanceSet, s.equipSet === "outdoor").percent / 100 : 0;
    const N = (s.independent.battleService ? 1.01 : 1) * (s.independent.sensePotion ? 1.03 : 1) * (1 + vitalPierce) * (1 + comboStrike) * (1 + s.independent.otherPercent / 100) * (1 + sumEventBuffs(s.eventBuffs, "finalDamage") / 100);
    const gNote = (catalyst ? `（含觸媒效應 ${pct(catalyst)}）` : "") + (sharpEye ? `（含暴擊時通用額外 ${pct(sharpEye)}）` : "");
    const fWeapon: Factor = { label: "武器額外（主手＋副手）", value: 1 + W };
    const fTalentExtra: Factor[] = [fWeapon, { label: "通用額外＋才能額外", value: 1 + G + T, note: `${pct(G)}${gNote} + ${pct(T)}` }];
    const fArcaneExtra: Factor[] = [fWeapon, { label: "通用額外＋秘法額外", value: 1 + G + A, note: `${pct(G)}${gNote} + ${pct(A)}` }];
    const fT: Factor = { label: "才能額外（只有才能部分）", value: 1 + T };
    // 黑暗聚能「鍊金術才能技能傷害增加」：獨立乘算，不和才能額外（拉狄卡的氣息等）同區；秘法技能只乘才能部分（2026-10-27～28 實測）
    const fTalentSkill: Factor = { label: "鍊金術才能技能傷害增加（黑暗聚能）", value: 1 + (s.darkCondensation * DARK_CONDENSATION_PER_LEVEL) / 100 };
    const fN: Factor = { label: "獨立加成（戰鬥服務、感應藥水、要害貫通、連續攻擊、其他）", value: N };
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
    // 技能倍率 = 基礎 + 細工 + 符文才能詞條 + 魔法陣（同區相加）
    const ratioBonus = (k: OghamTalentKey) => {
        const og = OGHAM_TALENT_FIELDS.find((f) => f.key === k)!;
        const circle = MAGIC_CIRCLE_FIELDS.find((f) => f.key === k);
        const ogham = Math.min(Math.max(s.oghamTalent[k], 0), og.full * COMBO_OGHAM_LINES);
        const level = circle ? Math.min(Math.max(s.magicCircles[circle.key], 0), MAGIC_CIRCLE_MAX_LEVEL) : 0;
        return (ogham + level * (circle?.perLevel ?? 0)) / 100;
    };
    const waterRatio = 0.607 + rf("waterCannon") * 0.006 + ratioBonus("waterCannon");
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
        const effect = Math.min(Math.max(c.crystals, 0), COMBO_MAX_CRYSTALS) * meta.perCrystal + c.oghamPercent / 100;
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

    push("waterCannon", [talentSkill("水炮", waterCannonCore)], "水鍊金術傷害·倍率·6.25·精通區·造雨·套裝·暴擊·(1+武器)·(1+通用+才能)");
    push("flamer", [talentSkill("火焰噴射", flamerCore(FLAMER_CHARGE, Math.floor(flamerHits(s))))], "火鍊金術傷害·倍率·5 集氣·精通區·套裝·段數（捨去小數）·暴擊·(1+武器)·(1+通用+才能)");
    // 元素波動 +25% 只加在高壓火爆本身，化學狂歡借用的高壓火爆部分不吃（2026-10-25 實測）
    const fElementWave: Factor = { label: "元素波動", value: s.elementWave ? 1.25 : 1 };
    push("heatBuster", [talentSkill("高壓火爆", [...heatBusterCore(), fElementWave])], "火鍊金術傷害·倍率·(1+武器加成)·元素波動·精通區·暴擊·(1+武器)·(1+通用+才能)");

    const condenseMultiplier = spiralCondenseMultiplier(s);
    const condense: Factor[] = condenseMultiplier === 1 ? [] : [{ label: "符文組合：凝聚", value: condenseMultiplier, note: `${s.oghamCombo.level} 級、衝擊 ${s.oghamCombo.impacts} 次` }];
    push(
        "spiral",
        arcaneSkill("spiral", "水炮部分（5 集氣）", waterCannonCore, [{ label: "地裂螺旋倍率", value: 10.8, note: "1080%" }, fRelic("spiral")], condense),
        "[水炮·(1+才能額外)·黑暗聚能 + 平均·1080%·遺物] × 凝聚 × 元素組合 × (1+武器)·(1+通用+秘法)",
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
        "第一次爆炸 [高壓火爆·(1+才能額外)·黑暗聚能 + 平均·900%·遺物] + 後續 (能量+1) 段 × [高壓火爆·(1+才能額外)·黑暗聚能 + 平均·900%·50%·遺物]，各 × 元素組合 × (1+武器)·(1+通用+秘法)",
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

/** 依存檔換算，但技能使用次數用指定的（裝備比較用目前分頁的次數） */
export function calculatePresetOutput(data: unknown, usage: Record<SkillId, number>) {
    const s = { ...mergeSettings(data), usage };
    return { skills: calculateAlchemy(s, "expected").skills, total: calculateTotalOutput(s) };
}

export interface EfficiencyRow {
    id: string;
    group: string;
    label: string;
    unit: string;
    /** 總輸出增幅（比例） */
    delta: number;
    /** 相當多少面板鍊金術傷害（四屬性各 +N） */
    equivalentAlch: number;
}

/** 傷害效益：在目前設定上把各項加 1 單位，量總輸出增幅，換算成「四屬性面板鍊金術傷害各 +N」 */
export function calculateEfficiency(s: AlchemySettings): EfficiencyRow[] {
    const base = calculateTotalOutput(s);
    if (base <= 0) return [];
    const gain = (tweak: (c: AlchemySettings) => void) => {
        const c = mergeSettings(JSON.parse(JSON.stringify(s)));
        tweak(c);
        return calculateTotalOutput(c) / base - 1;
    };
    const unitGain = gain((c) => ELEMENTS.forEach((e) => (c.alchDamage[e] += 1)));
    const items: { id: string; group: string; label: string; unit: string; can: boolean; tweak: (c: AlchemySettings) => void }[] = [
        { id: "alchAll", group: "鍊金術傷害", label: "四屬性鍊金術傷害", unit: "+1", can: true, tweak: (c) => ELEMENTS.forEach((e) => (c.alchDamage[e] += 1)) },
        ...ELEMENTS.map((e) => ({ id: `alch-${e}`, group: "鍊金術傷害", label: `${ELEMENT_LABELS[e]}鍊金術傷害`, unit: "+1", can: true, tweak: (c: AlchemySettings) => (c.alchDamage[e] += 1) })),
        { id: "critRate", group: "暴擊", label: "暴擊率", unit: "+1%", can: s.crit.panelRatePercent < 100, tweak: (c) => (c.crit.panelRatePercent += 1) },
        { id: "critDamage", group: "暴擊", label: "暴擊傷害", unit: "+1%", can: true, tweak: (c) => (c.critDamage.other += 1) },
        { id: "weapon", group: "額外傷害", label: "武器額外傷害", unit: "+1%", can: true, tweak: (c) => (c.extra.weaponMain += 1) },
        { id: "general", group: "額外傷害", label: "通用額外傷害", unit: "+1%", can: true, tweak: (c) => (c.extra.general += 1) },
        { id: "talent", group: "額外傷害", label: "才能額外傷害", unit: "+1%", can: true, tweak: (c) => (c.extra.talent += 1) },
        { id: "arcane", group: "額外傷害", label: "秘法額外傷害", unit: "+1%", can: true, tweak: (c) => (c.extra.arcane += 1) },
        { id: "independent", group: "額外傷害", label: "獨立加成", unit: "+1%", can: true, tweak: (c) => (c.independent.otherPercent += 1) },
        { id: "dark", group: "裝備", label: "黑暗聚能", unit: "+1 級", can: s.darkCondensation < DARK_CONDENSATION_MAX_LEVEL, tweak: (c) => (c.darkCondensation += 1) },
        ...ELEMENTS.map((e) => ({
            id: `mastery-${e}`,
            group: "裝備",
            label: `精通${ELEMENT_LABELS[e]}鍊金術 效率`,
            unit: "+1 級",
            can: s.masteryReforge[e] < MASTERY_REFORGE_MAX,
            tweak: (c: AlchemySettings) => (c.masteryReforge[e] += 1),
        })),
        ...REFORGE_FIELDS.map((f) => ({ id: `reforge-${f.key}`, group: "技能細工", label: f.label, unit: "+1 級", can: s.reforge[f.key] < f.max, tweak: (c: AlchemySettings) => (c.reforge[f.key] += 1) })),
        ...(["spiral", "chemical", "nightmare"] as ArcaneId[]).map((id) => ({
            id: `relic-${id}`,
            group: "穆利亞斯的遺物",
            label: SKILL_META.find((m) => m.id === id)!.label,
            unit: "+1 級",
            can: s.relic[id] < RELIC_MAX_LEVEL,
            tweak: (c: AlchemySettings) => (c.relic[id] += 1),
        })),
    ];
    return items
        .filter((it) => it.can)
        .map((it) => {
            const delta = gain(it.tweak);
            return { id: it.id, group: it.group, label: it.label, unit: it.unit, delta, equivalentAlch: unitGain > 0 ? delta / unitGain : 0 };
        })
        .filter((r) => r.delta > 0);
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
    withSet: (s, equipSet, sunMoonFightSeconds) => ({ ...s, equipSet, sunMoonFightSeconds }),
    total: calculateTotalOutput,
    ready: (s) => ELEMENTS.some((e) => s.alchDamage[e] > 0),
    emptyHint: "請先在「技能使用次數」分頁填次數。",
    note: "縱軸是總輸出增幅，其他設定維持目前值。細工的價值取決於「技能使用次數」。觸媒效應每 500 平均鍊金術傷害 +1%，跨過門檻時曲線會跳動。",
};
