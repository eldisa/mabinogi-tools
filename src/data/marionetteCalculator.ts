import { EFFICIENCY_TOGGLE_UNIT, type EfficiencyRow } from "./efficiency";
import { calculateTalentExtraDamagePercent, comboStrikeStats, createCombatBonuses, critDamagePercent, critRatePercent, DAKOTA_PERCENT, fatalPiercePercent, finalIncreaseMultiplier, generalExtraPercent, getEquipSet, readCombatBonuses, withEquipSet, SPECIAL_REFORM_STAGE_COUNT, SPECIAL_REFORM_STAGES, specialReformRCrit, specialReformSMaxDamage, specialReformSExtra, type CombatBonuses } from "./combatBonus";
import { calculateArcaneExtraDamagePercent, createArcaneExtraDamage, readArcaneExtraDamage, type ArcaneExtraDamageState } from "./arcaneExtra";
import { comboCardAverage, createComboCard, readComboCardSlots, type ComboCardLayout, type ComboCardSkillOption, type ComboCardSlot } from "./comboCard";
import { ergWeapons, ERG_MAX_LEVEL, type ErgGrade } from "./erg";
import { sanitizeEventBuffs, sumEventBuffs, type EventBuff } from "./eventBuffs";
import {
    EQUIP_SETS,
    PET_BONUS_OPTIONS,
    RACE_SKILL_OPTIONS,
    calculateDirtyMaxDamage,
    calculateSunMoonBonus,
} from "./mabinogiCombat";
import { CHARACTER_BUILDS, HOLY_WATER_ABILITIES } from "./shieldKnightCalculator";
import { SET_STATS, type TradeoffModel } from "./statTradeoff";
import { armorBreakEffect, createArmorBreak, sharpWithVitalPierce, SHARP_LEVEL_MAX, type ArmorBreakState } from "../utils/protectionCompare";

/**
 * 旋律人偶師傷害計算器（2026-12-27 實測，見 docs/marionette-calculator-notes.md）
 *
 * 才能技能 = floor(floor(人偶攻擊力 × 倍率) × 暴擊) × (1 + 通用 + 才能額外) × 才能增加 × 最終增加 × (1 + 連段卡)
 * 秘法技能 = [採計目標傷害 × 比例 × (1 + 才能額外) × 才能增加 + floor(floor(攻擊力 × 秘法倍率) × 暴擊)] × (1 + 通用 + 秘法額外) × 最終增加
 * 目標保護：才能技能與秘法倍率用一般穿刺，秘法採計的部分用雙倍穿刺（弦音、間奏、重拍實測）；目標防禦尚未計入（未實測）。
 * 只算最大傷害。
 */

/** 段位 1：人偶模型 190 + 操縱術 55 + 三重劇舞 25 */
export const PUPPET_SKILL_DAMAGE = 270;
/** 秘法同步 10 且有戰場的序曲時：人偶攻擊力 +60、人偶打的招通用額外 +10% */
export const AWAKENED_LIFE_ATTACK = 60;
export const AWAKENED_LIFE_EXTRA_PERCENT = 10;
export const POTION_MULTIPLIER = 1.2;
export const STRENGTH_GATHER_PERCENT = 15;
export const STATUS_SUPPORT_PERCENT = 12;
export const ROAR_BASE_PERCENT = 31.2;
export const ROAR_REFORGE_STEP = 0.2;
export const WIRE_DEBUFF_PERCENT = 15;

export const HANDLES = [
    { id: "soul", label: "靈魂解放者手把（人偶大傷 +200）", damage: 200, act2: 20, setAct2: 0, setAct7: 10, spirit: true },
    { id: "cat", label: "暗夜使者欺詐師（貓手把，人偶大傷 +100）", damage: 100, act2: 0, setAct2: 15, setAct7: 0, spirit: false },
    { id: "other", label: "其他手把（自行輸入）", damage: 0, act2: 0, setAct2: 0, setAct7: 0, spirit: true },
] as const;
export type HandleId = (typeof HANDLES)[number]["id"];
export const handleOf = (id: HandleId) => HANDLES.find((h) => h.id === id)!;

/** 各幕：細工／回音石、魔法陣每級加進倍率的 % */
export const ACT_FIELDS = [
    { key: "act1", label: "第一幕：偶然的衝突", step: 5, echoMax: 20, circle: 4 },
    { key: "act2", label: "第二幕：激增的憤怒", step: 3, echoMax: 3, circle: 4 },
    { key: "act4", label: "第四幕：嫉妒的化身", step: 5, echoMax: 20, circle: 5 },
    { key: "act7", label: "第七幕：狂亂的奔走", step: 8, echoMax: 20, circle: 8 },
] as const;
export type ActKey = (typeof ACT_FIELDS)[number]["key"];
export const REFORGE_MAX_LEVEL = 40;
export const MAGIC_CIRCLE_MAX_LEVEL = 10;

export const RELIC_FIELDS = [
    { key: "interlude", label: "間奏斬擊", step: 2, note: "採計第四幕的比例" },
    { key: "downbeat", label: "重拍強音", step: 70, note: "秘法倍率" },
    { key: "finale", label: "壯麗終曲（回聲人偶）", step: 150, note: "秘法倍率" },
] as const;
export type RelicKey = (typeof RELIC_FIELDS)[number]["key"];
export const RELIC_MAX_LEVEL = 10;

/** 歐甘詞條合計 %：照遺物直接加進倍率；弦音編織尚未實測，其餘已實測。max = 一條滿級的 % */
export const OGHAM_FIELDS = [
    { key: "act1", label: "第一幕", max: 15 },
    { key: "act2", label: "第二幕（三段都加）", max: 20 },
    { key: "act4", label: "第四幕", max: 10 },
    { key: "act7", label: "第七幕", max: 10 },
    { key: "interlude", label: "間奏斬擊（採計比例）", max: 3 },
    { key: "tracking", label: "律動步伐", max: 50 },
    { key: "downbeat", label: "重拍強音", max: 250 },
    { key: "finale", label: "壯麗終曲（三種人偶）", max: 300 },
    { key: "wire", label: "弦音編織", max: 500 },
] as const;
export type OghamKey = (typeof OGHAM_FIELDS)[number]["key"];

export const SKILL_IDS = ["act1", "act2", "act4", "act6", "act7", "tracking", "downbeat", "interlude", "finale", "wire"] as const;
export type SkillId = (typeof SKILL_IDS)[number];

/** 連續技卡片可選的技能；第二、四、七幕已實測，秘法技能（含採計的部分）不吃 */
export type ComboCardSkill = ActKey | "act6";
export const COMBO_CARD_SKILLS: readonly ComboCardSkillOption<ComboCardSkill>[] = [
    { id: "act1", label: "第一幕" },
    { id: "act2", label: "第二幕" },
    { id: "act4", label: "第四幕" },
    { id: "act6", label: "第六幕" },
    { id: "act7", label: "第七幕" },
];
export const COMBO_CARD_LAYOUTS: readonly ComboCardLayout<ComboCardSkill>[] = [{ label: "四→二→七", skills: ["act4", "act2", "act7"] }];

/** 技能使用次數樣本：使用者實戰紀錄，依歐甘符文組合分兩組 */
export const USAGE_SAMPLES: { id: string; label: string; comboId: OghamComboId; counts: Record<SkillId, number> }[] = [
    {
        id: "ensemble",
        label: "重拍強音：合奏",
        comboId: "ensemble",
        counts: { act1: 6, act2: 13, act4: 13, act6: 0, act7: 15, tracking: 6, downbeat: 9, interlude: 28, finale: 2, wire: 5 },
    },
    {
        id: "crescendo",
        label: "間奏斬擊：漸強",
        comboId: "crescendo",
        counts: { act1: 6, act2: 12, act4: 12, act6: 0, act7: 14, tracking: 6, downbeat: 14, interlude: 27, finale: 2, wire: 6 },
    },
];

/**
 * 歐甘符文組合（只能擇一）：等級 → %
 * 漸強：每層加進採計比例，傷害 = (採計比例 + 此值) × 層數，以疊滿 3 層計（8 級已實測）
 * 合奏：重拍強音改成 3 下、每下為原傷害的此 %（9 級已實測）
 * 陷阱：弦音編織改成 3 下、每下為最終傷害的此 %（依遊戲說明，未實測）
 */
export const OGHAM_COMBOS = [
    { id: "crescendo", label: "間奏斬擊：漸強", percent: { 5: 5, 6: 8, 7: 12, 8: 16, 9: 20 } },
    { id: "ensemble", label: "重拍強音：合奏", percent: { 5: 60, 6: 70, 7: 80, 8: 90, 9: 100 } },
    { id: "trap", label: "弦音編織：陷阱（台服未開放）", percent: { 5: 120, 6: 125, 7: 130, 8: 135, 9: 140 } },
] as const;
export type OghamComboId = "none" | (typeof OGHAM_COMBOS)[number]["id"];
export type OghamComboLevel = 5 | 6 | 7 | 8 | 9;
export const OGHAM_COMBO_LEVELS: readonly OghamComboLevel[] = [5, 6, 7, 8, 9];
const CRESCENDO_STACKS = 3;

/** 律動步伐施放一次打 7 下 */
export const TRACKING_HITS = 7;

export const EVENT_BUFF_STATS = [
    { id: "maxDamage", label: "最大傷害", unit: "" },
    { id: "puppetDamage", label: "人偶最大傷害", unit: "" },
    { id: "criticalDamage", label: "暴擊傷害", unit: "%" },
    { id: "criticalRate", label: "暴擊率上限", unit: "%" },
    { id: "extraDamage", label: "額外傷害", unit: "%" },
    { id: "arcaneExtraDamage", label: "秘法額外傷害", unit: "%" },
    { id: "finalDamage", label: "最終傷害（獨立乘算）", unit: "%" },
] as const;
export type MarionetteEventBuffStat = (typeof EVENT_BUFF_STATS)[number]["id"];

export interface MarionetteSettings extends CombatBonuses {
    panelMaxDamage: number; // 秘法狀態、拿手把的角色最大傷害，不含下列髒髒加成與攻擊係數
    characterBuildId: string; // 種族與變身，選項同聖盾
    raceSkill: boolean; // 種族特殊技能（主動），人偶術只有人類的適用
    /** 不在無狀態面板內的最大傷害，和面板一起吃攻擊係數；included = 面板已計入，不參與計算 */
    dirty: { included: boolean; petIds: string[]; banquet: number; holyWater: number; transformation: boolean; transformationReforge: number };
    eventBuffs: EventBuff<MarionetteEventBuffStat>[];
    buffs: { potion: boolean; battlefieldPercent: number; statusSupport: boolean; strengthGather: boolean; roar: boolean; roarReforge: number };
    sync10: boolean; // 秘法同步 10
    handle: HandleId;
    handleDamage: number; // 「其他手把」的人偶大傷
    handleSet: boolean; // 手把 + 人偶模型的套裝效果
    erg: { grade: ErgGrade; level: number };
    puppetEnchant: number;
    puppetOther: number;
    spiritAttack: number; // 精靈武器人偶攻擊力 0～70，面板不顯示
    weaponSpecialReformSStage: number; // 手把特殊改造 S（R 在 criticalDamage），只能擇一，兩者都有時以 S 為準
    puppetCritPercent: number; // 人偶暴擊傷害增加
    acts: Record<ActKey, { reforge: number; echo: number; circle: number }>;
    act4Rank18: boolean;
    act6Rank18: boolean;
    relic: Record<RelicKey, number>;
    ogham: Record<OghamKey, number>;
    oghamCombo: { id: OghamComboId; level: OghamComboLevel }; // 符文組合，只能擇一
    comboCardSlots: ComboCardSlot<ComboCardSkill>[]; // 連續技卡片，用平均加成獨立乘算
    extra: { weaponMain: number; weaponOff: number };
    arcaneExtraDamage: ArcaneExtraDamageState;
    wireDebuff: boolean;
    pierceLevel: number; // 身上的銳利等級，人偶打的招也吃
    /** 破防面板的結果；enabled 為 false 時當作沒有防保的目標 */
    armorBreak: ArmorBreakState;
    usage: Record<SkillId, number>;
    /** 間奏斬擊施放時場上有 1／2／3 具人偶的比例 %（每具各打 1 下，合計不是 100 時按比例換算） */
    interludePuppets: { one: number; two: number; three: number };
}

export function createDefaultSettings(): MarionetteSettings {
    const act = () => ({ reforge: 0, echo: 0, circle: 0 });
    return {
        panelMaxDamage: 1800,
        characterBuildId: CHARACTER_BUILDS[0].id,
        raceSkill: false,
        dirty: { included: false, petIds: [], banquet: 0, holyWater: 0, transformation: false, transformationReforge: 0 },
        eventBuffs: [],
        buffs: { potion: false, battlefieldPercent: 0, statusSupport: false, strengthGather: false, roar: false, roarReforge: 0 },
        sync10: true,
        handle: "soul",
        handleDamage: 0,
        handleSet: true,
        erg: { grade: "S", level: 50 },
        puppetEnchant: 0,
        puppetOther: 0,
        spiritAttack: 70,
        // 暴擊率只用在期望值（總輸出、裝備比較、傷害效益）
        ...createCombatBonuses({ criticalRate: { baseCriticalRatePercent: 100 }, criticalDamage: { weaponSpecialReforgeTier: 7 } }),
        weaponSpecialReformSStage: 0,
        puppetCritPercent: 80,
        acts: { act1: act(), act2: act(), act4: act(), act7: act() },
        act4Rank18: true,
        act6Rank18: true,
        relic: { interlude: 0, downbeat: 0, finale: 0 },
        ogham: { act1: 0, act2: 0, act4: 0, act7: 0, interlude: 0, tracking: 0, downbeat: 0, finale: 0, wire: 0 },
        oghamCombo: { id: "none", level: 9 },
        comboCardSlots: createComboCard(),
        extra: { weaponMain: 56, weaponOff: 56 },
        arcaneExtraDamage: createArcaneExtraDamage(),
        wireDebuff: false,
        pierceLevel: 0,
        armorBreak: createArmorBreak(),
        usage: Object.fromEntries(SKILL_IDS.map((id) => [id, 1])) as Record<SkillId, number>,
        interludePuppets: { one: 100, two: 0, three: 0 },
    };
}

/** 讀檔用：只收預設設定裡存在、型別相同的欄位；數字限制在 0 以上，選項與等級不合規就修正 */
export function mergeSettings(data: unknown): MarionetteSettings {
    const merge = (base: Record<string, unknown>, src: unknown) => {
        if (!src || typeof src !== "object" || Array.isArray(src)) return base;
        for (const key of Object.keys(base)) {
            if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
            const bv = base[key];
            const sv = (src as Record<string, unknown>)[key];
            if (bv && typeof bv === "object") merge(bv as Record<string, unknown>, sv);
            else if (typeof sv === "number" && typeof bv === "number") base[key] = Number.isFinite(sv) ? Math.max(0, sv) : bv;
            else if (typeof sv === typeof bv) base[key] = sv;
        }
        return base;
    };
    const s = merge(createDefaultSettings() as unknown as Record<string, unknown>, data) as unknown as MarionetteSettings;
    const level = (v: number, max: number) => Math.min(max, Math.round(v));
    const raw = (data && typeof data === "object" ? data : {}) as { eventBuffs?: unknown; dirty?: { petIds?: unknown }; buffs?: { hamster?: unknown }; oghamCombo?: unknown; comboCardSlots?: unknown; crescendoLevel?: unknown; ensembleLevel?: unknown; crit?: { reformS?: unknown; puppet?: unknown } };
    // 舊存檔只有倉鼠一個勾選
    const petIds = raw.dirty?.petIds ?? (raw.buffs?.hamster === true ? ["hamster"] : []);
    s.dirty.petIds = PET_BONUS_OPTIONS.map((p) => p.id).filter((id) => Array.isArray(petIds) && petIds.includes(id));
    s.eventBuffs = sanitizeEventBuffs(raw.eventBuffs, EVENT_BUFF_STATS);
    if (!CHARACTER_BUILDS.some((b) => b.id === s.characterBuildId)) s.characterBuildId = CHARACTER_BUILDS[0].id;
    s.comboCardSlots = readComboCardSlots(raw.comboCardSlots, COMBO_CARD_SKILLS) ?? createComboCard();
    s.arcaneExtraDamage = readArcaneExtraDamage(data);
    Object.assign(s, readCombatBonuses(data, createDefaultSettings()));
    // 舊存檔的特殊改造 S、人偶暴擊傷害放在 crit 裡
    const legacyNumber = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : fallback);
    s.weaponSpecialReformSStage = legacyNumber(raw.crit?.reformS, s.weaponSpecialReformSStage);
    s.puppetCritPercent = legacyNumber(raw.crit?.puppet, s.puppetCritPercent);
    s.dirty.transformationReforge = level(s.dirty.transformationReforge, 33);
    s.weaponSpecialReformSStage = level(s.weaponSpecialReformSStage, SPECIAL_REFORM_STAGE_COUNT);
    if (!HANDLES.some((h) => h.id === s.handle)) s.handle = "other";
    if (!["B", "A", "S", "dark"].includes(s.erg.grade)) s.erg.grade = "S";
    // 舊存檔的漸強、合奏是兩個等級欄位；兩個都有填時留合奏
    if (!raw.oghamCombo) {
        const old = ([["ensemble", raw.ensembleLevel], ["crescendo", raw.crescendoLevel]] as const).find(([, lv]) => OGHAM_COMBO_LEVELS.some((n) => n === lv));
        if (old) s.oghamCombo = { id: old[0], level: old[1] as OghamComboLevel };
    }
    if (!OGHAM_COMBOS.some((c) => c.id === s.oghamCombo.id)) s.oghamCombo.id = "none";
    if (!OGHAM_COMBO_LEVELS.includes(s.oghamCombo.level)) s.oghamCombo.level = 9;
    s.erg.level = level(s.erg.level, ERG_MAX_LEVEL);
    s.pierceLevel = level(s.pierceLevel, SHARP_LEVEL_MAX);
    s.spiritAttack = level(s.spiritAttack, 70);
    for (const f of ACT_FIELDS) {
        const a = s.acts[f.key];
        a.reforge = level(a.reforge, REFORGE_MAX_LEVEL);
        a.echo = level(a.echo, f.echoMax);
        a.circle = level(a.circle, MAGIC_CIRCLE_MAX_LEVEL);
    }
    for (const f of RELIC_FIELDS) s.relic[f.key] = level(s.relic[f.key], RELIC_MAX_LEVEL);
    return s;
}

/** 百分比相乘後捨去；1e-6 避免浮點誤差讓剛好整除的值少 1 */
const floorPercent = (value: number, percent: number) => Math.floor((value * percent) / 100 + 1e-6);

/** 聚能的人偶攻擊力（黑暗聚能保留 S 級 50 的數值）與黑暗聚能的第七幕倍率 */
export function calculateErg(erg: MarionetteSettings["erg"]): { attack: number; act7Percent: number } {
    if (erg.level <= 0 && erg.grade !== "dark") return { attack: 0, act7Percent: 0 };
    const handle = ergWeapons.find((w) => w.name === "人偶手把")!;
    const dark = erg.grade === "dark";
    const row = handle.levels[erg.grade === "dark" ? "S" : erg.grade].split(";")[(dark ? ERG_MAX_LEVEL : erg.level) - 1];
    return { attack: Number(row.split(",")[0]), act7Percent: dark ? (handle.darkMax * erg.level) / ERG_MAX_LEVEL : 0 };
}

const eventBuff = (s: MarionetteSettings, stat: MarionetteEventBuffStat) => sumEventBuffs(s.eventBuffs, stat);

/** 髒髒最大傷害各來源（依欄位計算，不管面板是否已計入） */
export function calculateDirty(s: MarionetteSettings) {
    const build = CHARACTER_BUILDS.find((b) => b.id === s.characterBuildId) ?? CHARACTER_BUILDS[0];
    return calculateDirtyMaxDamage({
        transformationId: s.dirty.transformation ? build.transformationId : "none",
        transformationReforgeLevel: s.dirty.transformationReforge,
        petIds: s.dirty.petIds,
        banquetBonus: s.dirty.banquet,
        eventBonus: eventBuff(s, "maxDamage"),
        holyWaterMaxDamage: s.dirty.holyWater,
    });
}

/** 日月的長期平均；隨機發動，所以只計入總輸出，不計入單次最大傷害 */
const sunMoonBonus = (s: MarionetteSettings, average: boolean) =>
    calculateSunMoonBonus({ ...s.extraDamage, sunMoonActive: average && s.extraDamage.sunMoonActive });

/** 要害貫通與狀態支援的最大傷害增加不能並用 */
export const statusSupportActive = (s: MarionetteSettings) => s.buffs.statusSupport && !s.finalIncreaseDamage.fatalPierceActive;

export function calculateAttack(s: MarionetteSettings, average = false) {
    const { potion, battlefieldPercent, strengthGather, roar, roarReforge } = s.buffs;
    // 藥水同時放大其他百分比增益（聖盾實測）；髒髒加成先加進面板再一起乘
    const k = potion ? POTION_MULTIPLIER : 1;
    const base = floorPercent(s.panelMaxDamage + (s.dirty.included ? 0 : calculateDirty(s).total) + sunMoonBonus(s, average).maxDamage, 100 * k);
    const field = 100 + battlefieldPercent * k;
    const support = 100 + (statusSupportActive(s) ? STATUS_SUPPORT_PERCENT : 0) * k;
    const gather = 100 + (strengthGather ? STRENGTH_GATHER_PERCENT : 0) * k;
    // 實測：沒有狂吼時逐步捨去，有狂吼時連乘到最後才捨去
    const character = roar
        ? floorPercent((base * field * support * gather) / 1e6, 100 + (ROAR_BASE_PERCENT + roarReforge * ROAR_REFORGE_STEP) * k)
        : floorPercent(floorPercent(floorPercent(base, field), support), gather);

    const handle = handleOf(s.handle);
    const erg = calculateErg(s.erg);
    const exclusive = PUPPET_SKILL_DAMAGE + (s.handle === "other" ? s.handleDamage : handle.damage) + erg.attack + s.puppetEnchant + s.puppetOther + eventBuff(s, "puppetDamage");
    const awakened = s.sync10 && battlefieldPercent > 0;
    const panel = character + 1 + floorPercent(exclusive, 100 + (s.sync10 ? battlefieldPercent / 2 : 0)) + (awakened ? AWAKENED_LIFE_ATTACK : 0);
    return { character, exclusive, puppetPanel: panel, puppet: panel + (handle.spirit ? s.spiritAttack : 0), awakened, ergAct7Percent: erg.act7Percent };
}

/** 暴擊倍率 %（含基礎 100%） */
export function calculateCrit(s: MarionetteSettings): { character: number; puppet: number } {
    const spirit = s.criticalDamage.spiritWeaponCritActive && handleOf(s.handle).spirit;
    const reform = s.weaponSpecialReformSStage > 0 ? 0 : specialReformRCrit(s.criticalDamage.weaponSpecialReforgeTier);
    const character = critDamagePercent({ ...s, criticalDamage: { ...s.criticalDamage, spiritWeaponCritActive: spirit } }, reform) + eventBuff(s, "criticalDamage");
    return { character, puppet: character + s.puppetCritPercent };
}

export const calculateCritRate = (s: MarionetteSettings) => Math.min(100, critRatePercent(s) + eventBuff(s, "criticalRate"));

const calculateArcaneExtra = (s: MarionetteSettings) => calculateArcaneExtraDamagePercent(s.arcaneExtraDamage) + eventBuff(s, "arcaneExtraDamage");

/** 通用額外 %（不含武器額外與甦醒的生命） */
export const calculateGeneralExtra = (s: MarionetteSettings, average = false) =>
    generalExtraPercent({ ...s, extraDamage: { ...s.extraDamage, sunMoonActive: average && s.extraDamage.sunMoonActive } }, s.buffs.battlefieldPercent) +
    specialReformSExtra(s.weaponSpecialReformSStage) +
    eventBuff(s, "extraDamage");

export const effectivePierce = (s: MarionetteSettings) => sharpWithVitalPierce(s.pierceLevel, s.finalIncreaseDamage.fatalPierceActive);

/** 達可達的強力威光：只有角色施放的弦音編織與間奏斬擊吃得到 */

/** 最終增加傷害（各項相乘），不含只對部分技能有效的威光；連續攻擊是機率追加，只計入總輸出 */
export const calculateFinalIncrease = (s: MarionetteSettings) =>
    finalIncreaseMultiplier({ ...s, finalIncreaseDamage: { ...s.finalIncreaseDamage, dakotaGlowActive: false, comboStrikeActive: false } }) *
    (1 + eventBuff(s, "finalDamage") / 100);

/** 種族特殊技能：只有「所有才能技能」的適用（人類）；弓術、近戰／鎖鏈的不適用 */
export function raceSkillInfo(s: MarionetteSettings) {
    const raceId = CHARACTER_BUILDS.find((b) => b.id === s.characterBuildId)?.raceId;
    const race = RACE_SKILL_OPTIONS.find((r) => r.id === raceId) ?? RACE_SKILL_OPTIONS[0];
    return { ...race, percent: race.appliesTo === "all" ? race.percent : 0 };
}

export function calculateActPercent(s: MarionetteSettings, key: ActKey, withCircle = true): number {
    const f = ACT_FIELDS.find((x) => x.key === key)!;
    const a = s.acts[key];
    return Math.max(a.reforge, a.echo) * f.step + (withCircle ? a.circle * f.circle : 0) + s.ogham[key];
}

/** 保護剩餘比例：single = 一般穿刺，double = 秘法採計部分的雙倍穿刺；critExtra 是 % */
export function calculateArmor(s: MarionetteSettings) {
    const a = armorBreakEffect(s.armorBreak, effectivePierce(s));
    return { single: 1 - a.single, double: 1 - a.double, taken: 1 + a.damageTaken, critExtra: s.armorBreak.enabled ? s.armorBreak.critExtraPercent : 0 };
}

export interface Factor {
    label: string;
    text: string;
}
export interface HitResult {
    label: string;
    noCrit: number;
    crit: number;
}
export interface SkillResult {
    id: SkillId;
    label: string;
    imageId: number;
    arcane: boolean;
    /** 多段技能的 hits 是否為同一次施放，要加總 */
    sum: boolean;
    hits: HitResult[];
    /** 施放一次會重複打幾下（平均值），沒給就是 1；hits 只列單下 */
    repeat?: number;
    factors: Factor[];
}

/** 間奏斬擊平均每次施放打幾下：場上每具人偶各 1 下 */
export function averageInterludePuppets({ interludePuppets: p }: MarionetteSettings): number {
    const total = p.one + p.two + p.three;
    return total > 0 ? (p.one + p.two * 2 + p.three * 3) / total : 1;
}

/** average：計入日月的平均加成（總輸出用），預設為單次最大傷害 */
export function calculateMarionette(s: MarionetteSettings, average = false) {
    const attack = calculateAttack(s, average);
    const crit = calculateCrit(s);
    const armor = calculateArmor(s);
    const handle = handleOf(s.handle);

    const talentExtra =
        calculateTalentExtraDamagePercent(s.extraDamage, handle.spirit);
    const general = calculateGeneralExtra(s, average);
    const arcaneExtra = calculateArcaneExtra(s);
    const puppetGeneral = general + (attack.awakened ? AWAKENED_LIFE_EXTRA_PERCENT : 0);
    const final = (1 + (s.extra.weaponMain + s.extra.weaponOff) / 100) * calculateFinalIncrease(s);
    const dakota = s.finalIncreaseDamage.dakotaGlowActive ? 1 + DAKOTA_PERCENT / 100 : 1;
    const race = 1 + (s.raceSkill ? raceSkillInfo(s).percent : 0) / 100;
    const debuff = s.wireDebuff ? 1 + WIRE_DEBUFF_PERCENT / 100 : 1;
    const act2Increase = 1 + (handle.act2 + (s.handleSet ? handle.setAct2 : 0)) / 100;
    const act7Increase = 1 + (s.handleSet ? handle.setAct7 : 0) / 100;

    const act1 = [480 + calculateActPercent(s, "act1")];
    const act2Bonus = calculateActPercent(s, "act2", false);
    const act2 = [392 + act2Bonus + s.acts.act2.circle * 4, 392 + act2Bonus, 560 + act2Bonus];
    const act4 = [(s.act4Rank18 ? 1020 : 840) + calculateActPercent(s, "act4")];
    const act6 = s.act6Rank18 ? 215 : 200;
    const act7 = [2580 + calculateActPercent(s, "act7") + attack.ergAct7Percent];

    const pct = (n: number) => `${Math.round(n * 100) / 100}%`;
    const mul = (n: number) => `×${Math.round(n * 1e6) / 1e6}`;
    const target = (atk: number, percent: number, critPercent: number | null) => {
        const base = floorPercent(atk, percent);
        return critPercent === null ? base : floorPercent(base, critPercent);
    };
    const both = (fn: (isCrit: boolean) => number) => ({ noCrit: fn(false), crit: fn(true) });

    const targetFactors: Factor[] = [
        ...(armor.taken === 1 ? [] : [{ label: "所受傷害增加", text: mul(armor.taken) }]),
        ...(armor.critExtra ? [{ label: "暴擊時通用額外", text: `+${pct(armor.critExtra)}` }] : []),
    ];

    const comboCard = (id: ComboCardSkill) => 1 + comboCardAverage(s.comboCardSlots, id) / 100;
    const talentHit = (id: ComboCardSkill, label: string, percent: number, increase = 1): HitResult => ({
        label,
        ...both((c) => target(attack.puppet, percent, c ? crit.puppet : null) * armor.single * (1 + (puppetGeneral + talentExtra + (c ? armor.critExtra : 0)) / 100) * increase * race * final * comboCard(id) * debuff * armor.taken),
    });
    const talentFactors = (id: ComboCardSkill, percents: number[], increase = 1): Factor[] => [
        { label: "人偶攻擊力", text: String(attack.puppet) },
        { label: "技能倍率", text: percents.map(pct).join("、") },
        { label: "人偶暴擊倍率", text: pct(crit.puppet) },
        { label: "1 + 通用額外 + 才能額外", text: mul(1 + (puppetGeneral + talentExtra) / 100) },
        { label: "才能增加（手把、種族技能）", text: mul(increase * race) },
        { label: "武器額外 × 最終增加", text: mul(final) },
        ...(comboCard(id) === 1 ? [] : [{ label: "連續技卡片（平均）", text: mul(comboCard(id)) }]),
        { label: "弦音編織減益", text: mul(debuff) },
        ...(s.armorBreak.enabled ? [{ label: "目標保護", text: mul(armor.single) }] : []),
        ...targetFactors,
    ];

    interface ArcaneInput {
        borrowed: number[]; // 採計技能各段倍率 %
        ratio?: number; // 採計比例 %
        increase?: number; // 採計那一幕的才能增加
        percent: number; // 秘法倍率 %
        by: "puppet" | "character" | "wire";
    }
    // 間奏斬擊由角色施放，但用人偶攻擊力與人偶暴擊；弦音編織用角色大傷與角色暴擊，且不吃才能額外
    const arcaneHit = (label: string, { borrowed, ratio = 100, increase = 1, percent, by }: ArcaneInput): HitResult => {
        const atk = by === "wire" ? attack.character : attack.puppet;
        const critPercent = by === "wire" ? crit.character : crit.puppet;
        const talent = by === "wire" ? 1 : (1 + talentExtra / 100) * race;
        const extraPercent = (by === "puppet" ? puppetGeneral : general) + arcaneExtra;
        return {
            label,
            ...both((c) => {
                const cp = c ? critPercent : null;
                const borrowedTarget = borrowed.reduce((sum, p) => sum + target(atk, p, cp), 0);
                const extra = 1 + (extraPercent + (c ? armor.critExtra : 0)) / 100;
                const total = ((borrowedTarget * ratio * talent * increase) / 100) * armor.double + target(atk, percent, cp) * armor.single;
                return total * extra * final * (by === "puppet" ? debuff : dakota) * armor.taken;
            }),
        };
    };
    const arcaneFactors = (from: string, { borrowed, ratio = 100, increase = 1, percent, by }: ArcaneInput, percentText = pct(percent)): Factor[] => [
        { label: by === "wire" ? "角色大傷" : "人偶攻擊力", text: String(by === "wire" ? attack.character : attack.puppet) },
        { label: `採計${from}`, text: `${borrowed.map(pct).join("、")}${ratio === 100 ? "" : ` 的 ${pct(ratio)}`}` },
        ...(by === "wire" ? [] : [{ label: "採計部分 × (1 + 才能額外)", text: mul(1 + talentExtra / 100) }]),
        ...(by === "wire" || increase * race === 1 ? [] : [{ label: "採計部分 × 才能增加（手把、種族技能）", text: mul(increase * race) }]),
        { label: "秘法倍率", text: percentText },
        { label: by === "wire" ? "角色暴擊倍率" : "人偶暴擊倍率", text: pct(by === "wire" ? crit.character : crit.puppet) },
        { label: "1 + 通用額外 + 秘法額外", text: mul(1 + ((by === "puppet" ? puppetGeneral : general) + arcaneExtra) / 100) },
        { label: "武器額外 × 最終增加", text: mul(final) },
        ...(by === "puppet" ? [{ label: "弦音編織減益", text: mul(debuff) }] : [{ label: "達可達的強力威光", text: mul(dakota) }]),
        ...(s.armorBreak.enabled
            ? [
                  { label: "目標保護：採計部分（雙倍穿刺）", text: mul(armor.double) },
                  ...(percent ? [{ label: "目標保護：秘法倍率", text: mul(armor.single) }] : []),
              ]
            : []),
        ...targetFactors,
    ];
    const arcaneSkill = (id: SkillId, label: string, imageId: number, from: string, input: ArcaneInput): SkillResult => ({
        id, label, imageId, arcane: true, sum: false, hits: [arcaneHit("單次", input)], factors: arcaneFactors(from, input),
    });

    const downbeat = arcaneSkill("downbeat", "重拍強音", 59161, "第二幕三段", { borrowed: act2, increase: act2Increase, percent: 500 + s.relic.downbeat * 70 + s.ogham.downbeat, by: "puppet" });
    const comboPercent = (id: OghamComboId) => (s.oghamCombo.id === id ? (OGHAM_COMBOS.find((c) => c.id === id)?.percent[s.oghamCombo.level] ?? 0) : 0);
    // 合奏、陷阱：同一招改成 3 下，每下為原傷害的一定比例
    const tripleHit = (skill: SkillResult, id: "ensemble" | "trap", name: string) => {
        const percent = comboPercent(id);
        if (!percent) return skill;
        const { noCrit, crit: critDamage } = skill.hits[0];
        return {
            ...skill,
            sum: true,
            hits: [1, 2, 3].map((n) => ({ label: `${name}第 ${n} 下`, noCrit: (noCrit * percent) / 100, crit: (critDamage * percent) / 100 })),
            factors: [...skill.factors, { label: `符文組合：${name}`, text: `${pct(percent)} × 3 下` }],
        };
    };

    const interludeRatio = 50 + s.relic.interlude * 2 + s.ogham.interlude;
    const crescendo = comboPercent("crescendo");

    const finaleBase: ArcaneInput = { borrowed: act7, increase: act7Increase, percent: s.ogham.finale, by: "puppet" };
    const finaleEcho: ArcaneInput = { ...finaleBase, percent: s.ogham.finale + (s.sync10 ? 500 : 0) + s.relic.finale * 150 };

    const skills: SkillResult[] = [
        { id: "act1", label: "第一幕：偶然的衝突", imageId: 54102, arcane: false, sum: false, hits: [talentHit("act1", "單次", act1[0])], factors: talentFactors("act1", act1) },
        {
            id: "act2", label: "第二幕：激增的憤怒", imageId: 54101, arcane: false, sum: true,
            hits: act2.map((p, i) => talentHit("act2", `第 ${i + 1} 段`, p, act2Increase)),
            factors: talentFactors("act2", act2, act2Increase),
        },
        { id: "act4", label: "第四幕：嫉妒的化身", imageId: 54103, arcane: false, sum: false, hits: [talentHit("act4", "單次", act4[0])], factors: talentFactors("act4", act4) },
        { id: "act6", label: "第六幕：誘惑的圈套", imageId: 54104, arcane: false, sum: false, hits: [talentHit("act6", "單次", act6)], factors: talentFactors("act6", [act6]) },
        {
            id: "act7", label: "第七幕：狂亂的奔走", imageId: 54105, arcane: false, sum: false,
            hits: [talentHit("act7", "首次被擊", act7[0], act7Increase), talentHit("act7", "後續被擊", 100, act7Increase)],
            factors: talentFactors("act7", [act7[0], 100], act7Increase),
        },
        { ...arcaneSkill("tracking", "律動步伐", 59162, "第一幕", { borrowed: act1, percent: 300 + s.ogham.tracking, by: "puppet" }), repeat: TRACKING_HITS },
        tripleHit(downbeat, "ensemble", "合奏"),
        {
            ...arcaneSkill("interlude", "間奏斬擊", 59165, "第四幕", { borrowed: act4, ratio: crescendo ? (interludeRatio + crescendo) * CRESCENDO_STACKS : interludeRatio, percent: 0, by: "character" }),
            repeat: averageInterludePuppets(s),
        },
        {
            id: "finale", label: "壯麗終曲", imageId: 59163, arcane: true, sum: true,
            hits: [arcaneHit("巨像人偶", finaleBase), arcaneHit("小丑人偶", finaleBase), arcaneHit("回聲人偶", finaleEcho)],
            factors: arcaneFactors("第七幕首次被擊", finaleEcho, `巨像、小丑 ${pct(finaleBase.percent)}；回聲 ${pct(finaleEcho.percent)}`),
        },
        tripleHit(arcaneSkill("wire", "弦音編織", 59164, "旋律衝擊", { borrowed: [500], percent: 600 + s.ogham.wire, by: "wire" }), "trap", "陷阱"),
    ];
    return { attack, crit, armor, talentExtra, general, puppetGeneral, arcaneExtra, final, skills };
}

/** 單次施放的期望傷害（以最大傷害計）：多段加總並乘上施放一次的命中次數，第七幕只算首次被擊 */
export function expectedDamage(skill: SkillResult, critRatePercent: number): number {
    const hits = skill.sum ? skill.hits : skill.hits.slice(0, 1);
    return hits.reduce((sum, h) => sum + h.noCrit + ((h.crit - h.noCrit) * critRatePercent) / 100, 0) * (skill.repeat ?? 1);
}

/** 總輸出用的期望值：日月的平均加成與連續攻擊都在這裡計入 */
export function calculateOutput(s: MarionetteSettings, usage = s.usage) {
    const result = calculateMarionette(s, true);
    const critRate = calculateCritRate(s);
    const comboStrike = s.finalIncreaseDamage.comboStrikeActive ? 1 + comboStrikeStats(s).percent / 100 : 1;
    const skills = result.skills.map((skill) => {
        const damage = expectedDamage(skill, critRate) * comboStrike;
        return { id: skill.id, label: skill.label, imageId: skill.imageId, damage, subtotal: damage * (usage[skill.id] ?? 0) };
    });
    return { result, skills, total: skills.reduce((sum, x) => sum + x.subtotal, 0) };
}


/** 傷害效益：每次只改一項，和目前設定的總輸出比較，並換算成等同多少面板最大傷害；已達上限、已開啟或沒有影響的項目不列 */
export function calculateEfficiency(s: MarionetteSettings): EfficiencyRow[] {
    const current = calculateOutput(s).total;
    if (current <= 0) return [];
    type Tweak = (copy: MarionetteSettings) => void;
    const gainOf = (tweak: Tweak) => {
        const copy: MarionetteSettings = JSON.parse(JSON.stringify(s));
        tweak(copy);
        return calculateOutput(copy).total / current - 1;
    };
    // 攻擊力逐步捨去成整數，+1 的增幅會跳動，所以量 +100 再除以 100
    const FLAT = 100;
    const panelGain = gainOf((c) => (c.panelMaxDamage += FLAT)) / FLAT;
    const rows: EfficiencyRow[] = [];
    const add = (group: string, label: string, unit: string, tweak: Tweak, note?: string, steps = 1) => {
        const gain = gainOf(tweak) / steps;
        if (Math.abs(gain) > 1e-9) rows.push({ id: `${group}-${label}`, group, label, sortedLabel: group.includes("（") ? `${group.split("（")[0]} ${label}` : undefined, unit, gain, equivalent: panelGain > 0 ? gain / panelGain : 0, note });
    };
    const toggle = (group: string, label: string, on: boolean, tweak: Tweak, note?: string) => {
        if (!on) add(group, label, EFFICIENCY_TOGGLE_UNIT, tweak, note);
    };
    const spirit = handleOf(s.handle).spirit;

    const attack = "攻擊力／暴擊";
    add(attack, "面板最大傷害", "1 點", (c) => (c.panelMaxDamage += FLAT), undefined, FLAT);
    add(attack, "人偶最大傷害", "1 點", (c) => (c.puppetOther += FLAT), "賦予、聖水、細工、歐甘等人偶專屬的最大傷害，弦音編織吃不到。", FLAT);
    add(attack, "暴擊傷害", "1%", (c) => (c.criticalDamage.otherPercent += 1));
    add(attack, "人偶暴擊傷害增加", "1%", (c) => (c.puppetCritPercent += 1), "弦音編織吃不到。");
    if (calculateCritRate(s) < 100) add(attack, "暴擊率上限", "1%", (c) => (c.criticalRate.baseCriticalRatePercent += 1));
    if (!s.weaponSpecialReformSStage && s.criticalDamage.weaponSpecialReforgeTier < SPECIAL_REFORM_STAGE_COUNT) add(attack, "武器特殊改造 R", "1 階", (c) => c.criticalDamage.weaponSpecialReforgeTier++);

    const extra = "額外傷害／增傷倍率";
    add(extra, "武器額外傷害", "1%", (c) => (c.extra.weaponMain += 1));
    add(extra, "額外傷害", "1%", (c) => (c.extraDamage.otherPercent += 1), "稱號、圖騰、農場模型、套裝等相加的通用額外傷害。");
    add(extra, "才能額外傷害", "1%", (c) => (c.extraDamage.talentOtherPercent += 1), "秘法技能只有採計各幕的部分吃得到，弦音編織不吃。");
    add(extra, "秘法額外傷害", "1%", (c) => (c.arcaneExtraDamage.otherPercent += 1), "只影響秘法技能，各幕不吃。");
    add(extra, "最終增加傷害", "1%", (c) => c.eventBuffs.push({ stat: "finalDamage", value: 1, active: true }), "再多一個 +1% 的乘算來源。");

    const skill = "技能倍率／銳利";
    for (const f of ACT_FIELDS) {
        const a = s.acts[f.key];
        const name = f.label.split("：")[0];
        if (a.reforge < REFORGE_MAX_LEVEL) add(skill, `${name} 細工`, "1 級", (c) => c.acts[f.key].reforge++);
        if (a.echo < f.echoMax) add(skill, `${name} 回音石`, "1 級", (c) => c.acts[f.key].echo++);
        if (a.circle < MAGIC_CIRCLE_MAX_LEVEL) add(skill, `${name} 魔法陣`, "1 級", (c) => c.acts[f.key].circle++);
    }
    if (s.erg.level < ERG_MAX_LEVEL) add(skill, s.erg.grade === "dark" ? "黑暗聚能" : "聚能", "1 級", (c) => c.erg.level++);
    else if (s.erg.grade === "S") add(skill, "黑暗聚能", "1 級", (c) => (c.erg = { grade: "dark", level: 1 }), "保留 S 級 50 的人偶攻擊力，第七幕倍率每級 +7%。");
    if (effectivePierce(s) < SHARP_LEVEL_MAX) add(skill, "銳利等級", "1 級", (c) => c.pierceLevel++, "需在「目標與破防」分頁勾選套用才有影響。");

    for (const f of RELIC_FIELDS) if (s.relic[f.key] < RELIC_MAX_LEVEL) add("穆利亞斯的遺物", f.label, "1 級", (c) => c.relic[f.key]++);
    for (const f of OGHAM_FIELDS) add("歐甘詞條（一條滿級）", f.label, `+${f.max}%`, (c) => (c.ogham[f.key] += f.max));
    for (const a of HOLY_WATER_ABILITIES) {
        if (a.id === "maxDamage") add("聖水（一格填滿）", "最大傷害", `+${a.max}`, (c) => (c.panelMaxDamage += a.max));
        if (a.id === "criticalDamage") add("聖水（一格填滿）", "暴擊傷害", `+${a.max}%`, (c) => (c.criticalDamage.holyWaterPercent += a.max));
    }

    const buff = "攻擊係數";
    add(buff, "戰場的序曲", "1%", (c) => (c.buffs.battlefieldPercent += 1), s.sync10 && !s.buffs.battlefieldPercent ? "包含第一次觸發甦醒的生命的效果。" : undefined);
    toggle(buff, "物理攻擊力增加藥水（×1.2）", s.buffs.potion, (c) => (c.buffs.potion = true), "也會放大其他百分比增益。");
    toggle(buff, `狀態支援（+${STATUS_SUPPORT_PERCENT}%）`, s.buffs.statusSupport, (c) => (c.buffs.statusSupport = true));
    toggle(buff, `力量團聚（+${STRENGTH_GATHER_PERCENT}%）`, s.buffs.strengthGather, (c) => (c.buffs.strengthGather = true));
    toggle(buff, "戰場上的狂吼", s.buffs.roar, (c) => (c.buffs.roar = true));

    const other = "種族技能／變身／套裝／其他開關";
    toggle(other, "種族特殊技能", s.raceSkill, (c) => (c.raceSkill = true), "只有人類的適用（才能增加 5%）。");
    toggle(other, "變身", s.dirty.transformation, (c) => (c.dirty.transformation = true));
    for (const e of EQUIP_SETS) if (e.id !== "none") toggle(other, `${e.label}套裝`, getEquipSet(s.extraDamage) === e.id, (c) => (c.extraDamage = withEquipSet(c.extraDamage, e.id)), "會取代目前的套裝，所以可能是負的。");
    toggle(other, "秘法同步 10", s.sync10, (c) => (c.sync10 = true));
    toggle(other, "聖詠演奏", s.extraDamage.hymnBattlefieldBonusActive, (c) => (c.extraDamage.hymnBattlefieldBonusActive = true));
    if (spirit) toggle(other, "精靈武器 弱點分析", s.extraDamage.spiritWeaknessActive, (c) => (c.extraDamage.spiritWeaknessActive = true));
    toggle(other, "拉狄卡的氣息（人類藍月亮）", s.extraDamage.radicaActive, (c) => (c.extraDamage.radicaActive = true));
    toggle(other, "末日長袍（台服未開放，通用額外 +5%）", s.extraDamage.doomRobeActive, (c) => (c.extraDamage.doomRobeActive = true));
    if (spirit) toggle(other, "精靈武器 狂暴化", s.extraDamage.spiritBerserkActive, (c) => (c.extraDamage.spiritBerserkActive = true));
    toggle(other, "精靈武器 實體化 10%", s.extraDamage.spiritTransformActive, (c) => (c.extraDamage.spiritTransformActive = true));
    toggle(other, "弦音編織減益", s.wireDebuff, (c) => (c.wireDebuff = true));
    toggle(other, "不完美的空想王冠光環", s.arcaneExtraDamage.imperfectCrownAuraActive, (c) => (c.arcaneExtraDamage.imperfectCrownAuraActive = true));
    toggle(other, "戰鬥服務（VIP 已包含，+1%）", s.finalIncreaseDamage.combatServiceBuffActive, (c) => (c.finalIncreaseDamage.combatServiceBuffActive = true));
    toggle(other, "達可達的強力威光", s.finalIncreaseDamage.dakotaGlowActive, (c) => (c.finalIncreaseDamage.dakotaGlowActive = true), "只有弦音編織和間奏斬擊吃得到。");
    toggle(other, "名匠的研磨劑（最終傷害 +3%）", s.finalIncreaseDamage.masterAbrasiveActive, (c) => (c.finalIncreaseDamage.masterAbrasiveActive = true));
    toggle(other, `要害貫通（+${fatalPiercePercent(s)}%）`, s.finalIncreaseDamage.fatalPierceActive, (c) => (c.finalIncreaseDamage.fatalPierceActive = true), "銳利 +1，但狀態支援會失效，所以可能是負的。");
    toggle(other, "連續攻擊發動機率 6%", s.finalIncreaseDamage.comboStrikeChanceSetActive || !s.finalIncreaseDamage.comboStrikeActive, (c) => (c.finalIncreaseDamage.comboStrikeChanceSetActive = true));
    return rows;
}

export const MARIONETTE_TRADEOFF: TradeoffModel<MarionetteSettings> = {
    stats: [
        { id: "maxDamage", label: "大傷", unit: "", defaultAmount: 25 },
        { id: "criticalDamage", label: "暴擊傷害", unit: "%", defaultAmount: 5 },
        { id: "puppetDamage", label: "人偶大傷", unit: "", defaultAmount: 25 },
        { id: "extraDamage", label: "額外傷害", unit: "%", defaultAmount: 1 },
        { id: "arcaneExtraDamage", label: "秘法額外傷害", unit: "%", defaultAmount: 1 },
        ...ACT_FIELDS.map((f) => ({ id: f.key, label: `${f.label.split("：")[0]}細工`, unit: " 級", defaultAmount: 1 })),
        ...SET_STATS,
    ],
    axes: [
        { id: "maxDamage", label: "面板最大傷害", short: "大傷", unit: "", range: "scale", current: (s) => s.panelMaxDamage },
        { id: "criticalDamage", label: "角色暴擊傷害", short: "暴擊傷害", unit: "%", range: "offset", current: (s) => calculateCrit(s).character },
    ],
    withStat: (s, stat, amount) => {
        if (stat === "maxDamage") return { ...s, panelMaxDamage: s.panelMaxDamage + amount };
        const act = ACT_FIELDS.find((f) => f.key === stat);
        if (act) return { ...s, acts: { ...s.acts, [act.key]: { ...s.acts[act.key], reforge: s.acts[act.key].reforge + amount } } };
        return { ...s, eventBuffs: [...s.eventBuffs, { stat: stat as MarionetteEventBuffStat, value: amount, active: true }] };
    },
    withSet: (s, set, sunMoonFightSeconds) => ({ ...s, extraDamage: { ...withEquipSet(s.extraDamage, set), sunMoonFightSeconds } }),
    reform: {
        stages: () => SPECIAL_REFORM_STAGES,
        apply: (s, reform) => {
            const stageS = reform?.kind === "S" ? reform.stage : 0;
            return {
                ...s,
                panelMaxDamage: Math.max(0, s.panelMaxDamage - specialReformSMaxDamage(s.weaponSpecialReformSStage) + specialReformSMaxDamage(stageS)),
                weaponSpecialReformSStage: stageS,
                criticalDamage: { ...s.criticalDamage, weaponSpecialReforgeTier: reform?.kind === "R" ? reform.stage : 0 },
            };
        },
        note: "S 另外計入附帶的大傷（S7 +155、S8 +170）；手把沒有實測資料，先套用雙手武器的數值。",
    },
    holyWater: {
        stats: [
            { id: "attack", label: "大傷", unit: "", max: 30 },
            { id: "criticalDamage", label: "暴傷", unit: "%", max: 4 },
        ],
        current: (s) => ({ attack: s.dirty.holyWater, criticalDamage: s.criticalDamage.holyWaterPercent }),
        apply: (s, t) => ({
            ...s,
            // 面板已計入髒髒時，聖水大傷含在面板裡
            panelMaxDamage: s.dirty.included ? Math.max(0, s.panelMaxDamage - s.dirty.holyWater + (t.attack ?? 0)) : s.panelMaxDamage,
            dirty: { ...s.dirty, holyWater: t.attack ?? 0 },
            criticalDamage: { ...s.criticalDamage, holyWaterPercent: t.criticalDamage ?? 0 },
        }),
        note: "不含「武器」分頁的人偶大傷聖水。",
    },
    transformation: {
        available: (s) => !s.dirty.included && CHARACTER_BUILDS.some((b) => b.id === s.characterBuildId && b.transformationId !== "none"),
        active: (s) => s.dirty.transformation,
        apply: (s, on) => ({ ...s, dirty: { ...s.dirty, transformation: on } }),
    },
    total: (s) => calculateOutput(s).total,
    ready: (s) => s.panelMaxDamage > 0,
    emptyHint: "請先填面板最大傷害和技能使用次數。",
    note: "縱軸是總輸出增幅，其他設定維持目前值。細工的價值取決於「技能使用次數」。",
};
