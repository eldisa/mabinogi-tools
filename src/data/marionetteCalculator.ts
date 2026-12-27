import { cylinderReformRCrit } from "./alchemyCalculator";
import { ergWeapons, ERG_MAX_LEVEL, type ErgGrade } from "./erg";
import { CRITICAL_DAMAGE_SET_BONUS, type CriticalDamageSetTier } from "./mabinogiCombat";
import { netPierceLevel, protRate, SHARP_LEVEL_MAX } from "../utils/protectionCompare";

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
export const HAMSTER_DAMAGE = 40;
export const STATUS_SUPPORT_PERCENT = 12;
export const ROAR_BASE_PERCENT = 31.2;
export const ROAR_REFORGE_STEP = 0.2;
export const WIRE_DEBUFF_PERCENT = 15;
export const WEAKNESS_PERCENT = 10;
export const BERSERK_PERCENT = 10;
const BASE_CRIT_PERCENT = 150;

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

/** 歐甘詞條合計 %：照遺物直接加進倍率；弦音編織尚未實測，其餘已實測 */
export const OGHAM_FIELDS = [
    { key: "act1", label: "第一幕" },
    { key: "act2", label: "第二幕（三段都加）" },
    { key: "act4", label: "第四幕" },
    { key: "act7", label: "第七幕" },
    { key: "interlude", label: "間奏斬擊（採計比例）" },
    { key: "tracking", label: "律動步伐" },
    { key: "downbeat", label: "重拍強音" },
    { key: "finale", label: "壯麗終曲（三種人偶）" },
    { key: "wire", label: "弦音編織" },
] as const;
export type OghamKey = (typeof OGHAM_FIELDS)[number]["key"];

export const SKILL_IDS = ["act1", "act2", "act4", "act6", "act7", "tracking", "downbeat", "interlude", "finale", "wire"] as const;
export type SkillId = (typeof SKILL_IDS)[number];

/** 歐甘組合技「重拍強音：合奏」：等級 → 每一下占重拍強音傷害的 %，共 3 下（9 級已實測，5～8 級依遊戲說明） */
export const ENSEMBLE_PERCENT: Record<number, number> = { 5: 60, 6: 70, 7: 80, 8: 90, 9: 100 };

/** 歐甘組合技「間奏斬擊：漸強」：等級 → 每層加進採計比例的 %；傷害 = (採計比例 + 此值) × 層數，以疊滿 3 層計（8 級已實測，其餘依遊戲說明） */
export const CRESCENDO_PERCENT: Record<number, number> = { 5: 5, 6: 8, 7: 12, 8: 16, 9: 20 };
const CRESCENDO_STACKS = 3;

export const COMBO_CARD_OPTIONS = [0, 10, 22, 37, 57, 87];

export interface MarionetteSettings {
    panelMaxDamage: number; // 秘法狀態、拿手把的角色最大傷害，不含下列增益
    buffs: { battlefieldPercent: number; statusSupport: boolean; roar: boolean; roarReforge: number; hamster: boolean };
    sync10: boolean; // 秘法同步 10
    handle: HandleId;
    handleDamage: number; // 「其他手把」的人偶大傷
    handleSet: boolean; // 手把 + 人偶模型的套裝效果
    erg: { grade: ErgGrade; level: number };
    puppetEnchant: number;
    puppetOther: number;
    spiritAttack: number; // 精靈武器人偶攻擊力 0～70，面板不顯示
    crit: { reformR: number; grade: boolean; spirit: boolean; setTier: CriticalDamageSetTier; totem: boolean; other: number; puppet: number };
    acts: Record<ActKey, { reforge: number; echo: number; circle: number }>;
    act4Rank18: boolean;
    act6Rank18: boolean;
    relic: Record<RelicKey, number>;
    ogham: Record<OghamKey, number>;
    crescendoLevel: number; // 組合技「漸強」等級，0 = 沒有
    ensembleLevel: number; // 組合技「合奏」等級，0 = 沒有
    extra: { weaponMain: number; weaponOff: number; general: number; arcane: number; talentOther: number };
    weakness: boolean;
    berserk: boolean;
    materializePercent: number; // 實體化是增益，施放後換手把仍在，不綁手把
    wireDebuff: boolean;
    vip: boolean;
    craftsman: boolean;
    pierceLevel: number; // 身上的銳利等級，人偶打的招也吃
    /** 破防面板的結果；enabled 為 false 時當作沒有防保的目標 */
    armorBreak: { enabled: boolean; protBeforePierce: number; pierceResist: number; damageTakenPercent: number; critExtraPercent: number };
    comboCardPercent: number;
    critRatePercent: number; // 只用在期望值（總輸出、裝備比較、傷害效益）
    usage: Record<SkillId, number>;
}

export function createDefaultSettings(): MarionetteSettings {
    const act = () => ({ reforge: 0, echo: 0, circle: 0 });
    return {
        panelMaxDamage: 1800,
        buffs: { battlefieldPercent: 0, statusSupport: false, roar: false, roarReforge: 0, hamster: false },
        sync10: true,
        handle: "soul",
        handleDamage: 0,
        handleSet: true,
        erg: { grade: "S", level: 50 },
        puppetEnchant: 0,
        puppetOther: 0,
        spiritAttack: 70,
        crit: { reformR: 7, grade: true, spirit: true, setTier: "none", totem: false, other: 0, puppet: 80 },
        acts: { act1: act(), act2: act(), act4: act(), act7: act() },
        act4Rank18: true,
        act6Rank18: true,
        relic: { interlude: 0, downbeat: 0, finale: 0 },
        ogham: { act1: 0, act2: 0, act4: 0, act7: 0, interlude: 0, tracking: 0, downbeat: 0, finale: 0, wire: 0 },
        crescendoLevel: 0,
        ensembleLevel: 0,
        extra: { weaponMain: 56, weaponOff: 56, general: 0, arcane: 0, talentOther: 0 },
        weakness: false,
        berserk: false,
        materializePercent: 0,
        wireDebuff: false,
        vip: true,
        craftsman: false,
        pierceLevel: 0,
        armorBreak: { enabled: false, protBeforePierce: 0, pierceResist: 0, damageTakenPercent: 0, critExtraPercent: 0 },
        comboCardPercent: 0,
        critRatePercent: 100,
        usage: Object.fromEntries(SKILL_IDS.map((id) => [id, 1])) as Record<SkillId, number>,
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
    if (!HANDLES.some((h) => h.id === s.handle)) s.handle = "other";
    if (!["B", "A", "S", "dark"].includes(s.erg.grade)) s.erg.grade = "S";
    if (!Object.prototype.hasOwnProperty.call(CRITICAL_DAMAGE_SET_BONUS, s.crit.setTier)) s.crit.setTier = "none";
    if (!Object.prototype.hasOwnProperty.call(CRESCENDO_PERCENT, s.crescendoLevel)) s.crescendoLevel = 0;
    if (!Object.prototype.hasOwnProperty.call(ENSEMBLE_PERCENT, s.ensembleLevel)) s.ensembleLevel = 0;
    s.erg.level = level(s.erg.level, ERG_MAX_LEVEL);
    s.critRatePercent = Math.min(100, s.critRatePercent);
    s.pierceLevel = level(s.pierceLevel, SHARP_LEVEL_MAX);
    s.spiritAttack = level(s.spiritAttack, 70);
    s.crit.reformR = level(s.crit.reformR, 8);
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
    if (erg.level <= 0) return { attack: 0, act7Percent: 0 };
    const handle = ergWeapons.find((w) => w.name === "人偶手把")!;
    const dark = erg.grade === "dark";
    const row = handle.levels[erg.grade === "dark" ? "S" : erg.grade].split(";")[(dark ? ERG_MAX_LEVEL : erg.level) - 1];
    return { attack: Number(row.split(",")[0]), act7Percent: dark ? (handle.darkMax * erg.level) / ERG_MAX_LEVEL : 0 };
}

export function calculateAttack(s: MarionetteSettings) {
    const { battlefieldPercent, statusSupport, roar, roarReforge, hamster } = s.buffs;
    const field = 100 + battlefieldPercent;
    const support = 100 + (statusSupport ? STATUS_SUPPORT_PERCENT : 0);
    // 實測：沒有狂吼時逐步捨去，有狂吼時連乘到最後才捨去
    const buffed = roar
        ? floorPercent((s.panelMaxDamage * field * support) / 10000, 100 + ROAR_BASE_PERCENT + roarReforge * ROAR_REFORGE_STEP)
        : floorPercent(floorPercent(s.panelMaxDamage, field), support);
    const character = buffed + (hamster ? HAMSTER_DAMAGE : 0);

    const handle = handleOf(s.handle);
    const erg = calculateErg(s.erg);
    const exclusive = PUPPET_SKILL_DAMAGE + (s.handle === "other" ? s.handleDamage : handle.damage) + erg.attack + s.puppetEnchant + s.puppetOther;
    const awakened = s.sync10 && battlefieldPercent > 0;
    const panel = character + 1 + floorPercent(exclusive, 100 + (s.sync10 ? battlefieldPercent / 2 : 0)) + (awakened ? AWAKENED_LIFE_ATTACK : 0);
    return { character, exclusive, puppetPanel: panel, puppet: panel + (handle.spirit ? s.spiritAttack : 0), awakened, ergAct7Percent: erg.act7Percent };
}

/** 暴擊倍率 %（含基礎 100%） */
export function calculateCrit(s: MarionetteSettings): { character: number; puppet: number } {
    const c = s.crit;
    const character =
        100 + BASE_CRIT_PERCENT + cylinderReformRCrit(c.reformR) + (c.grade ? 10 : 0) + (c.spirit && handleOf(s.handle).spirit ? 15 : 0) + CRITICAL_DAMAGE_SET_BONUS[c.setTier] + (c.totem ? 5 : 0) + c.other;
    return { character, puppet: character + c.puppet };
}

export function calculateActPercent(s: MarionetteSettings, key: ActKey, withCircle = true): number {
    const f = ACT_FIELDS.find((x) => x.key === key)!;
    const a = s.acts[key];
    return Math.max(a.reforge, a.echo) * f.step + (withCircle ? a.circle * f.circle : 0) + s.ogham[key];
}

/** 保護剩餘比例：single = 一般穿刺，double = 秘法採計部分的雙倍穿刺 */
export function calculateArmor(s: MarionetteSettings) {
    const ab = s.armorBreak;
    if (!ab.enabled) return { single: 1, double: 1, taken: 1, critExtra: 0 };
    const pierce = netPierceLevel(s.pierceLevel, ab.pierceResist) * 5;
    return {
        single: 1 - protRate(ab.protBeforePierce - pierce),
        double: 1 - protRate(ab.protBeforePierce - pierce * 2),
        taken: 1 + ab.damageTakenPercent / 100,
        critExtra: ab.critExtraPercent,
    };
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
    factors: Factor[];
}

export function calculateMarionette(s: MarionetteSettings) {
    const attack = calculateAttack(s);
    const crit = calculateCrit(s);
    const armor = calculateArmor(s);
    const handle = handleOf(s.handle);

    const talentExtra =
        (handle.spirit && s.weakness ? WEAKNESS_PERCENT : 0) + (handle.spirit && s.berserk ? BERSERK_PERCENT : 0) + s.materializePercent + s.extra.talentOther;
    const puppetGeneral = s.extra.general + (attack.awakened ? AWAKENED_LIFE_EXTRA_PERCENT : 0);
    const final = (1 + (s.extra.weaponMain + s.extra.weaponOff) / 100) * (s.vip ? 1.01 : 1) * (s.craftsman ? 1.03 : 1);
    const debuff = s.wireDebuff ? 1 + WIRE_DEBUFF_PERCENT / 100 : 1;
    const combo = 1 + s.comboCardPercent / 100;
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

    const talentHit = (label: string, percent: number, increase = 1): HitResult => ({
        label,
        ...both((c) => target(attack.puppet, percent, c ? crit.puppet : null) * armor.single * (1 + (puppetGeneral + talentExtra + (c ? armor.critExtra : 0)) / 100) * increase * final * combo * debuff * armor.taken),
    });
    const talentFactors = (percents: number[], increase = 1): Factor[] => [
        { label: "人偶攻擊力", text: String(attack.puppet) },
        { label: "技能倍率", text: percents.map(pct).join("、") },
        { label: "人偶暴擊倍率", text: pct(crit.puppet) },
        { label: "1 + 通用額外 + 才能額外", text: mul(1 + (puppetGeneral + talentExtra) / 100) },
        { label: "才能增加（手把）", text: mul(increase) },
        { label: "武器額外 × VIP × 工匠", text: mul(final) },
        { label: "連段卡", text: mul(combo) },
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
        const talent = by === "wire" ? 1 : 1 + talentExtra / 100;
        const extraPercent = (by === "puppet" ? puppetGeneral : s.extra.general) + s.extra.arcane;
        return {
            label,
            ...both((c) => {
                const cp = c ? critPercent : null;
                const borrowedTarget = borrowed.reduce((sum, p) => sum + target(atk, p, cp), 0);
                const extra = 1 + (extraPercent + (c ? armor.critExtra : 0)) / 100;
                const total = ((borrowedTarget * ratio * talent * increase) / 100) * armor.double + target(atk, percent, cp) * armor.single;
                return total * extra * final * (by === "puppet" ? debuff : 1) * armor.taken;
            }),
        };
    };
    const arcaneFactors = (from: string, { borrowed, ratio = 100, increase = 1, percent, by }: ArcaneInput, percentText = pct(percent)): Factor[] => [
        { label: by === "wire" ? "角色大傷" : "人偶攻擊力", text: String(by === "wire" ? attack.character : attack.puppet) },
        { label: `採計${from}`, text: `${borrowed.map(pct).join("、")}${ratio === 100 ? "" : ` 的 ${pct(ratio)}`}` },
        ...(by === "wire" ? [] : [{ label: "採計部分 × (1 + 才能額外)", text: mul(1 + talentExtra / 100) }]),
        ...(increase === 1 ? [] : [{ label: "採計部分 × 才能增加（手把）", text: mul(increase) }]),
        { label: "秘法倍率", text: percentText },
        { label: by === "wire" ? "角色暴擊倍率" : "人偶暴擊倍率", text: pct(by === "wire" ? crit.character : crit.puppet) },
        { label: "1 + 通用額外 + 秘法額外", text: mul(1 + ((by === "puppet" ? puppetGeneral : s.extra.general) + s.extra.arcane) / 100) },
        { label: "武器額外 × VIP × 工匠", text: mul(final) },
        ...(by === "puppet" ? [{ label: "弦音編織減益", text: mul(debuff) }] : []),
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
    const ensemble = ENSEMBLE_PERCENT[s.ensembleLevel];
    if (ensemble) {
        const [{ noCrit, crit: critDamage }] = downbeat.hits;
        downbeat.sum = true;
        downbeat.hits = [1, 2, 3].map((n) => ({ label: `合奏第 ${n} 下`, noCrit: (noCrit * ensemble) / 100, crit: (critDamage * ensemble) / 100 }));
        downbeat.factors.push({ label: "組合技：合奏", text: `${pct(ensemble)} × 3 下` });
    }

    const interludeRatio = 50 + s.relic.interlude * 2 + s.ogham.interlude;
    const crescendo = CRESCENDO_PERCENT[s.crescendoLevel];

    const finaleBase: ArcaneInput = { borrowed: act7, increase: act7Increase, percent: s.ogham.finale, by: "puppet" };
    const finaleEcho: ArcaneInput = { ...finaleBase, percent: s.ogham.finale + (s.sync10 ? 500 : 0) + s.relic.finale * 150 };

    const skills: SkillResult[] = [
        { id: "act1", label: "第一幕：偶然的衝突", imageId: 54102, arcane: false, sum: false, hits: [talentHit("單次", act1[0])], factors: talentFactors(act1) },
        {
            id: "act2", label: "第二幕：激增的憤怒", imageId: 54101, arcane: false, sum: true,
            hits: act2.map((p, i) => talentHit(`第 ${i + 1} 段`, p, act2Increase)),
            factors: talentFactors(act2, act2Increase),
        },
        { id: "act4", label: "第四幕：嫉妒的化身", imageId: 54103, arcane: false, sum: false, hits: [talentHit("單次", act4[0])], factors: talentFactors(act4) },
        { id: "act6", label: "第六幕：誘惑的圈套", imageId: 54104, arcane: false, sum: false, hits: [talentHit("單次", act6)], factors: talentFactors([act6]) },
        {
            id: "act7", label: "第七幕：狂亂的奔走", imageId: 54105, arcane: false, sum: false,
            hits: [talentHit("首次被擊", act7[0], act7Increase), talentHit("後續被擊", 100, act7Increase)],
            factors: talentFactors([act7[0], 100], act7Increase),
        },
        arcaneSkill("tracking", "律動步伐", 59162, "第一幕", { borrowed: act1, percent: 300 + s.ogham.tracking, by: "puppet" }),
        downbeat,
        arcaneSkill("interlude", "間奏斬擊", 59165, "第四幕", { borrowed: act4, ratio: crescendo ? (interludeRatio + crescendo) * CRESCENDO_STACKS : interludeRatio, percent: 0, by: "character" }),
        {
            id: "finale", label: "壯麗終曲", imageId: 59163, arcane: true, sum: true,
            hits: [arcaneHit("巨像人偶", finaleBase), arcaneHit("小丑人偶", finaleBase), arcaneHit("回聲人偶", finaleEcho)],
            factors: arcaneFactors("第七幕首次被擊", finaleEcho, `巨像、小丑 ${pct(finaleBase.percent)}；回聲 ${pct(finaleEcho.percent)}`),
        },
        arcaneSkill("wire", "弦音編織", 59164, "旋律衝擊", { borrowed: [500], percent: 600 + s.ogham.wire, by: "wire" }),
    ];
    return { attack, crit, armor, talentExtra, puppetGeneral, final, skills };
}

/** 單次施放的期望傷害（以最大傷害計）：多段加總，第七幕只算首次被擊 */
export function expectedDamage(skill: SkillResult, critRatePercent: number): number {
    const hits = skill.sum ? skill.hits : skill.hits.slice(0, 1);
    return hits.reduce((sum, h) => sum + h.noCrit + ((h.crit - h.noCrit) * critRatePercent) / 100, 0);
}

export function calculateOutput(s: MarionetteSettings, usage = s.usage) {
    const result = calculateMarionette(s);
    const skills = result.skills.map((skill) => {
        const damage = expectedDamage(skill, s.critRatePercent);
        return { id: skill.id, label: skill.label, damage, subtotal: damage * usage[skill.id] };
    });
    return { result, skills, total: skills.reduce((sum, x) => sum + x.subtotal, 0) };
}

export interface EfficiencyRow {
    label: string;
    unit: string;
    /** 總輸出增幅，0.01 = 1% */
    gain: number;
    note?: string;
}

/** 傷害效益：每次只改一項，和目前設定的總輸出比較；已達上限或已開啟的項目不列 */
export function calculateEfficiency(s: MarionetteSettings): EfficiencyRow[] {
    const current = calculateOutput(s).total;
    if (current <= 0) return [];
    const rows: EfficiencyRow[] = [];
    const add = (label: string, unit: string, change: (copy: MarionetteSettings) => void, note?: string) => {
        const copy: MarionetteSettings = JSON.parse(JSON.stringify(s));
        change(copy);
        rows.push({ label, unit, gain: calculateOutput(copy).total / current - 1, note });
    };
    const spirit = handleOf(s.handle).spirit;

    add("角色最大傷害", "+10", (c) => (c.panelMaxDamage += 10));
    add("人偶大傷（賦予、細工等）", "+10", (c) => (c.puppetOther += 10));
    if (s.armorBreak.enabled && s.pierceLevel < SHARP_LEVEL_MAX) add("銳利", "+1 級", (c) => c.pierceLevel++);
    if (s.erg.level < ERG_MAX_LEVEL) add("聚能", "+1 級", (c) => c.erg.level++);
    add("戰場的序曲", "+1%", (c) => (c.buffs.battlefieldPercent += 1), s.sync10 && !s.buffs.battlefieldPercent ? "含觸發甦醒的生命" : undefined);
    if (s.critRatePercent < 100) add("暴擊率", "+1%", (c) => (c.critRatePercent = Math.min(100, c.critRatePercent + 1)));
    add("暴擊傷害", "+5%", (c) => (c.crit.other += 5));
    add("人偶暴擊傷害增加", "+5%", (c) => (c.crit.puppet += 5));
    add("武器額外", "+1%", (c) => (c.extra.weaponMain += 1));
    add("通用額外", "+1%", (c) => (c.extra.general += 1));
    add("才能額外", "+1%", (c) => (c.extra.talentOther += 1));
    add("秘法額外", "+1%", (c) => (c.extra.arcane += 1));

    for (const f of ACT_FIELDS) {
        const a = s.acts[f.key];
        const name = f.label.split("：")[0];
        if (a.reforge < REFORGE_MAX_LEVEL) add(`${name} 細工`, "+1 級", (c) => c.acts[f.key].reforge++, a.reforge < a.echo ? "回音石較高，加細工無效" : undefined);
        if (a.echo < f.echoMax) add(`${name} 回音石`, "+1 級", (c) => c.acts[f.key].echo++, a.echo < a.reforge ? "細工較高，加回音石無效" : undefined);
        if (a.circle < MAGIC_CIRCLE_MAX_LEVEL) add(`${name} 魔法陣`, "+1 級", (c) => c.acts[f.key].circle++);
    }
    for (const f of RELIC_FIELDS) if (s.relic[f.key] < RELIC_MAX_LEVEL) add(`遺物 ${f.label}`, "+1 級", (c) => c.relic[f.key]++);

    if (!s.buffs.statusSupport) add("狀態支援", "開啟", (c) => (c.buffs.statusSupport = true));
    if (!s.buffs.roar) add("戰場上的狂吼", "開啟", (c) => (c.buffs.roar = true));
    if (!s.buffs.hamster) add("寵物倉鼠", "開啟", (c) => (c.buffs.hamster = true));
    if (!s.sync10) add("秘法同步 10", "開啟", (c) => (c.sync10 = true));
    if (spirit && !s.weakness) add("弱點分析", "觸發", (c) => (c.weakness = true));
    if (spirit && !s.berserk) add("狂暴化", "觸發", (c) => (c.berserk = true));
    if (!s.materializePercent) add("精靈武器實體化 10%", "開啟", (c) => (c.materializePercent = 10));
    if (!s.wireDebuff) add("弦音編織減益", "開啟", (c) => (c.wireDebuff = true));
    if (!s.vip) add("VIP", "開啟", (c) => (c.vip = true));
    if (!s.craftsman) add("工匠額外傷害", "開啟", (c) => (c.craftsman = true));
    return rows.sort((a, b) => b.gain - a.gain);
}
