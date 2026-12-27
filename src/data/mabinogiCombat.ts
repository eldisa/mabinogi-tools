/**
 * 瑪奇通用戰鬥公式引擎 — 攻擊力／暴擊傷害／額外傷害／才能技能與秘法技能傷害公式。
 *
 * 這個檔案刻意寫成 class-agnostic（不參考任何特定職業），供各職業計算器 import 使用。
 * 職業專屬的資料（例如聖盾騎士的武器/盾牌/套裝、技能倍率）留在各自的 data 檔案裡，
 * 只把「算出來的百分比/倍率」傳進這裡的函式。
 *
 * 保護減算／防禦減算（對怪物防禦/保護的實際扣減）目前沒有資料可以反推，先當作
 * 不扣減（保護減算×1、防禦減算-0）的佔位參數，等之後有實測資料再校正。
 */

// ═══════════════════════════════════════════════════════
//  髒髒最大傷害（變身／寵物／辦桌／活動加成／聖水）
// ═══════════════════════════════════════════════════════

export interface PetBonusOption {
    id: string;
    label: string;
    bonus: number;
}

/** 寵物加成，可複選疊加 */
export const PET_BONUS_OPTIONS: PetBonusOption[] = [
    { id: "cat", label: "蹭蹭貓醬", bonus: 55 },
    { id: "hamster", label: "倉鼠", bonus: 40 },
    { id: "japari_bus", label: "Japari 巴士", bonus: 15 },
];

export interface TransformationOption {
    id: string;
    label: string;
    /** 變身固定加成 */
    baseDamage: number;
    /** 專屬細工：未突破 20 級內 */
    untamedDamage: number;
    /** 專屬細工：突破 21~25 級 */
    brokenDamage: number;
}

export const TRANSFORMATION_OPTIONS: TransformationOption[] = [
    { id: "none", label: "無變身", baseDamage: 0, untamedDamage: 0, brokenDamage: 0 },
    { id: "sacred_blade", label: "神聖之刃", baseDamage: 34, untamedDamage: 80, brokenDamage: 100 },
    { id: "chaos_wrath", label: "克諾斯之怒", baseDamage: 30, untamedDamage: 40, brokenDamage: 50 },
    { id: "physis_guardian", label: "菲西斯守護者", baseDamage: 18, untamedDamage: 40, brokenDamage: 50 },
];

export function getTransformationOption(transformationId: string): TransformationOption {
    return TRANSFORMATION_OPTIONS.find((t) => t.id === transformationId) ?? TRANSFORMATION_OPTIONS[0];
}

/**
 * 變身細工等級 0~33（27~33 為突破限定）：0 級無加成，1~26 級套用未突破數值，27~33 級套用突破數值。
 * 目前沒有逐級數值資料，同一區間內數值固定不隨等級變化，等之後有逐級資料再校正。
 */
export function calculateTransformationDirtyDamage(transformationId: string, reforgeLevel: number): number {
    const t = getTransformationOption(transformationId);
    const tierDamage = reforgeLevel >= 27 ? t.brokenDamage : reforgeLevel >= 1 ? t.untamedDamage : 0;
    return t.baseDamage + tierDamage;
}

export interface DirtyMaxDamageState {
    transformationId: string;
    /** 變身細工等級 0~33（27~33 突破限定） */
    transformationReforgeLevel: number;
    petIds: string[];
    banquetBonus: number;
    eventBonus: number;
    /** 聖水大傷加總，由呼叫端從裝備資料算好傳入（面板最大傷害不計入聖水，這裡另外加總） */
    holyWaterMaxDamage: number;
}

export interface DirtyMaxDamageResult {
    transformation: number;
    pets: number;
    banquet: number;
    event: number;
    holyWater: number;
    total: number;
}

export function calculateDirtyMaxDamage(state: DirtyMaxDamageState): DirtyMaxDamageResult {
    const transformation = calculateTransformationDirtyDamage(state.transformationId, state.transformationReforgeLevel);
    const pets = state.petIds.reduce((sum, id) => sum + (PET_BONUS_OPTIONS.find((p) => p.id === id)?.bonus ?? 0), 0);
    const banquet = state.banquetBonus;
    const event = state.eventBonus;
    const holyWater = state.holyWaterMaxDamage;
    return { transformation, pets, banquet, event, holyWater, total: transformation + pets + banquet + event + holyWater };
}

/**
 * 乾淨最大傷害 = 面板最大傷害（無狀態，未計入聖水與髒髒加成） − 面板裡不吃攻擊係數的常數部分（精靈武器強化）。
 * 髒髒最大傷害（變身／寵物／辦桌／活動加成／聖水）不在無狀態面板內，不扣，另外加上去並和乾淨值一起吃攻擊係數。
 * 面板小於常數部分時（例如面板還沒填）不會是負值，下限 0。
 */
export function calculateCleanMaxDamage(panelMaxDamage: number, constantInPanel: number): number {
    return Math.max(0, panelMaxDamage - constantInPanel);
}

// ═══════════════════════════════════════════════════════
//  常數攻擊力（職業附加傷害／精靈武器攻擊力強化，不吃攻擊係數）
//  一代宗師的最大傷害不在這裡：它含在面板內且吃攻擊係數（聖盾實測：面板 1715 喝攻擊水 = 2058 = ×1.2）
// ═══════════════════════════════════════════════════════

export type SpiritWeaponAttackType = "bow" | "two_hand_sword" | "lance" | "one_hand_axe" | "other";

export const SPIRIT_WEAPON_ATTACK_BONUS: Record<SpiritWeaponAttackType, number> = {
    bow: 30,
    two_hand_sword: 50,
    lance: 50,
    one_hand_axe: 40,
    other: 0,
};

export type ArcanaSyncBonusClass = "elemental_archer" | "elemental_knight" | "burst_lancer" | "phantom_gunner" | "none";

/** 秘法同步獎勵的最大傷害，依職業而定；聖盾沒有這項加成 */
export const ARCANA_SYNC_BONUS: Record<ArcanaSyncBonusClass, number> = {
    elemental_archer: 100,
    elemental_knight: 250,
    burst_lancer: 200,
    phantom_gunner: 100,
    none: 0,
};

export interface ConstantAttackPowerState {
    spiritWeaponActive: boolean;
    spiritWeaponType: SpiritWeaponAttackType;
    arcanaSyncClass: ArcanaSyncBonusClass;
    /** 其他職業自訂的常數攻擊力來源（例如聖盾的鍋子盾牌 +40），直接加總進來 */
    extraFlat?: number;
}

export function calculateConstantAttackPower(state: ConstantAttackPowerState): number {
    const spiritWeapon = state.spiritWeaponActive ? SPIRIT_WEAPON_ATTACK_BONUS[state.spiritWeaponType] : 0;
    const arcanaSync = ARCANA_SYNC_BONUS[state.arcanaSyncClass];
    return spiritWeapon + arcanaSync + (state.extraFlat ?? 0);
}

// ═══════════════════════════════════════════════════════
//  攻擊係數 + 最終最大傷害
// ═══════════════════════════════════════════════════════

export interface AttackCoefficientState {
    /** 物理攻擊力增加藥水 ×1.2 */
    physicalPotionActive: boolean;
    /** 職業魔劍三項注魔 ×1.1（通用引擎保留此參數，非魔劍職業維持 false 即可） */
    tripleEnchantActive: boolean;
    /** [狀態支援] +12% */
    statusSupportActive: boolean;
    /** [力量團聚] +15% */
    strengthGatherActive: boolean;
    /** [戰場的序曲] 是否發動 */
    battlefieldActive: boolean;
    /** 戰場加成%，直接輸入數值（到小數點後兩位），跟「戰場上的狂吼」（特殊樂譜效果）是不同的獨立加成 */
    battlefieldPercent: number;
    /** 特殊樂譜效果：戰場上的狂吼 */
    battleCryActive: boolean;
    /** 細工樂器演奏效果等級，0~25（21~25 為突破限定） */
    battleCryReforgeLevel: number;
    /** 其他乘在攻擊係數上的倍率（例：鍊金屬性共鳴 ×1.03），預設 1 */
    coefficientMultiplier?: number;
}

export function calculateAttackCoefficient(state: AttackCoefficientState): number {
    let coefficient = 1;
    if (state.physicalPotionActive) coefficient *= 1.2;
    if (state.tripleEnchantActive) coefficient *= 1.1;
    return coefficient * (state.coefficientMultiplier ?? 1);
}

/** 戰吼% = 31.2 + 細工樂器演奏效果等級 × 0.2 */
export function calculateBattleCryPercent(state: AttackCoefficientState): number {
    if (!state.battleCryActive) return 0;
    return 31.2 + state.battleCryReforgeLevel * 0.2;
}

/**
 * 最終最大傷害 = ((乾淨最大傷害 + 髒髒總和) × 攻擊係數 + 常數攻擊力)
 *              × (1 + 戰場% × 攻擊係數) × (1 + 特殊樂譜效果% × 攻擊係數)
 *              × (1 + 狀態支援% × 攻擊係數) × (1 + 力量團聚% × 攻擊係數)
 *
 * 髒髒最大傷害（非常態的加成，所以另外列出）和乾淨值一樣吃攻擊係數（藥水/三注魔），只有常數攻擊力不吃；戰場/特殊樂譜效果/狀支/團聚
 * 這 4 個 buff 各自的百分比在加回 1 之前，都要再各自乘上一次攻擊係數。
 */
export function calculateFinalMaxDamage(
    cleanMaxDamage: number,
    dirtyTotal: number,
    constantAttackPower: number,
    coefficientState: AttackCoefficientState,
): number {
    const coefficient = calculateAttackCoefficient(coefficientState);
    const base = (cleanMaxDamage + dirtyTotal) * coefficient + constantAttackPower;
    const battlefieldMultiplier = 1 + ((coefficientState.battlefieldActive ? coefficientState.battlefieldPercent : 0) / 100) * coefficient;
    const battleCryMultiplier = 1 + (calculateBattleCryPercent(coefficientState) / 100) * coefficient;
    const statusSupportMultiplier = 1 + ((coefficientState.statusSupportActive ? 12 : 0) / 100) * coefficient;
    const strengthGatherMultiplier = 1 + ((coefficientState.strengthGatherActive ? 15 : 0) / 100) * coefficient;
    return base * battlefieldMultiplier * battleCryMultiplier * statusSupportMultiplier * strengthGatherMultiplier;
}

/**
 * 遊戲面板會顯示的最大傷害整數：每一步都無條件捨去（玩家實測：1924 → 攻擊水 2308 → 狀態支援 2640 → 戰場 29.48% 3573）。
 * 順序採實測的 攻擊水 → 狀態支援 → 戰場，之後的戰吼、力量團聚接在後面（順序未實測）。
 * 只用來顯示，技能傷害與總輸出仍用連續的 calculateFinalMaxDamage（避免階梯式結果讓效益量測失真）。
 */
export function calculateFinalMaxDamageGameValue(
    cleanMaxDamage: number,
    dirtyTotal: number,
    constantAttackPower: number,
    coefficientState: AttackCoefficientState,
): number {
    const coefficient = calculateAttackCoefficient(coefficientState);
    // 浮點誤差：數學上剛好是整數的結果（如 2500×1.144=2860）可能算成 2859.9999…，加一個極小量再捨去
    const floorGame = (x: number) => Math.floor(x + 1e-9);
    let value = floorGame((cleanMaxDamage + dirtyTotal) * coefficient + constantAttackPower);
    const steps = [
        (coefficientState.statusSupportActive ? 12 : 0) / 100,
        (coefficientState.battlefieldActive ? coefficientState.battlefieldPercent : 0) / 100,
        calculateBattleCryPercent(coefficientState) / 100,
        (coefficientState.strengthGatherActive ? 15 : 0) / 100,
    ];
    for (const rate of steps) value = floorGame(value * (1 + rate * coefficient));
    return value;
}

// ═══════════════════════════════════════════════════════
//  暴擊傷害（加總）
// ═══════════════════════════════════════════════════════

export type CriticalDamageSetTier = "none" | "tier4" | "tier7" | "tier10";

/** 暴擊傷害套裝：4% / 7% / 10%（整套暮光） */
export const CRITICAL_DAMAGE_SET_BONUS: Record<CriticalDamageSetTier, number> = {
    none: 0,
    tier4: 4,
    tier7: 7,
    tier10: 10,
};

/** 艾爾班騎士團訓練所圖騰：+5% 暴擊傷害（25 大傷選項已移除，因為填面板最大傷害時這個永久加成通常已經算進去了，避免重複計算） */
export type TotemChoice = "none" | "critical_damage";

export interface CriticalDamageState {
    skillR1Active: boolean;
    fullGradeActive: boolean;
    spiritWeaponCritActive: boolean;
    /** 武器特殊改造 R 的暴擊傷害%（依武器種類與階段查表後傳入） */
    weaponSpecialReforgeCritPercent: number;
    setTier: CriticalDamageSetTier;
    totemChoice: TotemChoice;
    dollBagPercent: number;
    farmModelPercent: number;
    titlePercent: number;
    /** 布里萊赫的硬幣 1~10%（暴擊傷害） */
    brireheCoinPercent: number;
    /** 職業固定加成，例如元素騎士/幻變槍手 +5%，聖盾沒有，傳 0 */
    classBonusPercent: number;
    /** 聖水暴擊傷害加總%（8 部位），由呼叫端從裝備資料算好傳入 */
    holyWaterPercent: number;
    assassinOutfitActive: boolean;
}

export function calculateCriticalDamagePercent(state: CriticalDamageState): number {
    const base = 100;
    const skillR1 = state.skillR1Active ? 150 : 0;
    const fullGrade = state.fullGradeActive ? 10 : 0;
    const spiritWeapon = state.spiritWeaponCritActive ? 15 : 0;
    const weaponSpecialReforge = state.weaponSpecialReforgeCritPercent;
    const set = CRITICAL_DAMAGE_SET_BONUS[state.setTier];
    const totem = state.totemChoice === "critical_damage" ? 5 : 0;
    const assassinOutfit = state.assassinOutfitActive ? 12 : 0;
    return (
        base +
        skillR1 +
        fullGrade +
        spiritWeapon +
        weaponSpecialReforge +
        set +
        totem +
        state.dollBagPercent +
        state.farmModelPercent +
        state.titlePercent +
        state.brireheCoinPercent +
        state.classBonusPercent +
        state.holyWaterPercent +
        assassinOutfit
    );
}

// ═══════════════════════════════════════════════════════
//  暴擊率（決定暴擊傷害要不要換算成期望值）
// ═══════════════════════════════════════════════════════

export interface CriticalRateState {
    /** 暴擊率基準值%，依角色屬性/裝備而定，直接輸入 */
    baseCriticalRatePercent: number;
    /** 道具加成 +1% 是否啟用 */
    itemBonusActive: boolean;
}

/** 暴擊率道具加成 +1% */
export const CRITICAL_RATE_ITEM_BONUS = 1;

export function calculateCriticalRatePercent(state: CriticalRateState): number {
    return state.baseCriticalRatePercent + (state.itemBonusActive ? CRITICAL_RATE_ITEM_BONUS : 0);
}

/**
 * 暴擊傷害期望值＝ 100 + 暴擊率% × (暴擊傷害% − 100) / 100。
 * 未暴擊時只拿基礎 100% 傷害，暴擊時額外吃暴擊傷害加成，依暴擊率加權平均成一個固定倍率，
 * 這樣才能技能／秘法技能公式可以直接套用，不用另外模擬「這一擊是否暴擊」的隨機性。
 */
export function calculateCriticalDamageExpected(criticalDamagePercent: number, criticalRatePercent: number): number {
    return 100 + (criticalRatePercent / 100) * (criticalDamagePercent - 100);
}

// ── 日月效果：攻擊時 5% 觸發（太陽／月亮各半，每秒最多判定 1 次），集齊兩者轉為日蝕 ──
const SUN_MOON_CHANCE_EACH = 0.025;
const SUN_MOON_DURATION_SECONDS = 60;
const ECLIPSE_DURATION_SECONDS = 30;
export const SUN_MAX_DAMAGE = 40;
export const SUN_MAX_HP = 200;
export const MOON_MAGIC_ATTACK = 60;
export const ECLIPSE_EXTRA_DAMAGE_PERCENT = 5;

/**
 * 日月三種狀態的長期覆蓋率（0~1）。每 triggerSeconds 秒判定一次：同種刷新 60 秒、不同種轉成日蝕 30 秒，
 * 日蝕期間不再觸發，結束後回到無狀態。等同玩家整理的馬可夫鏈轉移表的穩態解。
 */
export function calculateSunMoonCoverage(triggerSeconds: number): { sun: number; moon: number; eclipse: number } {
    const interval = Math.min(SUN_MOON_DURATION_SECONDS, Math.max(1, triggerSeconds || 1));
    const chance = SUN_MOON_CHANCE_EACH * 2;
    const rolls = Math.floor(SUN_MOON_DURATION_SECONDS / interval);
    // 60 秒內每次判定都沒觸發 → 自然消失
    const expire = (1 - chance) ** rolls;
    const runSeconds = (interval * (1 - expire)) / chance + expire * (SUN_MOON_DURATION_SECONDS - rolls * interval);
    // 觸發時一半刷新（重來一輪）、一半轉日蝕
    const runs = 2 / (1 + expire);
    const noneSeconds = interval / chance;
    const singleSeconds = runSeconds * runs;
    const eclipseSeconds = ((1 - expire) / (1 + expire)) * ECLIPSE_DURATION_SECONDS;
    const cycle = noneSeconds + singleSeconds + eclipseSeconds;
    return { sun: singleSeconds / 2 / cycle, moon: singleSeconds / 2 / cycle, eclipse: eclipseSeconds / cycle };
}

const TIMELINE_STEP_SECONDS = 0.1;
let timelineCache: { interval: number; seconds: number; single: Float64Array; eclipse: Float64Array } | null = null;
/**
 * 從沒有任何狀態開場、打 fightSeconds 秒的平均覆蓋率：規則同上，把各狀態的進入機率沿時間往後推。
 * 打得越久越接近上面的長期覆蓋率。
 */
export function calculateSunMoonFightCoverage(triggerSeconds: number, fightSeconds: number): { sun: number; moon: number; eclipse: number } {
    const steps = (seconds: number) => Math.round(seconds / TIMELINE_STEP_SECONDS);
    const interval = steps(Math.min(SUN_MOON_DURATION_SECONDS, Math.max(1, triggerSeconds || 1)));
    const total = Math.max(1, steps(fightSeconds));
    if (!timelineCache || timelineCache.interval !== interval || timelineCache.seconds < total) {
        const chance = SUN_MOON_CHANCE_EACH * 2;
        const duration = steps(SUN_MOON_DURATION_SECONDS);
        const eclipseSteps = steps(ECLIPSE_DURATION_SECONDS);
        const enterNone = new Float64Array(total + 1);
        const enterSingle = new Float64Array(total + 1);
        const enterEclipse = new Float64Array(total + 1);
        // 差分陣列：某狀態從 from 佔到 to
        const single = new Float64Array(total + 1);
        const eclipse = new Float64Array(total + 1);
        const add = (target: Float64Array, at: number, p: number) => {
            if (at <= total) target[at] += p;
        };
        enterNone[0] = 1;
        for (let t = 0; t < total; t++) {
            if (enterNone[t]) {
                add(enterSingle, t + interval, enterNone[t] * chance);
                add(enterNone, t + interval, enterNone[t] * (1 - chance));
            }
            if (enterSingle[t]) {
                single[t] += enterSingle[t];
                let alive = enterSingle[t];
                for (let at = interval; at <= duration; at += interval) {
                    const hit = alive * chance;
                    add(enterSingle, t + at, hit / 2);
                    add(enterEclipse, t + at, hit / 2);
                    add(single, t + at, -hit);
                    alive -= hit;
                }
                add(enterNone, t + duration, alive);
                add(single, t + duration, -alive);
            }
            if (enterEclipse[t]) {
                eclipse[t] += enterEclipse[t];
                add(eclipse, t + eclipseSteps, -enterEclipse[t]);
                add(enterNone, t + eclipseSteps, enterEclipse[t]);
            }
        }
        // 差分 → 當下機率 → 累積時間
        const accumulate = (diff: Float64Array) => {
            const sum = new Float64Array(total + 1);
            let now = 0;
            for (let t = 0; t < total; t++) {
                now += diff[t];
                sum[t + 1] = sum[t] + now;
            }
            return sum;
        };
        timelineCache = { interval, seconds: total, single: accumulate(single), eclipse: accumulate(eclipse) };
    }
    const single = timelineCache.single[total] / total;
    return { sun: single / 2, moon: single / 2, eclipse: timelineCache.eclipse[total] / total };
}

export interface SunMoonState {
    /** 日月效果（隨機發動，依覆蓋率算平均） */
    sunMoonActive: boolean;
    /** 平均幾秒判定一次（每秒最多 1 次） */
    sunMoonTriggerSeconds: number;
    /** 只給套裝比較圖用：打幾秒的平均；沒給就用長期平均 */
    sunMoonFightSeconds?: number;
}

/** 日月效果依覆蓋率換算的平均加成（日蝕保留太陽與月亮的效果；最大魔力／耐力不影響傷害，不列入） */
export function calculateSunMoonBonus(state: SunMoonState): {
    maxDamage: number;
    maxHp: number;
    magicAttack: number;
    extraDamagePercent: number;
} {
    if (!state.sunMoonActive) return { maxDamage: 0, maxHp: 0, magicAttack: 0, extraDamagePercent: 0 };
    const { sun, moon, eclipse } = state.sunMoonFightSeconds
        ? calculateSunMoonFightCoverage(state.sunMoonTriggerSeconds, state.sunMoonFightSeconds)
        : calculateSunMoonCoverage(state.sunMoonTriggerSeconds);
    return {
        maxDamage: SUN_MAX_DAMAGE * (sun + eclipse),
        maxHp: SUN_MAX_HP * (sun + eclipse),
        magicAttack: MOON_MAGIC_ATTACK * (moon + eclipse),
        extraDamagePercent: ECLIPSE_EXTRA_DAMAGE_PERCENT * eclipse,
    };
}

// ═══════════════════════════════════════════════════════
//  額外傷害（通用額外傷害 = 兩桶相乘）
// ═══════════════════════════════════════════════════════

export interface ExtraDamageState {
    /** 武器額外傷害% + 盾牌單手武器額外傷害%，由呼叫端算好傳入 */
    weaponExtraDamagePercent: number;
    titlePercent: number;
    totemPercent: number;
    farmModelPercent: number;
    /** 套裝效果（暮光套被動）0% 或 5% */
    setEffectActive: boolean;
    /** 其他算進額外傷害那一桶的來源%（例如武器特殊改造 S 的追加傷害），由呼叫端算好傳入 */
    generalBonusPercent?: number;
}

/** 額外傷害那一桶的加總%（稱號＋圖騰＋農場模型＋套裝效果＋其他來源，不含武器額外傷害） */
export function calculateGeneralExtraPercent(state: ExtraDamageState): number {
    return state.titlePercent + state.totemPercent + state.farmModelPercent + (state.setEffectActive ? 5 : 0) + (state.generalBonusPercent ?? 0);
}

/** 通用額外傷害 = (1+武器額外傷害) × (1+額外傷害)，回傳完整倍率（例如 1.61） */
export function calculateGeneralExtraDamageMultiplier(state: ExtraDamageState): number {
    return (1 + state.weaponExtraDamagePercent / 100) * (1 + calculateGeneralExtraPercent(state) / 100);
}

// ═══════════════════════════════════════════════════════
//  才能增加傷害（乘算）
// ═══════════════════════════════════════════════════════

export interface TalentIncreaseDamageState {
    /** 種族技能換算成的%，由呼叫端依種族/技能類型算好傳入（人類5%全才能／巨人15%近戰鎖鏈／精靈10%弓術，只挑符合目前技能類型的才套用） */
    raceSkillPercent: number;
    /** 猛擊層數對應的近戰才能技能傷害%，由呼叫端傳入 */
    mengJiPercent: number;
}

export function calculateTalentIncreaseDamageMultiplier(state: TalentIncreaseDamageState): number {
    return (1 + state.raceSkillPercent / 100) * (1 + state.mengJiPercent / 100);
}

// ═══════════════════════════════════════════════════════
//  最終增加傷害（乘算）
// ═══════════════════════════════════════════════════════

export interface RageImpactState {
    active: boolean;
    /** 魔法陣等級 0~10，每級 0.3% */
    magicCircleLevel: number;
    /** 帝國騎士手套 +2% */
    imperialGauntletTagActive: boolean;
}

export function calculateRageImpactPercent(state: RageImpactState): number {
    if (!state.active) return 0;
    return 15 + state.magicCircleLevel * 0.3 + (state.imperialGauntletTagActive ? 2 : 0);
}

export interface DeathBrandState {
    active: boolean;
    setBonusActive: boolean;
    /** 細工等級，1~25（21~25 突破限定），每級 0.25% */
    reforgeLevel: number;
}

export function calculateDeathBrandPercent(state: DeathBrandState): number {
    if (!state.active) return 0;
    return 53 + (state.setBonusActive ? 3 : 0) + state.reforgeLevel * 0.25;
}

export interface InsightEyeState {
    active: boolean;
    /** 指揮官的徽章等級 0~5，每級 0.4% */
    commanderBadgeLevel: number;
}

export function calculateInsightEyePercent(state: InsightEyeState): number {
    if (!state.active) return 0;
    return 3 + state.commanderBadgeLevel * 0.4;
}

export interface FinalIncreaseDamageState {
    combatServiceBuffActive: boolean;
    dakotaGlowActive: boolean;
    deathBrand: DeathBrandState;
    rageImpact: RageImpactState;
    destinyWeaveActive: boolean;
    insightEye: InsightEyeState;
    cloverMarkActive: boolean;
}

export function calculateFinalIncreaseDamageMultiplier(state: FinalIncreaseDamageState): number {
    const combatService = state.combatServiceBuffActive ? 1 : 0;
    const dakota = state.dakotaGlowActive ? 5 : 0;
    const deathBrand = calculateDeathBrandPercent(state.deathBrand);
    const rageImpact = calculateRageImpactPercent(state.rageImpact);
    const destinyWeave = state.destinyWeaveActive ? 5 : 0;
    const insightEye = calculateInsightEyePercent(state.insightEye);
    const clover = state.cloverMarkActive ? 15 : 0;
    return (
        (1 + combatService / 100) *
        (1 + dakota / 100) *
        (1 + deathBrand / 100) *
        (1 + rageImpact / 100) *
        (1 + destinyWeave / 100) *
        (1 + insightEye / 100) *
        (1 + clover / 100)
    );
}

// ═══════════════════════════════════════════════════════
//  秘法額外傷害（先建資料，尚未接進最終公式）
// ═══════════════════════════════════════════════════════

export interface ArcaneExtraDamageState {
    /** 不完美的空想王冠光環 3% */
    imperfectCrownAuraActive: boolean;
    /** 布里萊赫的硬幣 0.15~3% */
    brireheCoinPercent: number;
    /** 穆利亞斯的遺物 接尾賦予捲軸 1% × 0~3 個 */
    muliasRelicCount: number;
    /** 秘法覺醒等級 0~50（0 = 未覺醒），被動：每級 +0.1% 秘法額外傷害 */
    awakeningLevel?: number;
}

export const ARCANA_AWAKENING_MAX_LEVEL = 50;
export const ARCANA_AWAKENING_EXTRA_PER_LEVEL = 0.1;
/** 秘法覺醒等級被動：秘法額外傷害% = 等級 × 0.1（1～50 級） */
export function arcaneAwakeningPercent(level: number | undefined): number {
    return Math.min(ARCANA_AWAKENING_MAX_LEVEL, Math.max(0, level ?? 0)) * ARCANA_AWAKENING_EXTRA_PER_LEVEL;
}

// ── 全職業通用：裝備套裝（暮光／日月／戶外擇一）與特性 ──
export type EquipSet = "none" | "twilight" | "sunMoon" | "outdoor";
export const EQUIP_SETS: { id: EquipSet; label: string }[] = [
    { id: "none", label: "無" },
    { id: "twilight", label: "暮光" },
    { id: "sunMoon", label: "日月" },
    { id: "outdoor", label: "戶外" },
];
/** 暮光套被動：額外傷害 +5% */
export const TWILIGHT_EXTRA_PERCENT = 5;
/** 特性：連續攻擊（被動）。機率 5%（套裝效果 6%）追加最終傷害 200%（戶外套裝 230%） */
export function comboStrikeStats(chanceSet: boolean, outdoor: boolean): { chance: number; damage: number; percent: number } {
    const chance = chanceSet ? 6 : 5;
    const damage = outdoor ? 230 : 200;
    return { chance, damage, percent: (chance * damage) / 100 };
}

export function calculateArcaneExtraDamagePercent(state: ArcaneExtraDamageState): number {
    const crown = state.imperfectCrownAuraActive ? 3 : 0;
    const brirehe = state.brireheCoinPercent;
    const mulias = state.muliasRelicCount * 1;
    const awakening = arcaneAwakeningPercent(state.awakeningLevel);
    return crown + brirehe + mulias + awakening;
}

// ═══════════════════════════════════════════════════════
//  才能技能 / 秘法技能 傷害公式
// ═══════════════════════════════════════════════════════

export interface TalentSkillTargetDamageInput {
    finalAttackPower: number;
    /** 技能傷害倍率% */
    skillRatioPercent: number;
    criticalDamagePercent: number;
    /** 保護減算，先當不扣減（1） */
    protectionReduction?: number;
    /** 防禦減算，先當不扣減（0） */
    defenseReduction?: number;
}

/**
 * 才能技能初始傷害 = 最終攻擊力 × 技能傷害倍率 × 暴擊傷害期望值
 * 才能技能目標傷害 = 初始傷害 × 保護減算 − 防禦減算
 *
 * 這是才能技能傷害算到一半的中間值（還沒乘「(1+武器額外)(1+一般額外+才能額外)×才能增加傷害×最終增加傷害」），
 * 秘法技能借用某個才能技能時，「採計的才能技能目標傷害」就是用這個函式算出來的值。
 */
export function calculateTalentSkillTargetDamage(input: TalentSkillTargetDamageInput): number {
    const initial = input.finalAttackPower * (input.skillRatioPercent / 100) * (input.criticalDamagePercent / 100);
    return initial * (input.protectionReduction ?? 1) - (input.defenseReduction ?? 0);
}

export interface TalentSkillDamageInput extends TalentSkillTargetDamageInput {
    /** (1+通用額外傷害) 的完整倍率，見 calculateGeneralExtraDamageMultiplier */
    generalExtraDamageMultiplier: number;
    /**
     * 才能額外傷害是併入「額外傷害那一桶」(1+一般額外+才能額外)，所以加進去的 % 要乘上桶外的倍率（(1+武器額外)×其他桶外乘區）；
     * 沒給就當 1（桶外沒有其他乘區）
     */
    generalExtraScale?: number;
    /** 才能額外傷害加總%（精靈武器弱點分析/狂暴化/實體化、零秒狙擊等，聖盾通常為 0） */
    talentExtraDamagePercent: number;
    talentIncreaseDamageMultiplier: number;
    finalIncreaseDamageMultiplier: number;
    /** 追加傷害（固定值），沒有就是 0 */
    bonusFlatDamage?: number;
}

/**
 * 才能技能最終傷害 = [ 才能技能目標傷害 × (1+武器額外)(1+一般額外+才能額外) × 才能增加傷害 × 最終增加傷害 ] + 追加傷害
 */
export function calculateTalentSkillDamage(input: TalentSkillDamageInput): number {
    const target = calculateTalentSkillTargetDamage(input);
    const extraMultiplier = input.generalExtraDamageMultiplier + (input.generalExtraScale ?? 1) * (input.talentExtraDamagePercent / 100);
    return target * extraMultiplier * input.talentIncreaseDamageMultiplier * input.finalIncreaseDamageMultiplier + (input.bonusFlatDamage ?? 0);
}

export interface ArcaneSkillDamageInput {
    /** 採計的才能技能目標傷害：借用某個才能技能的目標傷害（用 calculateTalentSkillTargetDamage 算好、已含「採計」比例權重後傳入） */
    countedTalentSkillTargetDamage: number;
    /**
     * 秘法技能自己的傷害加總（不含借用才能技能的那部分項目，例如基礎傷害/加護力/最大生命等 ratio×stat 加總），
     * 尚未乘暴擊傷害期望值
     */
    arcaneOnlyRawDamage: number;
    criticalDamagePercent: number;
    talentExtraDamagePercent: number;
    talentIncreaseDamageMultiplier: number;
    generalExtraDamageMultiplier: number;
    /** 同 TalentSkillDamageInput.generalExtraScale：秘法額外傷害併入額外傷害那一桶 */
    generalExtraScale?: number;
    arcaneExtraDamagePercent: number;
    finalIncreaseDamageMultiplier: number;
    protectionReduction?: number;
    /** 借用的才能技能部分用的保護減算（雙重穿刺：穿刺等級 ×2）；沒給就和秘法部分用同一個 */
    talentProtectionReduction?: number;
    defenseReduction?: number;
    bonusFlatDamage?: number;
}

/**
 * 秘法技能初始傷害 = [ 採計的才能技能目標傷害 × (1+才能額外傷害) × 才能增加傷害 ]
 *                  + [ 秘法技能自己的傷害加總 × 暴擊傷害期望值 ]
 * 秘法技能目標傷害 = 才能部分 × 才能保護減算（雙重穿刺）+ 秘法部分 × 保護減算 − 防禦減算
 * 秘法技能最終傷害 = [ 目標傷害 × (1+武器額外)(1+一般額外+秘法額外) × 最終增加傷害 ] + 追加傷害
 * （秘法額外傷害是「加」在額外傷害那一桶裡，不是獨立乘區：(1+武器額外)×(1+一般額外+秘法額外)；韓服計算器才是乘算）
 */
export function calculateArcaneSkillDamage(input: ArcaneSkillDamageInput): number {
    const talentPortion = input.countedTalentSkillTargetDamage * (1 + input.talentExtraDamagePercent / 100) * input.talentIncreaseDamageMultiplier;
    const arcanePortion = input.arcaneOnlyRawDamage * (input.criticalDamagePercent / 100);
    const protection = input.protectionReduction ?? 1;
    const target = talentPortion * (input.talentProtectionReduction ?? protection) + arcanePortion * protection - (input.defenseReduction ?? 0);
    const extraMultiplier = input.generalExtraDamageMultiplier + (input.generalExtraScale ?? 1) * (input.arcaneExtraDamagePercent / 100);
    return target * extraMultiplier * input.finalIncreaseDamageMultiplier + (input.bonusFlatDamage ?? 0);
}

// ═══════════════════════════════════════════════════════
//  種族技能對照（供各職業計算器參考套用，是否套用依技能類型而定）
// ═══════════════════════════════════════════════════════

export type RaceId = "human" | "elf" | "giant";

export interface RaceSkillOption {
    id: RaceId;
    label: string;
    skillName: string;
    description: string;
    /** 適用的才能技能類型 */
    appliesTo: "all" | "archery" | "melee_chain";
    percent: number;
}

export const RACE_SKILL_OPTIONS: RaceSkillOption[] = [
    { id: "human", label: "人類", skillName: "拉狄卡的氣息", description: "所有才能技能傷害 +5%", appliesTo: "all", percent: 5 },
    { id: "elf", label: "精靈", skillName: "拉狄卡的視線", description: "弓術才能技能傷害 +10%", appliesTo: "archery", percent: 10 },
    { id: "giant", label: "巨人", skillName: "拉狄卡的力量", description: "近戰／鎖鏈才能技能傷害 +15%", appliesTo: "melee_chain", percent: 15 },
];
