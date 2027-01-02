import { comboCardAverage, createComboCard, readComboCardSlots, type ComboCardLayout, type ComboCardSlot } from "./comboCard";
import { EFFICIENCY_TOGGLE_UNIT, type EfficiencyRow } from "./efficiency";
import { armorBreakEffect, createArmorBreak, sharpWithVitalPierce, SHARP_LEVEL_MAX, type ArmorBreakState } from "../utils/protectionCompare";
import { sanitizeEventBuffs, sumEventBuffs, type EventBuff } from "./eventBuffs";
import { SET_STATS, type TradeoffModel } from "./statTradeoff";
import { ARCANE_EXTRA_LIMITS, calculateArcaneExtraDamagePercent, createArcaneExtraDamage, readArcaneExtraDamage, type ArcaneExtraDamageState } from "./arcaneExtra";
import { calculateSunMoonBonus, EQUIP_SETS } from "./mabinogiCombat";
import { calculateTalentExtraDamagePercent, createCombatBonuses, critDamagePercent, critRatePercent, fatalPiercePercent, finalIncreaseMultiplier, generalExtraPercent, getEquipSet, readCombatBonuses, withEquipSet, specialReformRCrit, specialReformSExtra, type CombatBonuses } from "./combatBonus";

/**
 * 魔法傷害計算器（2026-09-10 黑魔計算器公式）
 *
 * 公式代號沿用原作者：
 * A 魔攻｜B 技能倍率｜C 暴擊傷害｜精通區（技能加成＋精通箭系魔法＋精通屬性魔法，同區加算）
 * H 才能額外｜I 通用額外｜J 秘法額外（只有秘法技能）｜K 階級額外（武器評價）
 * L 黑魔連結（魔杖 10%／法杖 15%，黑暗聚能最多 +7%）｜M 閃電鏈／終傷／衰減｜N 其他獨立乘區
 *
 * 單次傷害 = A·B·(1+C)·(1−保護減傷) × 其餘乘區；期望值 = 沒暴擊 + (暴擊 − 沒暴擊) × 暴擊率（破防的「暴擊時通用額外傷害」只有暴擊時加）
 */

export type CritMode = "noCrit" | "crit" | "expected";
export type Element = "fire" | "lightning" | "ice";
export type WeaponType = "wand" | "staff";

export interface WeaponPreset {
    id: string;
    label: string;
    /** 武器評價（K 階級額外） */
    grade: number;
    /** 組合魔法終傷（R） */
    fusionFinal?: number;
    /** 精通屬性魔法（G） */
    elementMastery?: number;
    /** 中級魔法加成（E） */
    intermediate?: number;
    /** 雷擊終傷（M） */
    thunderFinal?: number;
}

export const WEAPON_PRESETS: Record<WeaponType, WeaponPreset[]> = {
    wand: [
        { id: "reaper_wand", label: "貓短杖（死神魔杖）", grade: 0.42, fusionFinal: 0.35 },
        { id: "soul_wand", label: "靈魂短杖（釋魂魔杖）", grade: 0.56, fusionFinal: 0.35 },
    ],
    staff: [
        // 法杖沒有副手，評價算兩次
        { id: "ruin_staff", label: "大杖（毀壞法杖）", grade: 0.84, elementMastery: 0.35 },
        { id: "soul_staff", label: "靈魂長杖（釋魂法杖）", grade: 1.12, intermediate: 0.35, thunderFinal: 0.1 },
    ],
};

export const OFF_HAND_OPTIONS = [
    { id: "reaper_book", label: "貓魔法書（死神魔法書，評價 42%）", grade: 0.42 },
    { id: "soul_book", label: "靈魂魔法書（釋魂魔法書，評價 56%）", grade: 0.56 },
] as const;
export type OffHandId = (typeof OFF_HAND_OPTIONS)[number]["id"];

export const ELEMENT_LABELS: Record<Element, string> = { fire: "火", lightning: "雷", ice: "冰" };
/** 賦予（1~3 級各 +1% 精通屬性魔法） */
export const GRANT_LABELS: Record<Element, string> = { fire: "伊弗烈特", lightning: "雷鳴", ice: "格里潘" };
export const GRANT_MAX_LEVEL = 3;

export const SPECIAL_REFORM_OPTIONS = [
    { id: "none", label: "無", extra: 0, crit: 0, soulOnly: false },
    { id: "S7", label: `S7（通用額外 +${specialReformSExtra(7)}%）`, extra: specialReformSExtra(7) / 100, crit: 0, soulOnly: false },
    { id: "R7", label: `R7（暴擊傷害 +${specialReformRCrit(7)}%）`, extra: 0, crit: specialReformRCrit(7), soulOnly: false },
    { id: "S8", label: `S8（通用額外 +${specialReformSExtra(8)}%）`, extra: specialReformSExtra(8) / 100, crit: 0, soulOnly: true },
    { id: "R8", label: `R8（暴擊傷害 +${specialReformRCrit(8)}%）`, extra: 0, crit: specialReformRCrit(8), soulOnly: true },
] as const;
/** 特殊改造 S1～S8 附帶的魔攻（已含在面板）；來源是美服 wiki，同頁其他數值和台服相同 */
const SPECIAL_REFORM_S_MAGIC_ATTACK = [90, 105, 125, 155, 190, 230, 270, 310];
const reformSMagicAttack = (id: string) => (id.startsWith("S") ? SPECIAL_REFORM_S_MAGIC_ATTACK[Number(id.slice(1)) - 1] : 0);
export type SpecialReformId = (typeof SPECIAL_REFORM_OPTIONS)[number]["id"];

export const PRIMARY_TITLE_OPTIONS = [
    { id: "none", label: "無" },
    { id: "fusion_master", label: "組合魔法大師（組合魔法 +5%）" },
    { id: "fire_master", label: "精通火魔法大師（精通火魔法 +10%）" },
    { id: "lightning_master", label: "精通雷魔法大師（精通雷魔法 +10%）" },
    { id: "ice_master", label: "精通冰魔法大師（精通冰魔法 +10%）" },
] as const;
export type PrimaryTitleId = (typeof PRIMARY_TITLE_OPTIONS)[number]["id"];

export const SECONDARY_TITLE_OPTIONS = [
    { id: "none", label: "無" },
    { id: "butterfly", label: "特別的夢幻之蝶（火焰倍率 +1%、精通箭系魔法 +15%、組合魔法 +5%）" },
    { id: "rowan", label: "蘿晚（精通火／雷／冰魔法各 +3%、通用額外 +1%）" },
    { id: "frieren", label: "芙莉蓮（通用額外 +1%）" },
] as const;
export type SecondaryTitleId = (typeof SECONDARY_TITLE_OPTIONS)[number]["id"];

/** 細工（鑑定）每級加成 */
export const REFORGE_FIELDS = [
    { key: "boltMastery", label: "精通箭系魔法", perLevel: "精通箭系魔法 +1%", max: 33 },
    { key: "fireMastery", label: "精通火魔法", perLevel: "精通火魔法 +0.5%", max: 33 },
    { key: "lightningMastery", label: "精通雷魔法", perLevel: "精通雷魔法 +0.5%", max: 33 },
    { key: "iceMastery", label: "精通冰魔法", perLevel: "精通冰魔法 +0.5%", max: 33 },
    { key: "fusion", label: "箭系組合傷害", perLevel: "組合魔法 +1%", max: 33 },
    { key: "fireBolt", label: "火焰大傷", perLevel: "倍率 +0.1%", max: 33 },
    { key: "lightningBolt", label: "雷矢大傷", perLevel: "倍率 +0.1%", max: 33 },
    { key: "lightningWandInfluence", label: "雷矢魔杖影響力", perLevel: "倍率 +0.03%", max: 33 },
    { key: "fireball", label: "火球大傷", perLevel: "倍率 +3%", max: 25 },
    { key: "thunder", label: "雷擊大傷", perLevel: "每段倍率 +0.5%（第 5 段加倍）", max: 25 },
    { key: "iceSpear", label: "冰刃大傷", perLevel: "每蓄倍率 +0.3%", max: 25 },
    { key: "toa", label: "信念解放大傷", perLevel: "倍率 +5%", max: 25 },
] as const;
export type ReforgeKey = (typeof REFORGE_FIELDS)[number]["key"];

export const MAGIC_CIRCLE_OPTIONS = [
    { key: "fusion", label: "組合魔法", perLevel: "組合魔法 +1%" },
    { key: "fireBolt", label: "火焰", perLevel: "倍率 +0.1%" },
    { key: "lightningBolt", label: "雷矢", perLevel: "倍率 +0.1%" },
    { key: "fireball", label: "火球", perLevel: "倍率 +5%" },
    { key: "thunder", label: "雷擊", perLevel: "每段倍率 +1%（第 5 段加倍）" },
    { key: "toa", label: "信念解放", perLevel: "倍率 +10%" },
] as const;
export type MagicCircleKey = (typeof MAGIC_CIRCLE_OPTIONS)[number]["key"];
export const MAGIC_CIRCLE_LIMIT = 3;
export const MAGIC_CIRCLE_MAX_LEVEL = 10;

/** 連續技卡片可選的技能（加在精通區），秘法技能不吃 */
export const COMBO_CARD_SKILLS = [
    { id: "fireBolt", label: "火焰" },
    { id: "lightningBolt", label: "雷矢" },
    { id: "thunder", label: "雷擊" },
    { id: "fireball", label: "火球" },
    { id: "iceSpear", label: "冰刃" },
] as const;
export type ComboCardSkill = (typeof COMBO_CARD_SKILLS)[number]["id"];
export const COMBO_CARD_LAYOUTS: readonly ComboCardLayout<ComboCardSkill>[] = [
    { label: "雷火雷火雷火", skills: ["lightningBolt", "fireBolt"] },
    { label: "雷火雷火火火", skills: ["lightningBolt", "fireBolt", "lightningBolt", "fireBolt", "fireBolt", "fireBolt"] },
];

/**
 * 組合魔法的平均加成 %：每發先算雷矢、再算火焰，輪到自己的格子才吃加成並前進一格。
 * 雷火雷火雷火 = 3 發一輪；雷火雷火火火 = 4 發一輪（都是 2027-01-01 台服實測）。
 */
export function comboCardFusionAverage(slots: readonly ComboCardSlot<ComboCardSkill>[]): { fireBolt: number; lightningBolt: number } {
    const own = slots.filter((x) => x.skill === "fireBolt" || x.skill === "lightningBolt");
    const sum = { fireBolt: 0, lightningBolt: 0 };
    if (!own.length) return sum;
    const casts = 60; // 1~6 的公倍數，剛好跑完整數輪
    let at = 0;
    for (let i = 0; i < casts; i++) {
        for (const bolt of ["lightningBolt", "fireBolt"] as const) {
            if (own[at].skill !== bolt) continue;
            sum[bolt] += own[at].percent;
            at = (at + 1) % own.length;
        }
    }
    return { fireBolt: sum.fireBolt / casts, lightningBolt: sum.lightningBolt / casts };
}

/** 遺物等級 0~10：龍焰 (5000% + 符文)×(1+2%×級)、閃電鏈 (555% + 符文)×(1+3%×級)；只乘基礎部分，不乘火球／雷矢部分 */
export const RELIC_MAX_LEVEL = 10;
export const WEAPON_FUSION_MAX_PERCENT = 100;

/** 黑暗聚能：魔法才能技能傷害（與黑魔同步合計）50 級 +7%，每級 7% ÷ 50 */
export const DARK_ERG_MAX_LEVEL = 50;

/**
 * 符文（Ogham）詞條：直接填遊戲內顯示的 % 合計（各符文同詞條相加）。
 * full = 一條滿級的傷害倍率增加 %（台服 prilus：秘法詞條 10 級、才能詞條 20 級滿級），最多 5 個符文 → 上限 full × 5。
 */
export const OGHAM_FIELDS = [
    { key: "dragonfire", label: "龍焰", full: 250 },
    { key: "chainLightning", label: "暗雷連結", full: 20 },
    { key: "blizzard", label: "寒冰送葬（每秒）", full: 35 },
    { key: "latentIgnition", label: "潛伏點燃", full: 300 },
    { key: "fireMastery", label: "精通火魔法", full: 1 },
    { key: "iceMastery", label: "精通冰魔法", full: 1 },
    { key: "lightningMastery", label: "精通雷魔法", full: 1 },
    { key: "boltMastery", label: "精通箭系魔法", full: 1 },
    { key: "lightningBolt", label: "雷矢", full: 2 },
    { key: "thunder", label: "雷擊（每段）", full: 0.5 },
    { key: "fireBolt", label: "火焰", full: 2 },
    { key: "fireball", label: "火球", full: 60 },
    { key: "iceSpear", label: "冰刃（每蓄）", full: 6 },
    { key: "fusion", label: "箭系組合魔法", full: 1 },
] as const;
export type OghamKey = (typeof OGHAM_FIELDS)[number]["key"];
export const OGHAM_MAX_LINES = 5;

/**
 * 符文組合（5 格只放得下一組）。點數 6~9 的數值取自台服 ogham.ts：
 * 凝冰：寒冰送葬整段傷害 ×115~130% 一次打出，凝冰解除時再追加最終傷害 55~70%；凝冰中（12 秒）龍焰、暗雷連結、箭系魔法、雷擊／冰刃／火球 ×125%
 * 解放：龍焰 ×116~125%，消耗 11 以上黑闇值時再追加最終傷害 50%
 * 潛伏點燃：激化 台服未開放，未加
 */
export const OGHAM_COMBO_OPTIONS = [
    { id: "none", label: "無" },
    { id: "frost", label: "寒冰送葬：凝冰（貝斯＋斯特拉夫＋烏利恩）" },
    { id: "liberation", label: "龍焰：解放（利什＋烏厄斯＋奧恩）" },
] as const;
export type OghamComboId = (typeof OGHAM_COMBO_OPTIONS)[number]["id"];
export const OGHAM_COMBO_POINTS = [6, 7, 8, 9];
/** 凝冰減益期間 ×125% 的技能 */
const FROST_BOOSTED: readonly string[] = ["fireBolt", "lightningBolt", "fusion", "thunder", "fireball", "iceSpear", "dragonfire", "chainLightning"];

export const SKILL_META = [
    { id: "fireBolt", label: "火焰", imageId: 30201, arcane: false },
    { id: "lightningBolt", label: "雷矢", imageId: 30101, arcane: false },
    { id: "fusion", label: "火-雷 組合魔法", imageId: 30452, arcane: false },
    { id: "thunder", label: "雷擊", imageId: 30102, arcane: false },
    { id: "fireball", label: "火球", imageId: 30202, arcane: false },
    { id: "iceSpear", label: "冰刃", imageId: 30302, arcane: false },
    { id: "dragonfire", label: "龍焰", imageId: 59040, arcane: true },
    { id: "chainLightning", label: "暗雷連結（閃電鏈）", imageId: 59041, arcane: true },
    { id: "blizzard", label: "寒冰送葬（暴風雪）", imageId: 59042, arcane: true },
    { id: "latentIgnition", label: "潛伏點燃", imageId: 59047, arcane: true },
] as const;
export type SkillId = (typeof SKILL_META)[number]["id"];

/** 技能使用次數樣本：使用者實戰紀錄（2027-01-02）；沒列的技能為 0 */
export const USAGE_SAMPLES: { id: string; label: string; counts: Partial<Record<SkillId, number>> }[] = [
    { id: "staff", label: "法杖（實戰）", counts: { thunder: 50, dragonfire: 6, latentIgnition: 2, blizzard: 2, chainLightning: 85 } },
];

/** 火焰／雷矢固定 5 蓄、冰刃（單獨施放）固定 5 蓄 */
const BOLT_CHARGES = 5;

/** 要害貫通（獨立乘區） */

export const MAGIC_EVENT_BUFF_STATS = [
    { id: "magicAttack", label: "魔法攻擊力", unit: "" },
    { id: "criticalDamage", label: "暴擊傷害", unit: "%" },
    { id: "criticalRate", label: "暴擊率上限", unit: "%" },
    { id: "extraDamage", label: "額外傷害", unit: "%" },
    { id: "talentExtraDamage", label: "才能額外傷害", unit: "%" },
    { id: "arcaneExtraDamage", label: "秘法額外傷害", unit: "%" },
    { id: "finalDamage", label: "最終傷害（獨立乘算）", unit: "%" },
] as const;
export type MagicEventBuffStat = (typeof MAGIC_EVENT_BUFF_STATS)[number]["id"];

export interface MagicSettings extends CombatBonuses {
    eventBuffs: EventBuff<MagicEventBuffStat>[];
    // A 魔攻
    panelMagicAttack: number;
    /** 面板魔攻裡有多少來自聖水（只用在聖水比較，不影響傷害） */
    holyWaterMagicAttack: number;
    spiritWeapon100: boolean; // 精武等級 100：+50 常數魔攻
    darkMagic: boolean; // 黑魔：+250 常數魔攻
    extraMagicAttack: number; // 寵物／秘藥／料理／機械包等臨時魔攻（吃魔攻係數）
    extraMagicAttackIncluded: boolean; // 面板已計入臨時魔攻與活動 Buff 的魔攻，不重複加
    arcaneGlove: boolean; // 秘術手套：+100 魔攻（與面板同區，吃魔攻係數）
    magAtkPotion: boolean; // 魔攻係數 ×1.2
    vivacePercent: number; // 活潑板魔法攻擊
    statusSupport: boolean; // +12%
    strengthGather: boolean; // +15%
    // 武器
    weaponType: WeaponType;
    weaponId: string;
    offHand: OffHandId;
    weaponFusionPercent: number; // 魔杖上的「箭系組合魔法傷害」詞條 %，獨立乘算
    erg50: boolean;
    darkErgLevel: number; // 黑暗聚能等級 0~50
    /** 韓服 2026/11/12 修正：閃電鏈的雷矢部分改吃黑魔連結＋黑暗聚能、雷擊改吃黑暗聚能。false = 修正前（台服現況） */
    lightningLinkFix: boolean;
    specialReform: SpecialReformId;
    // 稱號／套裝
    primaryTitle: PrimaryTitleId;
    secondaryTitle: SecondaryTitleId;
    magicWeaponMastery: boolean; // 魔法武器精通：精通箭系魔法 +150%
    sets: { fireEnhance: boolean; elementMastery: boolean; rosemaryGlove: boolean }; // 火焰強化（火焰 +15%）／精通屬性魔法傷害（火雷冰各 +15%）／迷迭香手套（冰 +15%）
    oghamPercent: Record<OghamKey, number>; // 各詞條 % 合計（舊版 ogham 存的是等級，改名讓舊存檔不被誤讀）
    oghamCombo: { id: OghamComboId; points: number; dorka11: boolean; frostUptimePercent: number };
    grants: Record<Element, number>;
    reforge: Record<ReforgeKey, number>;
    magicCircles: Record<MagicCircleKey, number>; // 0 = 未選
    relic: { dragonfire: number; chainLightning: number; blizzardSeconds: number }; // 寒冰送葬遺物只延長持續時間（秒），不影響傷害
    // 技能設定
    comboCardSlots: ComboCardSlot<ComboCardSkill>[];
    // 戰鬥狀態
    rain: boolean; // 雷雨 +20%
    chainDebuff: boolean; // 目標身上有閃電鏈
    iceSpearRange20: boolean; // 冰刃爆發範圍 20 級
    // 暴擊
    arcaneExtraDamage: ArcaneExtraDamageState;
    // 破防（魔法側，由破防面板提供）
    pierceLevel: number;
    armorBreak: ArmorBreakState;
    usage: Record<SkillId, number>;
}

export function createDefaultSettings(): MagicSettings {
    return {
        eventBuffs: [],
        panelMagicAttack: 1500,
        holyWaterMagicAttack: 0,
        spiritWeapon100: true,
        darkMagic: true,
        extraMagicAttack: 0,
        extraMagicAttackIncluded: false,
        arcaneGlove: false,
        magAtkPotion: false,
        vivacePercent: 0,
        statusSupport: true,
        strengthGather: true,
        weaponType: "wand",
        weaponId: "reaper_wand",
        offHand: "reaper_book",
        weaponFusionPercent: 0,
        erg50: true,
        darkErgLevel: 0,
        lightningLinkFix: false,
        specialReform: "none",
        primaryTitle: "none",
        secondaryTitle: "none",
        magicWeaponMastery: true,
        sets: { fireEnhance: false, elementMastery: false, rosemaryGlove: false },
        oghamPercent: Object.fromEntries(OGHAM_FIELDS.map((f) => [f.key, 0])) as Record<OghamKey, number>,
        oghamCombo: { id: "none", points: 9, dorka11: true, frostUptimePercent: 20 },
        grants: { fire: 0, lightning: 0, ice: 0 },
        reforge: Object.fromEntries(REFORGE_FIELDS.map((f) => [f.key, 0])) as Record<ReforgeKey, number>,
        magicCircles: Object.fromEntries(MAGIC_CIRCLE_OPTIONS.map((m) => [m.key, 0])) as Record<MagicCircleKey, number>,
        relic: { dragonfire: 0, chainLightning: 0, blizzardSeconds: 0 },
        comboCardSlots: createComboCard(),
        rain: false,
        chainDebuff: true,
        iceSpearRange20: false,
        ...createCombatBonuses({
            criticalRate: { baseCriticalRatePercent: 56.5 },
            criticalDamage: { farmModelPercent: 7, totemChoice: "critical_damage" },
        }),
        arcaneExtraDamage: createArcaneExtraDamage(),
        pierceLevel: 0,
        armorBreak: createArmorBreak(),
        usage: Object.fromEntries(SKILL_META.map((s) => [s.id, 0])) as Record<SkillId, number>,
    };
}

/** 讀檔用：只收預設設定裡存在、且型別相同的欄位（巢狀物件遞迴），其餘丟掉 */
export function mergeSettings(data: unknown): MagicSettings {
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
    const merged = merge(createDefaultSettings() as unknown as Record<string, unknown>, data) as unknown as MagicSettings;
    // 舊版只存「一個技能＋第幾下」→ 6 格都是該技能的滿值卡
    const combo = data as { comboCardSlots?: unknown; comboCard?: { skill?: unknown } | null } | null;
    merged.comboCardSlots = readComboCardSlots(combo?.comboCardSlots, COMBO_CARD_SKILLS) ?? createComboCard(COMBO_CARD_SKILLS.find((o) => o.id === combo?.comboCard?.skill)?.id);
    merged.weaponFusionPercent = Math.min(WEAPON_FUSION_MAX_PERCENT, Math.max(0, merged.weaponFusionPercent));
    merged.arcaneExtraDamage = readArcaneExtraDamage(data);
    Object.assign(merged, readCombatBonuses(data, createDefaultSettings()));
    if (!Object.prototype.hasOwnProperty.call(WEAPON_PRESETS, merged.weaponType)) merged.weaponType = "wand";
    const weapons = WEAPON_PRESETS[merged.weaponType];
    if (!weapons.some((w) => w.id === merged.weaponId)) merged.weaponId = weapons[0].id;
    if (!OFF_HAND_OPTIONS.some((o) => o.id === merged.offHand)) merged.offHand = OFF_HAND_OPTIONS[0].id;
    merged.eventBuffs = sanitizeEventBuffs((data as { eventBuffs?: unknown } | null)?.eventBuffs, MAGIC_EVENT_BUFF_STATS);
    return merged;
}

export function getWeapon(s: MagicSettings): WeaponPreset {
    return WEAPON_PRESETS[s.weaponType].find((w) => w.id === s.weaponId) ?? WEAPON_PRESETS[s.weaponType][0];
}

export interface Factor {
    label: string;
    /** 乘數（例如 1.35） */
    value: number;
    note?: string;
    /** 以整數顯示（魔攻、傷害），否則顯示為乘數 */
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
    locked?: string;
}

/** 日月效果的平均加成（只有套裝選日月時） */
export const calculateMagicSunMoon = (s: MagicSettings) => calculateSunMoonBonus(s.extraDamage);

/** 實際銳利（穿刺）等級 = 輸入值 + 要害貫通 1 */
export const magicPierceLevel = (s: MagicSettings) => sharpWithVitalPierce(s.pierceLevel, s.finalIncreaseDamage.fatalPierceActive);

const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
const product = (factors: Factor[]) => factors.reduce((p, f) => p * f.value, 1);

const calculateArmor = (s: MagicSettings) => armorBreakEffect(s.armorBreak, magicPierceLevel(s));

function calculateRun(s: MagicSettings, isCrit: boolean, critLabel: Factor) {
    const weapon = getWeapon(s);
    const isWand = s.weaponType === "wand";
    const isStaff = s.weaponType === "staff";
    const mc = (k: MagicCircleKey) => s.magicCircles[k] ?? 0;
    const rf = (k: ReforgeKey) => s.reforge[k] ?? 0;
    const reform = SPECIAL_REFORM_OPTIONS.find((o) => o.id === s.specialReform) ?? SPECIAL_REFORM_OPTIONS[0];
    const butterfly = s.secondaryTitle === "butterfly";
    const rowan = s.secondaryTitle === "rowan";
    const armor = calculateArmor(s);

    const magicAttack = calculateMagicAttack(s);
    const critDamagePercent = calculateCritDamagePercent(s);
    const critFactor: Factor = { ...critLabel, value: isCrit ? critDamagePercent / 100 : 1 };

    // ── 精通 ──
    /** 符文詞條加成（倍率，0.01 = 1%） */
    const og = (k: OghamKey) => {
        const f = OGHAM_FIELDS.find((x) => x.key === k)!;
        return Math.min(Math.max(s.oghamPercent[k] ?? 0, 0), f.full * OGHAM_MAX_LINES) / 100;
    };
    const boltMasteryBase = 0.15 + rf("boltMastery") * 0.01 + (s.magicWeaponMastery ? 1.5 : 0) + og("boltMastery"); // 不含特別的夢幻之蝶
    const butterflyBolt = butterfly ? 0.15 : 0;
    const elementMastery = (el: Element, withMasterTitle: boolean) =>
        0.15 +
        rf(`${el}Mastery` as ReforgeKey) * 0.005 +
        (s.sets.elementMastery ? 0.15 : 0) +
        (el === "ice" && s.sets.rosemaryGlove ? 0.15 : 0) +
        og(`${el}Mastery` as OghamKey) +
        (weapon.elementMastery ?? 0) +
        (withMasterTitle && s.primaryTitle === `${el}_master` ? 0.1 : 0) +
        (rowan ? 0.03 : 0) +
        s.grants[el] * 0.01;
    const comboBonus = (id: ComboCardSkill) => comboCardAverage(s.comboCardSlots, id) / 100;

    // ── H／I／J／K／L／N ──
    const eventBuff = (stat: MagicEventBuffStat) => sumEventBuffs(s.eventBuffs, stat);
    const H = (calculateTalentExtraDamagePercent(s.extraDamage) + eventBuff("talentExtraDamage")) / 100;
    const sharpEye = isCrit ? armor.critExtra : 0;
    const I =
        (generalExtraPercent(s, s.vivacePercent) + eventBuff("extraDamage")) / 100 +
        reform.extra +
        (rowan || s.secondaryTitle === "frieren" ? 0.01 : 0) +
        sharpEye;
    const J = (calculateArcaneExtraDamagePercent(s.arcaneExtraDamage) + eventBuff("arcaneExtraDamage")) / 100;
    const K = calculateRankExtra(s);
    const linkBase = isWand ? 0.1 : 0.15;
    const darkErg = (0.07 * Math.min(Math.max(s.darkErgLevel, 0), DARK_ERG_MAX_LEVEL)) / DARK_ERG_MAX_LEVEL;
    const N = finalIncreaseMultiplier(s) * (1 + eventBuff("finalDamage") / 100);
    const ergStaff = isStaff && s.erg50 ? 0.1 : 0;
    const intermediate = weapon.intermediate ?? 0;

    const iNote = sharpEye ? `（含暴擊時通用額外 ${pct(sharpEye)}）` : "";
    const fA: Factor = { label: "A 魔攻", value: magicAttack, int: true };
    const fHI: Factor = { label: "H+I 才能＋通用額外", value: 1 + H + I, note: `${pct(H)} + ${pct(I)}${iNote}` };
    const fH: Factor = { label: "H 才能額外（獨立）", value: 1 + H };
    const fIJ: Factor = { label: "I+J 通用＋秘法額外", value: 1 + I + J, note: `${pct(I)} + ${pct(J)}${iNote}` };
    const fK: Factor = { label: "K 階級額外（武器評價）", value: 1 + K };
    const fLErg: Factor = { label: "L 黑魔連結", value: 1 + linkBase + darkErg, note: darkErg ? `含黑暗聚能 ${pct(darkErg)}` : undefined };
    const fLNoErg: Factor = { label: "L 黑魔連結（不含黑暗聚能）", value: 1 + linkBase };
    const fN: Factor = { label: "N 其他獨立加成", value: N };
    const fTaken: Factor = { label: "所受傷害增加（破防）", value: 1 + armor.damageTaken };
    const fD: Factor = { label: "D 聚能（法杖 S50）", value: 1 + ergStaff };
    const fE: Factor = { label: "E 中級魔法（靈魂長杖）", value: 1 + intermediate };
    const chainM = (bonus: number): Factor => ({ label: "M 閃電鏈", value: s.chainDebuff ? 1 + bonus : 1 });

    /** 傷害 = 各乘區 × (1−保護減傷) × (1+所受傷害增加)；秘法技能的技能部分穿刺效果加倍 */
    const part = (label: string, pre: Factor[], post: Factor[], doublePierce = false): DamagePart => {
        const reduction = doublePierce ? armor.double : armor.single;
        const factors: Factor[] = [
            ...pre,
            ...(reduction ? [{ label: `保護減傷${doublePierce ? "（雙倍穿刺）" : ""}`, value: 1 - reduction, note: pct(reduction) }] : []),
            ...post,
            ...(armor.damageTaken ? [fTaken] : []),
        ];
        return { label, damage: product(factors), factors };
    };

    // ── 火焰 ──（倍率每蓄 +0.2%，照 excel 不分武器屬性）
    const fireBoltRatio = 0.3 + (rf("fireBolt") + mc("fireBolt")) * 0.001 + 0.002 * BOLT_CHARGES + (butterfly ? 0.01 : 0) + og("fireBolt");
    const fireBoltPart = (label: string, combo: number) => {
        const bonus = (s.sets.fireEnhance ? 0.15 : 0) + combo;
        const F = boltMasteryBase + butterflyBolt;
        const G = elementMastery("fire", true);
        return part(
            label,
            [fA, { label: "B 火焰倍率", value: fireBoltRatio, note: pct(fireBoltRatio) }, { label: "D 蓄集", value: 6.5, note: "5 蓄" }, critFactor],
            [fLErg, { label: "E+F+G 精通區", value: 1 + bonus + F + G, note: `火焰加成 ${pct(bonus)} + 精通箭系魔法 ${pct(F)} + 精通火魔法 ${pct(G)}` }, fHI, fK, chainM(0.1), fN],
        );
    };

    // ── 雷矢（雷雨只放大精通區的一部分：5 蓄 28% 與特別的夢幻之蝶不吃雷雨） ──
    const lightningBoltRatio = 0.4 + (rf("lightningBolt") + mc("lightningBolt")) * 0.001 + (isWand ? 0.002 : 0) + rf("lightningWandInfluence") * 0.0003 + og("lightningBolt");
    const lightningMasteryZone = (combo: number): Factor => {
        const rain = s.rain ? 0.2 : 0;
        const affected = combo + boltMasteryBase + elementMastery("lightning", true);
        const exempt = 0.28 + butterflyBolt; // 5 蓄加成
        return {
            label: "D·(E+F+G) 雷雨＋精通區",
            value: (1 + rain) * (1 + affected) + exempt,
            note: `(1+雷雨 ${pct(rain)}) × (1+${pct(affected)}) + 不吃雷雨 ${pct(exempt)}`,
        };
    };
    const fLightningRatio: Factor = { label: "B 雷矢倍率", value: lightningBoltRatio, note: pct(lightningBoltRatio) };
    const lightningBoltPart = (label: string, combo: number) =>
        part(label, [fA, fLightningRatio, critFactor], [fLErg, lightningMasteryZone(combo), fHI, fK, chainM(0.1), fN]);

    // ── 火球／冰刃／雷擊（中級魔法） ──
    const fireballRatio = 10.1 + rf("fireball") * 0.03 + mc("fireball") * 0.05 + og("fireball");
    const iceSpearPerCharge = 1.3 + rf("iceSpear") * 0.003 + og("iceSpear");
    const iceSpearRatio = BOLT_CHARGES * iceSpearPerCharge;
    // 5 段合計：第 5 段是前 4 段的 2 倍，加成也一起加倍，所以共 6 份（細工經 2026-12-30 台服實測；魔法陣、符文比照細工）
    const thunderRatio = (2 + mc("thunder") * 0.01 + rf("thunder") * 0.005 + og("thunder")) * 6;
    const intermediatePart = (label: string, ratioLabel: string, ratio: number, el: Element, combo: number, extra: Factor[] = [], fL: Factor = fLErg) =>
        part(
            label,
            [fA, { label: ratioLabel, value: ratio, note: pct(ratio) }, critFactor],
            [
                fL,
                fD,
                { label: "F+G 精通區", value: 1 + combo + elementMastery(el, true), note: `連擊卡 ${pct(combo)} + 精通${ELEMENT_LABELS[el]}魔法 ${pct(elementMastery(el, true))}` },
                fHI,
                fK,
                fE,
                ...extra,
                fN,
            ],
        );

    // ── 秘法：技能部分（雙倍穿刺、黑魔連結兩次、才能額外獨立）＋ 基礎部分（不吃精通屬性魔法大師稱號與黑暗聚能） ──
    const arcaneSpellPart = (label: string, ratioLabel: string, ratio: number, el: Element, extra: Factor[] = []) =>
        part(
            label,
            [fA, { label: ratioLabel, value: ratio, note: pct(ratio) }, critFactor],
            [fLErg, { label: "L 黑魔連結（第二次）", value: 1 + linkBase }, fD, { label: `G 精通${ELEMENT_LABELS[el]}魔法`, value: 1 + elementMastery(el, true) }, fIJ, fH, fK, fE, ...extra, fN],
            true,
        );
    const arcaneBasePart = (label: string, ratioLabel: string, ratio: number, el: Element, extra: Factor[] = []) =>
        part(
            label,
            [fA, { label: ratioLabel, value: ratio, note: pct(ratio) }, critFactor],
            [fLNoErg, { label: `G 精通${ELEMENT_LABELS[el]}魔法（不含精通${ELEMENT_LABELS[el]}魔法大師）`, value: 1 + elementMastery(el, false) }, fIJ, fK, ...extra, fN],
        );

    const skills: SkillResult[] = [];
    // ── 符文組合：乘在技能每個部分的最後 ──
    const combo = s.oghamCombo;
    const step = Math.min(Math.max(combo.points, 6), 9) - 6;
    const comboFactors = (id: SkillId): Factor[] => {
        const out: Factor[] = [];
        if (combo.id === "frost") {
            if (id === "blizzard") {
                const hit = 1.15 + 0.05 * step;
                const burst = 0.55 + 0.05 * step;
                out.push({ label: "凝冰：整段合計一次打出 × 解除追加", value: hit * (1 + burst), note: `${pct(hit)} × (1 + ${pct(burst)})` });
            }
            const uptime = Math.min(Math.max(combo.frostUptimePercent, 0), 100) / 100;
            if (FROST_BOOSTED.includes(id) && uptime > 0) out.push({ label: "凝冰減益 ×125%（依期間比例平均）", value: 1 + 0.25 * uptime, note: `期間比例 ${pct(uptime)}` });
        }
        if (combo.id === "liberation" && id === "dragonfire") {
            out.push({ label: "解放", value: 1.16 + 0.03 * step, note: pct(1.16 + 0.03 * step) });
            if (combo.dorka11) out.push({ label: "解放：消耗 11 以上黑闇值追加 50%", value: 1.5 });
        }
        return out;
    };
    const push = (id: SkillId, rawParts: DamagePart[], formula: string, locked?: string) => {
        const m = SKILL_META.find((x) => x.id === id)!;
        const extra = comboFactors(id);
        const parts = extra.length ? rawParts.map((p) => ({ ...p, damage: p.damage * product(extra), factors: [...p.factors, ...extra] })) : rawParts;
        skills.push({ id, label: m.label, imageId: m.imageId, damage: parts.reduce((sum, p) => sum + p.damage, 0), parts, formula, locked });
    };

    push("fireBolt", [fireBoltPart("火焰", comboBonus("fireBolt"))], "A·B·D·(1+C)·(1+L)·(1+E+F+G)·(1+H+I)·(1+K)·(1+M)·N");
    push("lightningBolt", [lightningBoltPart("雷矢", comboBonus("lightningBolt"))], "A·B·(1+C)·(1+L)·(1+D)(1+E+F+G)·(1+H+I)·(1+K)·(1+M)·N");

    // ── 組合魔法 = 0.85 × (火焰 + 雷矢) × (1+O)(1+P)(1+Q)(1+R)；連續技卡片加在火焰、雷矢各自的精通區 ──
    const fusionCombo = comboCardFusionAverage(s.comboCardSlots);
    const X = fireBoltPart("", fusionCombo.fireBolt / 100).damage;
    const Y = lightningBoltPart("", fusionCombo.lightningBolt / 100).damage;
    const O = 0.3 + (rf("fusion") + mc("fusion")) * 0.01 + (butterfly ? 0.05 : 0) + og("fusion");
    const fusionFactors: Factor[] = [
        { label: "火焰 + 雷矢（含連續技卡片平均）", value: X + Y, int: true, note: `${Math.round(X).toLocaleString()} + ${Math.round(Y).toLocaleString()}` },
        { label: "Q 聚能（魔杖 S50）", value: isWand && s.erg50 ? 1.1 : 1 },
        { label: "R 終傷（貓短杖／靈魂短杖）", value: 1 + (weapon.fusionFinal ?? 0) },
        { label: "武器詞條：箭系組合魔法傷害", value: 1 + (isWand ? s.weaponFusionPercent : 0) / 100 },
        { label: "P 組合魔法大師", value: s.primaryTitle === "fusion_master" ? 1.05 : 1 },
        { label: "O 組合傷害加成", value: 1 + O },
        { label: "組合係數", value: 0.85 },
    ];
    push(
        "fusion",
        [{ label: "組合魔法", damage: product(fusionFactors), factors: fusionFactors }],
        "0.85·(火焰+雷矢)·(1+O)·(1+P)·(1+Q)·(1+R)·(1+武器詞條)",
        isStaff ? "法杖無法施放組合魔法" : undefined,
    );

    push(
        "thunder",
        [
            intermediatePart(
                "雷擊（5 段合計）",
                "B 雷擊倍率（5 段合計）",
                thunderRatio,
                "lightning",
                comboBonus("thunder"),
                [{ label: "M 終傷（靈魂長杖）", value: 1 + (weapon.thunderFinal ?? 0) }],
                // 韓服 11/12 修正前，雷擊不吃黑暗聚能
                s.lightningLinkFix ? fLErg : fLNoErg,
            ),
        ],
        "A·B·(1+C)·(1+L)·(1+D)·(1+F+G)·(1+H+I)·(1+K)·(1+E)·(1+M)·N",
    );
    push("fireball", [intermediatePart("火球（5 蓄）", "B 火球倍率", fireballRatio, "fire", comboBonus("fireball"))], "A·B·(1+C)·(1+L)·(1+D)·(1+F+G)·(1+H+I)·(1+K)·(1+E)·N");
    push(
        "iceSpear",
        [intermediatePart("冰刃（5 蓄）", "B 冰刃倍率", iceSpearRatio, "ice", comboBonus("iceSpear"))],
        "A·B·(1+C)·(1+L)·(1+D)·(1+F+G)·(1+H+I)·(1+K)·(1+E)·N",
    );

    // 龍焰：閃電鏈 +30% 火球部分與基礎部分都乘（陸服實測文章，獨立一區）
    // 遺物乘在（基礎倍率 + 符文詞條）外層（使用者 2026-12-24 決定）
    const dragonfireRatio = (50 + og("dragonfire")) * (1 + s.relic.dragonfire * 0.02);
    push(
        "dragonfire",
        [
            arcaneSpellPart("火球部分", "B1 火球倍率", fireballRatio, "fire", [chainM(0.3)]),
            arcaneBasePart("龍焰基礎部分", "B2 龍焰倍率", dragonfireRatio, "fire", [chainM(0.3)]),
        ],
        "火球部分 + 龍焰基礎部分",
    );

    const chainRatio = (5.55 + og("chainLightning")) * (1 + s.relic.chainLightning * 0.03);
    push(
        "chainLightning",
        [
            // 韓服 11/12 修正前，雷矢部分不吃黑魔連結（魔法才能技能增傷）與黑暗聚能
            part("雷矢部分", [fA, fLightningRatio, critFactor], [...(s.lightningLinkFix ? [fLErg] : []), lightningMasteryZone(0), fIJ, fH, fK, fN], true),
            arcaneBasePart("閃電鏈基礎部分", "B2 閃電鏈倍率", chainRatio, "lightning"),
        ],
        "雷矢部分 + 閃電鏈基礎部分（不吃閃電鏈自身加成）",
    );

    // 暴風雪：中心衰減兩部分都吃；閃電鏈只加箭系魔法與龍焰（技能說明），寒冰送葬不吃
    const blizzardM: Factor = { label: "M 中心衰減", value: 1 - (s.iceSpearRange20 ? 0.0071 : 0.0082) };
    push(
        "blizzard",
        [
            arcaneSpellPart("冰刃部分（1 蓄）", "B1 冰刃倍率", iceSpearPerCharge, "ice", [blizzardM]),
            arcaneBasePart("暴風雪基礎部分", "B2 暴風雪倍率", 8.6 + og("blizzard"), "ice", [blizzardM]),
        ],
        "冰刃部分 + 暴風雪基礎部分",
    );

    const toaRatio = 16.2 + rf("toa") * 0.05 + mc("toa") * 0.1;
    push(
        "latentIgnition",
        [
            part(
                "潛伏點燃",
                [fA, { label: "B 信念解放×8 + 潛伏點燃 6500%", value: toaRatio * 8 + 65 + og("latentIgnition"), note: `信念解放 ${pct(toaRatio)}` }, critFactor],
                [fLNoErg, { label: "G 精通火魔法（不含精通火魔法大師）", value: 1 + elementMastery("fire", false) }, fIJ, fK, fN],
            ),
        ],
        "A·(B1×8+B2)·(1+C)·(1+L)·(1+G)·(1+I+J)·(1+K)·N",
    );

    return {
        skills,
        boltMastery: boltMasteryBase + butterflyBolt,
        elementMastery: { fire: elementMastery("fire", true), lightning: elementMastery("lightning", true), ice: elementMastery("ice", true) },
        talentExtra: H,
        generalExtra: I,
        arcaneExtra: J,
        rankExtra: K,
        darkLink: linkBase + darkErg,
        independent: N,
    };
}

/** A 最終魔攻（照 excel 逐步無條件捨去）：(常數魔攻 + (面板 − 常數 + 臨時魔攻) × 係數) × (1+活潑×係數) × (1+狀態支援×係數) × (1+力量團聚×係數) */
export function calculateMagicAttack(s: MagicSettings): number {
    const constAtk = (s.spiritWeapon100 ? 50 : 0) + (s.darkMagic ? 250 : 0);
    const coeff = s.magAtkPotion ? 1.2 : 1;
    const extra = s.extraMagicAttackIncluded ? 0 : s.extraMagicAttack + sumEventBuffs(s.eventBuffs, "magicAttack");
    let atk = Math.floor(constAtk + (s.panelMagicAttack - constAtk + extra + (s.arcaneGlove ? 100 : 0) + calculateMagicSunMoon(s).magicAttack) * coeff);
    atk = Math.floor(atk * (1 + (s.vivacePercent / 100) * coeff));
    // 要害貫通無法與狀態支援的增加效果同時套用
    atk = Math.floor(atk * (1 + (s.statusSupport && !s.finalIncreaseDamage.fatalPierceActive ? 0.12 : 0) * coeff));
    return Math.floor(atk * (1 + (s.strengthGather ? 0.15 : 0) * coeff));
}

export function calculateCritRatePercent(s: MagicSettings): number {
    return Math.min(100, critRatePercent(s) + sumEventBuffs(s.eventBuffs, "criticalRate"));
}

/** 暴擊傷害％（含基礎 100% 與活動 Buff） */
export function calculateCritDamagePercent(s: MagicSettings): number {
    const reform = SPECIAL_REFORM_OPTIONS.find((o) => o.id === s.specialReform) ?? SPECIAL_REFORM_OPTIONS[0];
    return critDamagePercent(s, reform.crit) + sumEventBuffs(s.eventBuffs, "criticalDamage");
}

/** K 階級額外 = 武器評價：魔杖 = 主手 + 副手魔法書；法杖 = 主手評價兩倍（已含在 grade） */
export function calculateRankExtra(s: MagicSettings): number {
    const offHand = s.weaponType === "wand" ? (OFF_HAND_OPTIONS.find((o) => o.id === s.offHand)?.grade ?? 0) : 0;
    return getWeapon(s).grade + offHand;
}

export function calculateMagic(s: MagicSettings, critMode: CritMode = "expected") {
    const critRatePercent = calculateCritRatePercent(s);
    const critDamagePercent = calculateCritDamagePercent(s);
    const rate = critRatePercent / 100;
    const labels: Record<CritMode, Factor> = {
        noCrit: { label: "C 暴擊", value: 1, note: "沒暴擊" },
        crit: { label: "C 暴擊", value: 1, note: `暴擊 ${critDamagePercent}%` },
        expected: { label: "C 暴擊（以下為暴擊時的乘區）", value: 1, note: `期望值 = 沒暴擊 + (暴擊 − 沒暴擊) × 暴擊率 ${critRatePercent}%` },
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
        magicAttack: calculateMagicAttack(s),
        critRatePercent,
        critDamagePercent,
        critMultiplier: critMode === "noCrit" ? 1 : critMode === "crit" ? critDamagePercent / 100 : 1 + rate * (critDamagePercent / 100 - 1),
        armor: calculateArmor(s),
        skills,
    };
}

/** 總輸出 = Σ 單次傷害（期望值）× 使用次數；鎖定的技能不計 */
export function calculateTotalOutput(s: MagicSettings): number {
    return calculateMagic(s, "expected").skills.reduce((sum, sk) => sum + (sk.locked ? 0 : sk.damage * (s.usage[sk.id] ?? 0)), 0);
}

/** 依存檔換算，但技能使用次數與破防目標用目前的，裝備比較才有相同基準 */
export function calculatePresetOutput(data: unknown, current: Pick<MagicSettings, "usage" | "armorBreak">) {
    const s = { ...mergeSettings(data), usage: current.usage, armorBreak: current.armorBreak };
    return { skills: calculateMagic(s, "expected").skills, total: calculateTotalOutput(s) };
}


/**
 * 傷害效益：在目前設定上把各項加 1 單位，量總輸出增幅，換算成面板魔攻。
 * 開關只列目前沒開的，量整組切換後的淨值（要害貫通會失去狀態支援、換稱號會失去原稱號），所以可能是負的。
 */
export function calculateEfficiency(s: MagicSettings): EfficiencyRow[] {
    const base = calculateTotalOutput(s);
    if (base <= 0) return [];
    type Tweak = (c: MagicSettings) => void;
    /** sampleUnits：tweak 一次加了幾單位，除回 1 單位（最終魔攻逐步捨去小數，只加 1 單位會忽大忽小） */
    type Item = { id: string; group: string; label: string; unit: string; can: boolean; tweak: Tweak; sampleUnits?: number };
    const gain = ({ tweak, sampleUnits = 1 }: Pick<Item, "tweak" | "sampleUnits">) => {
        const c = mergeSettings(JSON.parse(JSON.stringify(s)));
        tweak(c);
        return (calculateTotalOutput(c) / base - 1) / sampleUnits;
    };
    const toggle = (id: string, group: string, label: string, on: boolean, tweak: Tweak): Item => ({ id, group, label, unit: EFFICIENCY_TOGGLE_UNIT, can: !on, tweak });
    const buff = (id: MagicEventBuffStat, group: string, label: string, can = true): Item => ({
        id,
        group,
        label,
        unit: "+1%",
        can,
        tweak: (c) => c.eventBuffs.push({ stat: id, value: 1, active: true }),
    });
    const isSoulWeapon = s.weaponId.startsWith("soul_");
    const circleCount = MAGIC_CIRCLE_OPTIONS.filter((m) => s.magicCircles[m.key] > 0).length;
    const magicAttack: Item = { id: "magicAttack", group: "魔攻", label: "面板魔攻", unit: "+1", can: true, tweak: (c) => (c.panelMagicAttack += 100), sampleUnits: 100 };
    const items: Item[] = [
        magicAttack,
        { id: "vivace", group: "魔攻", label: "活潑板魔法攻擊", unit: "+1%", can: true, tweak: (c) => (c.vivacePercent += 10), sampleUnits: 10 },
        toggle("arcaneGlove", "魔攻", "秘術手套（魔攻 +100，面板沒穿時）", s.arcaneGlove, (c) => (c.arcaneGlove = true)),
        toggle("potion", "魔攻", "魔法攻擊力增加藥水（×1.2）", s.magAtkPotion, (c) => (c.magAtkPotion = true)),
        toggle("status", "魔攻", "狀態支援（+12%）", s.statusSupport, (c) => (c.statusSupport = true)),
        toggle("gather", "魔攻", "力量團聚（+15%）", s.strengthGather, (c) => (c.strengthGather = true)),
        buff("criticalRate", "暴擊", "暴擊率上限", calculateCritRatePercent(s) < 100),
        buff("criticalDamage", "暴擊", "暴擊傷害"),
        toggle("critSpirit", "暴擊", "精靈武器（暴擊傷害 +15%）", s.criticalDamage.spiritWeaponCritActive, (c) => (c.criticalDamage.spiritWeaponCritActive = true)),
        buff("extraDamage", "額外傷害", "通用額外傷害"),
        buff("talentExtraDamage", "額外傷害", "才能額外傷害"),
        buff("arcaneExtraDamage", "額外傷害", "秘法額外傷害"),
        { id: "awakening", group: "額外傷害", label: "秘法覺醒", unit: "+1 級", can: s.arcaneExtraDamage.awakeningLevel < ARCANE_EXTRA_LIMITS.awakeningLevel, tweak: (c) => (c.arcaneExtraDamage.awakeningLevel += 1) },
        buff("finalDamage", "額外傷害", "獨立加成"),
        { id: "darkErg", group: "武器", label: "黑暗聚能", unit: "+1 級", can: s.darkErgLevel < DARK_ERG_MAX_LEVEL, tweak: (c) => (c.darkErgLevel += 1) },
        { id: "pierce", group: "武器", label: "穿刺等級（需套用破防）", unit: "+1 級", can: s.pierceLevel < SHARP_LEVEL_MAX, tweak: (c) => (c.pierceLevel += 1) },
        toggle("erg50", "武器", "聚能 S50", s.erg50, (c) => (c.erg50 = true)),
        ...SPECIAL_REFORM_OPTIONS.filter((o) => o.id !== "none" && (!o.soulOnly || isSoulWeapon)).map((o) =>
            toggle(`reform-${o.id}`, "武器", `特殊改造 ${o.label}（取代目前）`, s.specialReform === o.id, (c) => (c.specialReform = o.id)),
        ),
        ...REFORGE_FIELDS.map((f): Item => ({ id: `reforge-${f.key}`, group: "細工", label: f.label, unit: "+1 級", can: s.reforge[f.key] < f.max, tweak: (c) => (c.reforge[f.key] += 1) })),
        ...(["fire", "lightning", "ice"] as Element[]).map((el): Item => ({
            id: `grant-${el}`,
            group: "賦予",
            label: `${GRANT_LABELS[el]}（精通${ELEMENT_LABELS[el]}魔法）`,
            unit: "+1 級",
            can: s.grants[el] < GRANT_MAX_LEVEL,
            tweak: (c) => (c.grants[el] += 1),
        })),
        ...MAGIC_CIRCLE_OPTIONS.map((m): Item => ({
            id: `circle-${m.key}`,
            group: "魔法陣",
            label: m.label,
            unit: "+1 級",
            can: s.magicCircles[m.key] > 0 ? s.magicCircles[m.key] < MAGIC_CIRCLE_MAX_LEVEL : circleCount < MAGIC_CIRCLE_LIMIT,
            tweak: (c) => (c.magicCircles[m.key] += 1),
        })),
        ...(["dragonfire", "chainLightning"] as const).map((id): Item => ({
            id: `relic-${id}`,
            group: "秘法遺物",
            label: SKILL_META.find((m) => m.id === id)!.label,
            unit: "+1 級",
            can: s.relic[id] < RELIC_MAX_LEVEL,
            tweak: (c) => (c.relic[id] += 1),
        })),
        ...OGHAM_FIELDS.map((f): Item => ({
            id: `ogham-${f.key}`,
            group: "符文詞條（一條滿級）",
            label: f.label,
            unit: `+${f.full}%`,
            can: s.oghamPercent[f.key] + f.full <= f.full * OGHAM_MAX_LINES,
            tweak: (c) => (c.oghamPercent[f.key] += f.full),
        })),
        ...OGHAM_COMBO_OPTIONS.filter((o) => o.id !== "none").map((o) =>
            toggle(`combo-${o.id}`, "符文組合", `${o.label.split("（")[0]}（${s.oghamCombo.points} 點）`, s.oghamCombo.id === o.id, (c) => (c.oghamCombo.id = o.id)),
        ),
        ...PRIMARY_TITLE_OPTIONS.filter((o) => o.id !== "none").map((o) => toggle(`title1-${o.id}`, "第一稱號（取代目前）", o.label, s.primaryTitle === o.id, (c) => (c.primaryTitle = o.id))),
        ...SECONDARY_TITLE_OPTIONS.filter((o) => o.id !== "none").map((o) => toggle(`title2-${o.id}`, "第二稱號（取代目前）", o.label, s.secondaryTitle === o.id, (c) => (c.secondaryTitle = o.id))),
        ...EQUIP_SETS.filter((o) => o.id !== "none").map((o) => toggle(`set-${o.id}`, "套裝效果", `${o.label}套裝（取代目前套裝）`, getEquipSet(s.extraDamage) === o.id, (c) => (c.extraDamage = withEquipSet(c.extraDamage, o.id)))),
        toggle("set-fire", "套裝效果", "火焰強化（+15%）", s.sets.fireEnhance, (c) => (c.sets.fireEnhance = true)),
        toggle("set-element", "套裝效果", "精通屬性魔法傷害（火／雷／冰各 +15%）", s.sets.elementMastery, (c) => (c.sets.elementMastery = true)),
        toggle("set-rosemary", "套裝效果", "迷迭香手套（精通冰魔法 +15%）", s.sets.rosemaryGlove, (c) => (c.sets.rosemaryGlove = true)),
        toggle("set-combo", "套裝效果", "連續攻擊發動機率 6%", s.finalIncreaseDamage.comboStrikeChanceSetActive, (c) => (c.finalIncreaseDamage.comboStrikeChanceSetActive = true)),
        toggle("weaponMastery", "其他開關", "精通魔法武器（精通箭系魔法 +150%）", s.magicWeaponMastery, (c) => (c.magicWeaponMastery = true)),
        toggle("comboStrike", "其他開關", "特性：連續攻擊", s.finalIncreaseDamage.comboStrikeActive, (c) => (c.finalIncreaseDamage.comboStrikeActive = true)),
        toggle("vital", "其他開關", `要害貫通（+${fatalPiercePercent(s)}%、穿刺 +1，狀態支援失效）`, s.finalIncreaseDamage.fatalPierceActive, (c) => (c.finalIncreaseDamage.fatalPierceActive = true)),
        toggle("glow", "其他開關", "達可達的強力威光（+5%）", s.finalIncreaseDamage.dakotaGlowActive, (c) => (c.finalIncreaseDamage.dakotaGlowActive = true)),
        toggle("sense", "其他開關", "感應藥水（+3%）", s.finalIncreaseDamage.masterAbrasiveActive, (c) => (c.finalIncreaseDamage.masterAbrasiveActive = true)),
        toggle("combatService", "其他開關", "戰鬥服務（VIP 已包含，+1%）", s.finalIncreaseDamage.combatServiceBuffActive, (c) => (c.finalIncreaseDamage.combatServiceBuffActive = true)),
        toggle("spiritCol1", "其他開關", "精靈武器 弱點分析（才能額外 +10%）", s.extraDamage.spiritWeaknessActive, (c) => (c.extraDamage.spiritWeaknessActive = true)),
        toggle("spiritCol2", "其他開關", "精靈武器 狂暴化（才能額外 +10%）", s.extraDamage.spiritBerserkActive, (c) => (c.extraDamage.spiritBerserkActive = true)),
        toggle("materialize", "其他開關", "精靈武器 實體化＋強化（才能額外共 +25%）", s.extraDamage.spiritTransformActive && s.extraDamage.spiritTransformEnhanceActive, (c) => Object.assign(c.extraDamage, { spiritTransformActive: true, spiritTransformEnhanceActive: true })),
        toggle("blueMoon", "其他開關", "拉狄卡的氣息（人類藍月亮，才能額外 +5%）", s.extraDamage.radicaActive, (c) => (c.extraDamage.radicaActive = true)),
        toggle("doomRobe", "其他開關", "末日長袍（台服未開放，通用額外 +5%）", s.extraDamage.doomRobeActive, (c) => (c.extraDamage.doomRobeActive = true)),
        toggle("crown", "其他開關", "不完美的空想王冠光環（秘法額外 +3%）", s.arcaneExtraDamage.imperfectCrownAuraActive, (c) => (c.arcaneExtraDamage.imperfectCrownAuraActive = true)),
        toggle("chant", "其他開關", "聖詠演奏（活潑板的 10% 轉通用額外）", s.extraDamage.hymnBattlefieldBonusActive, (c) => (c.extraDamage.hymnBattlefieldBonusActive = true)),
        toggle("chain", "其他開關", "目標身上有閃電鏈", s.chainDebuff, (c) => (c.chainDebuff = true)),
        toggle("rain", "其他開關", "雷雨（+20%）", s.rain, (c) => (c.rain = true)),
        toggle("iceRange", "其他開關", "冰刃爆發範圍 20 級", s.iceSpearRange20, (c) => (c.iceSpearRange20 = true)),
    ];
    const attackGain = gain(magicAttack);
    return items
        .filter((it) => it.can)
        .map((it) => {
            const delta = gain(it);
            return { id: it.id, group: it.group, label: it.label, unit: it.unit, gain: delta, equivalent: attackGain > 0 ? delta / attackGain : 0 };
        })
        .filter((r) => Math.abs(r.gain) > 1e-9);
}

// ── A／B 取捨曲線圖 ──
const buffedBy = (s: MagicSettings, stat: MagicEventBuffStat, value: number): MagicSettings => ({ ...s, eventBuffs: [...s.eventBuffs, { stat, value, active: true }] });

export const MAGIC_TRADEOFF: TradeoffModel<MagicSettings> = {
    stats: [
        { id: "magicAttack", label: "面板魔攻", unit: "", defaultAmount: 25 },
        { id: "criticalDamage", label: "暴擊傷害", unit: "%", defaultAmount: 5 },
        { id: "extraDamage", label: "額外傷害", unit: "%", defaultAmount: 1 },
        { id: "talentExtraDamage", label: "才能額外傷害", unit: "%", defaultAmount: 1 },
        { id: "arcaneExtraDamage", label: "秘法額外傷害", unit: "%", defaultAmount: 1 },
        ...REFORGE_FIELDS.map((f) => ({ id: f.key, label: `${f.label}細工`, unit: " 級", defaultAmount: 1 })),
        ...SET_STATS,
    ],
    axes: [
        // 面板會先扣常數魔攻（精武 50 ＋ 黑魔 250），低於 300 會算出負傷害
        { id: "magicAttack", label: "面板魔法攻擊力", short: "魔攻", unit: "", range: "scale", floor: 300, current: (s) => s.panelMagicAttack },
        { id: "criticalDamage", label: "暴擊傷害", short: "暴擊傷害", unit: "%", range: "offset", current: calculateCritDamagePercent },
    ],
    withStat: (s, stat, amount) => {
        if (stat === "magicAttack") return { ...s, panelMagicAttack: s.panelMagicAttack + amount };
        const reforge = REFORGE_FIELDS.find((f) => f.key === stat);
        if (reforge) return { ...s, reforge: { ...s.reforge, [reforge.key]: s.reforge[reforge.key] + amount } };
        return buffedBy(s, stat as MagicEventBuffStat, amount);
    },
    withSet: (s, set, sunMoonFightSeconds) => ({ ...s, extraDamage: { ...withEquipSet(s.extraDamage, set), sunMoonFightSeconds } }),
    reform: {
        stages: (s) => (s.weaponId.startsWith("soul_") ? [7, 8] : [7]),
        apply: (s, reform) => {
            const specialReform = (reform ? `${reform.kind}${reform.stage}` : "none") as SpecialReformId;
            return { ...s, specialReform, panelMagicAttack: Math.max(0, s.panelMagicAttack - reformSMagicAttack(s.specialReform) + reformSMagicAttack(specialReform)) };
        },
        note: "S 另外計入附帶的魔攻（S7 +270、S8 +310，美服 wiki 數值，台服未實測）。",
    },
    holyWater: {
        stats: [
            { id: "attack", label: "魔攻", unit: "", max: 30 },
            { id: "criticalDamage", label: "暴傷", unit: "%", max: 4 },
        ],
        current: (s) => ({ attack: s.holyWaterMagicAttack, criticalDamage: s.criticalDamage.holyWaterPercent }),
        apply: (s, t) => ({
            ...s,
            panelMagicAttack: Math.max(0, s.panelMagicAttack - s.holyWaterMagicAttack + (t.attack ?? 0)),
            holyWaterMagicAttack: t.attack ?? 0,
            criticalDamage: { ...s.criticalDamage, holyWaterPercent: t.criticalDamage ?? 0 },
        }),
        note: "",
    },
    total: calculateTotalOutput,
    ready: (s) => s.panelMagicAttack > 0,
    emptyHint: "請先在「技能使用次數」分頁填次數。",
    note: "縱軸是總輸出增幅，其他設定維持目前值。細工的價值取決於「技能使用次數」。",
};
