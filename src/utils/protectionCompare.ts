// 怪物保護：破防前後實際減傷（不計承受傷害增加）

// 常見怪物（物理／魔法保護相同）；pierceResist：銳利抵抗，抵銷玩家銳利等級
export const MONSTERS = [
    { key: "renan", label: "雷楠（3、4王）", prot: 297, pierceResist: 2 },
    { key: "brentanas", label: "布倫塔納斯（2王）", prot: 297, pierceResist: 0 },
    { key: "petrak", label: "古樹的佩塔克（1王）", prot: 297, pierceResist: 0 },
];

export const CUSTOM_MONSTER = "custom"; // 自訂：保護、銳利抵抗由玩家輸入

export interface ProtCompareSettings {
    monster: string; // MONSTERS.key 或 CUSTOM_MONSTER
    pierce: number; // 玩家銳利等級 0–11
    baseline: "pierce" | "raw"; // 比較基準：未破防（含銳利）／原始保護（不含銳利）
    customProt: number; // 自訂怪物保護
    customResist: number; // 自訂怪物銳利抵抗
}

export const DEFAULT_PROT_COMPARE: ProtCompareSettings = {
    monster: "renan",
    pierce: 11,
    baseline: "pierce",
    customProt: 297,
    customResist: 0,
};

// 目前怪物的保護與銳利抵抗（自訂時取輸入值）
export const monsterStats = (s: ProtCompareSettings) =>
    s.monster === CUSTOM_MONSTER
        ? { prot: Math.max(0, s.customProt || 0), pierceResist: Math.max(0, s.customResist || 0) }
        : (MONSTERS.find((m) => m.key === s.monster) ?? MONSTERS[0]);

// 保護 → 減傷率（0–1）。改版後減傷率採計到小數第二位（不再只取整數 %），對怪物另固定 -1 個百分點。
// 30.5 與 14 由舊版整數減傷表反推（無條件捨去後 0–358 全部吻合），非官方公布；
// 小數第三位起無條件捨去、減傷率下限 0 為暫定，待實測確認。
const RATE_COEF = 30.5;
const RATE_BASE = 14;
const RATE_OFFSET = 1; // 固定扣除的百分點
export const PROT_MAX = 358; // 公式達 100% 的保護（再高也不增加）
export const protRate = (p: number) => {
    const raw = Math.min(100, RATE_COEF * Math.log(1 + Math.max(0, p) / RATE_BASE));
    return Math.max(0, Math.floor(raw * 100 + 1e-6) - RATE_OFFSET * 100) / 10000;
};
/** 減傷率剛達到 percent%（已含 -1）時的保護 */
export const protAtRate = (percent: number) => RATE_BASE * (Math.exp((percent + RATE_OFFSET) / RATE_COEF) - 1);

// 先扣 %、再扣固定（尚未扣銳利、未取整）
export const protBeforePierce = (s: ProtCompareSettings, pct: number, fixed: number) =>
    Math.max(0, monsterStats(s).prot * Math.max(0, 1 - pct / 100) - fixed);

/** 合計銳利等級上限（扣怪物抵抗前） */
export const SHARP_LEVEL_MAX = 11;
/** 要害貫通讓銳利（穿刺）等級 +1（全職業通用），合計仍受上限限制 */
export const sharpWithVitalPierce = (level: number, vitalPierce: boolean) => Math.min(SHARP_LEVEL_MAX, level + (vitalPierce ? 1 : 0));

/** 扣掉怪物銳利抵抗後，實際採計的銳利等級上限（各職業計算器共用） */
export const NET_PIERCE_MAX = 9;
export const netPierceLevel = (level: number, resist: number) => Math.min(NET_PIERCE_MAX, Math.max(0, level - resist));

/** 破防面板結果在計算機設定裡的樣子（聖盾另有自己的版本） */
export interface ArmorBreakState {
    enabled: boolean;
    protBeforePierce: number;
    pierceResist: number;
    damageTakenPercent: number;
    critExtraPercent: number;
}
export const createArmorBreak = (): ArmorBreakState => ({ enabled: false, protBeforePierce: 0, pierceResist: 0, damageTakenPercent: 0, critExtraPercent: 0 });

/** 破防：保護先扣破防、再扣銳利（每級 −5，扣除怪物銳利抵抗）後換算減傷率；none 不扣銳利，double 是秘法採計部分的雙倍銳利 */
export function armorBreakEffect(ab: ArmorBreakState, pierceLevel: number) {
    const on = ab.enabled ? 1 : 0;
    const pierce = netPierceLevel(pierceLevel, ab.pierceResist) * 5;
    const reduction = (times: number) => on && protRate(ab.protBeforePierce - pierce * times);
    return { none: reduction(0), single: reduction(1), double: reduction(2), damageTaken: (on * ab.damageTakenPercent) / 100, critExtra: (on * ab.critExtraPercent) / 100 };
}

// 最後扣銳利（每級 -5，扣除怪物銳利抵抗，最多採計 NET_PIERCE_MAX 級）；銳利順序暫定
const protAfter = (s: ProtCompareSettings, pct: number, fixed: number, withPierce: boolean) => {
    const pierce = withPierce ? netPierceLevel(s.pierce, monsterStats(s).pierceResist) : 0;
    return Math.max(0, protBeforePierce(s, pct, fixed) - pierce * 5);
};

// pct：保護減少 % 合計；fixed：保護減少固定值合計
export const protCompare = (s: ProtCompareSettings, pct: number, fixed: number) => {
    const before = protAfter(s, 0, 0, s.baseline === "pierce");
    const after = protAfter(s, pct, fixed, true);
    const rb = protRate(before);
    const ra = protRate(after);
    const round2 = (n: number) => Math.round(n * 100) / 100;
    return {
        before: round2(before),
        after: round2(after),
        rateBefore: round2(rb * 100),
        rateAfter: round2(ra * 100),
        mult: rb < 1 ? ((1 - ra) / (1 - rb)).toFixed(2) : "—", // 傷害倍率
    };
};
