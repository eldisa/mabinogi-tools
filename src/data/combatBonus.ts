/**
 * 各傷害計算機共用的「暴擊與額外傷害」：欄位、上限、公式、讀檔（畫面見 components/CombatBonusFields.vue）。
 * 秘法額外傷害在 arcaneExtra.ts；各職業獨有的來源（觸媒效應、人偶暴擊傷害、特殊改造…）由各計算機自己加。
 */
import {
    calculateCriticalDamagePercent,
    calculateCriticalRatePercent,
    calculateGeneralExtraPercent,
    calculateSunMoonBonus,
    comboStrikeStats as comboStrikeStatsOf,
    CRITICAL_DAMAGE_SET_BONUS,
    type CriticalDamageSetTier,
    type CriticalRateState,
    type EquipSet,
    type TotemChoice,
} from "./mabinogiCombat";

// ── 武器特殊改造（1~8 階）：R 加暴擊傷害%、S 加通用額外%。各武器同表，只有單手劍、鎚的 R8 是 60%（目前沒有計算機用到） ──
export const SPECIAL_REFORM_STAGE_COUNT = 8;
const SPECIAL_REFORM_R_CRIT_PERCENT: readonly number[] = [6, 16, 26, 38, 50, 62, 74, 89];
const SPECIAL_REFORM_S_EXTRA_PERCENT: readonly number[] = [2, 3, 4, 5, 6, 7, 9, 10];
/** S 附帶的最大傷害（已含在面板，只用於比較）：單手斧、雙手劍、手把等雙手武器同表 */
const SPECIAL_REFORM_S_MAX_DAMAGE: readonly number[] = [50, 60, 70, 90, 110, 130, 155, 170];
export const SPECIAL_REFORM_STAGES = Array.from({ length: SPECIAL_REFORM_STAGE_COUNT }, (_, i) => i + 1);
export const specialReformSMaxDamage = (stage: number) => SPECIAL_REFORM_S_MAX_DAMAGE[stage - 1] ?? 0;
export const specialReformRCrit = (stage: number) => SPECIAL_REFORM_R_CRIT_PERCENT[stage - 1] ?? 0;
export const specialReformSExtra = (stage: number) => SPECIAL_REFORM_S_EXTRA_PERCENT[stage - 1] ?? 0;

export interface CriticalDamageSettings {
    skillR1Active: boolean;
    fullGradeActive: boolean;
    spiritWeaponCritActive: boolean;
    /** 武器特殊改造 R 階段 0~8（魔法不用這欄） */
    weaponSpecialReforgeTier: number;
    setTier: CriticalDamageSetTier;
    totemChoice: TotemChoice;
    dollBagPercent: number;
    farmModelPercent: number;
    titlePercent: number;
    /** 聖水合計（聖盾由裝備分頁的 8 個部位加總，不用這欄） */
    holyWaterPercent: number;
    /** 布里萊赫的硬幣 1~10% */
    brireheCoinPercent: number;
    assassinOutfitActive: boolean;
    otherPercent: number;
}

export interface ExtraDamageSettings {
    titlePercent: number;
    totemPercent: number;
    farmModelPercent: number;
    starBloomPercent: number;
    masterCookingPercent: number;
    otherPercent: number;
    /** 暮光／日月／戶外三者擇一（見 withEquipSet）；這欄是暮光 */
    setEffectActive: boolean;
    /** 戶外套裝：連續攻擊 200%→230%、要害貫通 15%→18% */
    outdoorSetActive: boolean;
    /** 末日長袍（台服未開放）：通用額外 +5% */
    doomRobeActive: boolean;
    /** 日月效果（隨機發動，依覆蓋率算平均） */
    sunMoonActive: boolean;
    /** 日月效果平均幾秒判定一次（每秒最多 1 次） */
    sunMoonTriggerSeconds: number;
    /** 只給套裝比較圖用：打幾秒的平均，不存檔 */
    sunMoonFightSeconds?: number;
    /** 聖詠演奏：戰場的序曲／活潑板 % 的 10% 加進通用額外 */
    hymnBattlefieldBonusActive: boolean;
    /** 以下為才能額外傷害。精靈武器 弱點分析 +10% */
    spiritWeaknessActive: boolean;
    /** 精靈武器 狂暴化 +10% */
    spiritBerserkActive: boolean;
    /** 精靈武器 實體化 +10%，強化再 +15% */
    spiritTransformActive: boolean;
    spiritTransformEnhanceActive: boolean;
    /** 拉狄卡的氣息（人類藍月亮）+5% */
    radicaActive: boolean;
    talentOtherPercent: number;
}

export interface FinalIncreaseDamageSettings {
    /** 戰鬥服務（VIP 已包含）+1% */
    combatServiceBuffActive: boolean;
    /** 達可達的強力威光 +5% */
    dakotaGlowActive: boolean;
    /** 名匠的研磨劑（物理）／感應藥水（魔法、鍊金）+3% */
    masterAbrasiveActive: boolean;
    /** 要害貫通 +15%，且穿刺（銳利）等級 +1、狀態支援失效 */
    fatalPierceActive: boolean;
    /** 套裝效果：要害貫通 15%→18% */
    fatalPierceEnhancedActive: boolean;
    /** 特性：連續攻擊（被動） */
    comboStrikeActive: boolean;
    /** 套裝效果：連續攻擊發動機率 5%→6% */
    comboStrikeChanceSetActive: boolean;
    otherPercent: number;
}

export interface CombatBonuses {
    criticalRate: CriticalRateState;
    criticalDamage: CriticalDamageSettings;
    extraDamage: ExtraDamageSettings;
    finalIncreaseDamage: FinalIncreaseDamageSettings;
}

/** 各數值欄位的上限（下限 0，日月的秒數為 1） */
export const COMBAT_BONUS_LIMITS = {
    criticalRate: { baseCriticalRatePercent: 100 },
    criticalDamage: { weaponSpecialReforgeTier: 8, dollBagPercent: 5, farmModelPercent: 17, titlePercent: 3, holyWaterPercent: 32, brireheCoinPercent: 10, otherPercent: 500 },
    extraDamage: { titlePercent: 1, totemPercent: 1, farmModelPercent: 5, starBloomPercent: 100, masterCookingPercent: 100, otherPercent: 500, sunMoonTriggerSeconds: 60, talentOtherPercent: 300 },
    finalIncreaseDamage: { otherPercent: 100 },
} as const;

export const TOTEM_CRIT_PERCENT = 5;
export const TALENT_EXTRA_PERCENT = { weakness: 10, berserk: 10, transform: 10, transformEnhance: 15, radica: 5 } as const;
export const DOOM_ROBE_PERCENT = 5;
export const COMBAT_SERVICE_PERCENT = 1;
export const DAKOTA_PERCENT = 5;
export const ABRASIVE_PERCENT = 3;
export const VITAL_PIERCE_PERCENT = 15;
export const VITAL_PIERCE_ENHANCED_PERCENT = 18;

/** 共用預設值；各計算機只傳和它不同的欄位 */
export function createCombatBonuses(own: { [K in keyof CombatBonuses]?: Partial<CombatBonuses[K]> } = {}): CombatBonuses {
    return {
        criticalRate: { baseCriticalRatePercent: 50, itemBonusActive: false, ...own.criticalRate },
        criticalDamage: {
            skillR1Active: true,
            fullGradeActive: true,
            spiritWeaponCritActive: true,
            weaponSpecialReforgeTier: 0,
            setTier: "none",
            totemChoice: "none",
            dollBagPercent: 0,
            farmModelPercent: 0,
            titlePercent: 0,
            holyWaterPercent: 0,
            brireheCoinPercent: 0,
            assassinOutfitActive: false,
            otherPercent: 0,
            ...own.criticalDamage,
        },
        extraDamage: {
            titlePercent: 0,
            totemPercent: 0,
            farmModelPercent: 0,
            starBloomPercent: 0,
            masterCookingPercent: 0,
            otherPercent: 0,
            setEffectActive: false,
            outdoorSetActive: false,
            doomRobeActive: false,
            sunMoonActive: false,
            sunMoonTriggerSeconds: 1,
            hymnBattlefieldBonusActive: false,
            spiritWeaknessActive: false,
            spiritBerserkActive: false,
            spiritTransformActive: false,
            spiritTransformEnhanceActive: false,
            radicaActive: false,
            talentOtherPercent: 0,
            ...own.extraDamage,
        },
        finalIncreaseDamage: {
            combatServiceBuffActive: true,
            dakotaGlowActive: false,
            masterAbrasiveActive: false,
            fatalPierceActive: false,
            fatalPierceEnhancedActive: false,
            comboStrikeActive: true,
            comboStrikeChanceSetActive: false,
            otherPercent: 0,
            ...own.finalIncreaseDamage,
        },
    };
}

// ── 公式（都不含活動 Buff） ──
export function getEquipSet(extra: Pick<ExtraDamageSettings, "sunMoonActive" | "outdoorSetActive" | "setEffectActive">): EquipSet {
    return extra.sunMoonActive ? "sunMoon" : extra.outdoorSetActive ? "outdoor" : extra.setEffectActive ? "twilight" : "none";
}

export function withEquipSet<T extends Pick<ExtraDamageSettings, "sunMoonActive" | "outdoorSetActive" | "setEffectActive">>(extra: T, set: EquipSet): T {
    return { ...extra, setEffectActive: set === "twilight", sunMoonActive: set === "sunMoon", outdoorSetActive: set === "outdoor" };
}

export const critRatePercent = (s: CombatBonuses) => calculateCriticalRatePercent(s.criticalRate);

/** 暴擊傷害 %（含基礎 100%）；reformCritPercent：特殊改造 R 的暴擊傷害 */
export const critDamagePercent = (s: CombatBonuses, reformCritPercent: number) =>
    calculateCriticalDamagePercent({ ...s.criticalDamage, weaponSpecialReforgeCritPercent: reformCritPercent, classBonusPercent: 0 });

/** 通用額外 %；hymnSourcePercent：戰場的序曲／活潑板 % */
export const generalExtraPercent = (s: CombatBonuses, hymnSourcePercent: number) =>
    calculateGeneralExtraPercent({
        ...s.extraDamage,
        generalBonusPercent:
            calculateSunMoonBonus(s.extraDamage).extraDamagePercent +
            (s.extraDamage.hymnBattlefieldBonusActive ? hymnSourcePercent * 0.1 : 0) +
            (s.extraDamage.doomRobeActive ? DOOM_ROBE_PERCENT : 0),
    });

/** 才能額外 %；hasSpirit = false：沒拿精靈武器，弱點分析與狂暴化無效（實體化是增益，換武器後仍在） */
export function calculateTalentExtraDamagePercent(e: ExtraDamageSettings, hasSpirit = true): number {
    const p = TALENT_EXTRA_PERCENT;
    return (
        (hasSpirit && e.spiritWeaknessActive ? p.weakness : 0) +
        (hasSpirit && e.spiritBerserkActive ? p.berserk : 0) +
        (e.spiritTransformActive ? p.transform + (e.spiritTransformEnhanceActive ? p.transformEnhance : 0) : 0) +
        (e.radicaActive ? p.radica : 0) +
        e.talentOtherPercent
    );
}

type FinalInput = Pick<CombatBonuses, "extraDamage" | "finalIncreaseDamage">;
/** 要害貫通%：套裝強化或戶外套裝為 18% */
export const fatalPiercePercent = (s: FinalInput) => (s.finalIncreaseDamage.fatalPierceEnhancedActive || s.extraDamage.outdoorSetActive ? VITAL_PIERCE_ENHANCED_PERCENT : VITAL_PIERCE_PERCENT);

/** 連續攻擊發動機率%、追加傷害%、期望值%（依套裝） */
export const comboStrikeStats = (s: FinalInput) => comboStrikeStatsOf(s.finalIncreaseDamage.comboStrikeChanceSetActive, s.extraDamage.outdoorSetActive);

/** 最終增加傷害倍率（各自獨立相乘）；連續攻擊以期望值計 */
export function finalIncreaseMultiplier(s: FinalInput): number {
    const f = s.finalIncreaseDamage;
    return [
        f.combatServiceBuffActive ? COMBAT_SERVICE_PERCENT : 0,
        f.dakotaGlowActive ? DAKOTA_PERCENT : 0,
        f.masterAbrasiveActive ? ABRASIVE_PERCENT : 0,
        f.fatalPierceActive ? fatalPiercePercent(s) : 0,
        f.comboStrikeActive ? comboStrikeStats(s).percent : 0,
        f.otherPercent,
    ].reduce((product, percent) => product * (1 + percent / 100), 1);
}

// ── 讀檔 ──
type Fields = Record<string, unknown>;
type Groups = { [K in keyof CombatBonuses]?: Fields };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
/** 超過新欄位上限的部分，併入「其他」 */
const over = (v: unknown, max: number) => Math.max(0, num(v) - max);

/** 煉金、魔法、人偶的舊存檔欄位名稱各不相同，換成共用格式；放不進新欄位的數值併入「其他」，總和不變。沒有的欄位是 undefined，之後補預設值 */
function fromLegacy(d: Record<string, Fields | null | undefined>): Groups {
    const L = COMBAT_BONUS_LIMITS;
    const c = d.critDamage ?? d.crit ?? {};
    const g = d.generalExtra ?? d.extra ?? {};
    const t = d.talentExtra ?? {};
    const sources = d.talentSources ?? {};
    const i = d.independent ?? {};
    const f = d.final ?? {};
    const top = d as Fields;

    // 魔法的套裝、圖騰原本是自由填的數字
    const tier = (Object.keys(CRITICAL_DAMAGE_SET_BONUS) as CriticalDamageSetTier[]).find((k) => CRITICAL_DAMAGE_SET_BONUS[k] === c.sets);
    const totemNumber = typeof c.totem === "number";
    const totem = totemNumber ? num(c.totem) >= TOTEM_CRIT_PERCENT : c.totem;
    // 人偶的實體化原本是自由填的 0~25%
    const p = TALENT_EXTRA_PERCENT;
    const full = p.transform + p.transformEnhance;
    const m = typeof top.materializePercent === "number" ? num(top.materializePercent) : t.spiritMaterialize === true ? full : undefined;
    const set = typeof top.equipSet === "string" ? top.equipSet : top.sunMoonActive === true ? "sunMoon" : undefined;

    return {
        criticalRate: {
            baseCriticalRatePercent: d.crit?.panelRatePercent ?? top.critRatePercent,
            itemBonusActive: d.crit?.barrier ?? top.critRateItem,
        },
        criticalDamage: {
            skillR1Active: c.skillR1,
            fullGradeActive: c.grade,
            spiritWeaponCritActive: c.spiritWeapon ?? c.spirit,
            weaponSpecialReforgeTier: c.reformR,
            setTier: c.setTier ?? tier,
            totemChoice: totem === undefined ? undefined : totem ? "critical_damage" : "none",
            dollBagPercent: c.dollBag,
            farmModelPercent: c.farm,
            titlePercent: c.title,
            holyWaterPercent: c.holyWater,
            brireheCoinPercent: c.coin,
            assassinOutfitActive: c.assassin,
            otherPercent:
                num(c.other) +
                (tier ? 0 : num(c.sets)) +
                (totemNumber ? num(c.totem) - (totem ? TOTEM_CRIT_PERCENT : 0) : 0) +
                over(c.dollBag, L.criticalDamage.dollBagPercent) +
                over(c.farm, L.criticalDamage.farmModelPercent) +
                over(c.holyWater, L.criticalDamage.holyWaterPercent),
        },
        extraDamage: {
            titlePercent: g.title,
            totemPercent: g.totem,
            farmModelPercent: g.farm,
            starBloomPercent: g.starBloom,
            masterCookingPercent: g.masterCooking,
            // 更早的魔法存檔有手動填的「聖歌演奏 %」
            otherPercent:
                num(g.other) +
                num(g.general) +
                (typeof g.hymn === "number" ? num(g.hymn) : 0) +
                over(g.title, L.extraDamage.titlePercent) +
                over(g.totem, L.extraDamage.totemPercent) +
                over(g.farm, L.extraDamage.farmModelPercent),
            setEffectActive: set && set === "twilight",
            outdoorSetActive: set && set === "outdoor",
            sunMoonActive: set && set === "sunMoon",
            sunMoonTriggerSeconds: top.sunMoonTriggerSeconds,
            hymnBattlefieldBonusActive: top.hymn ?? top.chantVivace ?? d.extra?.hymn,
            spiritWeaknessActive: top.spiritWeakness ?? top.weakness ?? t.spiritCol1,
            spiritBerserkActive: sources.spiritBerserk ?? top.berserk ?? t.spiritCol2,
            spiritTransformActive: m === undefined ? sources.spiritTransform : m >= p.transform,
            spiritTransformEnhanceActive: m === undefined ? sources.spiritTransformEnhance : m >= full,
            radicaActive: sources.radica ?? t.blueMoon,
            talentOtherPercent: num(d.extra?.talent) + num(d.extra?.talentOther) + (m === undefined ? 0 : m - (m >= full ? full : m >= p.transform ? p.transform : 0)),
        },
        finalIncreaseDamage: {
            // 更早的魔法存檔把 VIP 服務分成另一個勾選框
            combatServiceBuffActive: i.vipService === true || (i.battleService ?? i.combatService ?? top.vip),
            dakotaGlowActive: i.glow ?? f.dakota,
            masterAbrasiveActive: i.sensePotion ?? top.craftsman,
            fatalPierceActive: i.vitalPierce ?? f.vitalPierce ?? (i.vitalPiercePercent === undefined ? undefined : num(i.vitalPiercePercent) > 0),
            fatalPierceEnhancedActive: d.sets?.vitalPierce ?? i.vitalPiercePercent === VITAL_PIERCE_ENHANCED_PERCENT,
            comboStrikeActive: d.comboStrike?.active ?? f.comboStrike,
            comboStrikeChanceSetActive: d.comboStrike?.chanceSet ?? f.comboStrikeChance,
            otherPercent: i.otherPercent,
        },
    };
}

/** 從整份存檔讀出共用欄位：只收型別正確的值，數字限制在範圍內，其他補預設值 */
export function readCombatBonuses(data: unknown, defaults: CombatBonuses): CombatBonuses {
    const d = (data && typeof data === "object" ? data : {}) as Record<string, Fields | null | undefined>;
    const legacy = fromLegacy(d);
    const read = <K extends keyof CombatBonuses>(group: K): CombatBonuses[K] => {
        const src = (d[group] ?? legacy[group] ?? {}) as Fields;
        const limits = COMBAT_BONUS_LIMITS[group] as Record<string, number>;
        return Object.fromEntries(
            Object.entries(defaults[group]).map(([key, fallback]) => {
                const v = src[key];
                if (typeof v !== typeof fallback || (typeof v === "number" && !Number.isFinite(v))) return [key, fallback];
                return [key, typeof v === "number" ? Math.min(limits[key] ?? v, Math.max(0, v)) : v];
            }),
        ) as unknown as CombatBonuses[K];
    };
    const criticalDamage = read("criticalDamage");
    if (!Object.prototype.hasOwnProperty.call(CRITICAL_DAMAGE_SET_BONUS, criticalDamage.setTier)) criticalDamage.setTier = "none";
    if (criticalDamage.totemChoice !== "critical_damage") criticalDamage.totemChoice = "none";
    criticalDamage.weaponSpecialReforgeTier = Math.round(criticalDamage.weaponSpecialReforgeTier);
    const extra = read("extraDamage");
    extra.sunMoonTriggerSeconds = Math.max(1, extra.sunMoonTriggerSeconds);
    return {
        criticalRate: read("criticalRate"),
        criticalDamage,
        // 舊存檔可能同時勾了暮光和日月，套裝只能擇一
        extraDamage: withEquipSet(extra, getEquipSet(extra)),
        finalIncreaseDamage: read("finalIncreaseDamage"),
    };
}
