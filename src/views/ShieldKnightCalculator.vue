<script setup lang="ts">
import { reactive, ref, computed, watch, onMounted, nextTick } from "vue";
import { useAccountSync, mergeByTimestamp } from "../composables/useAccountSync";
import { useNamedPresetList } from "../composables/useNamedPresets";
import { InfoFilled } from "@element-plus/icons-vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useRoute, useRouter } from "vue-router";
import {
    WEAPON_TYPE_OPTIONS,
    WEAPON_PRESETS,
    SHIELD_PRESETS,
    HOLY_WATER_ABILITIES,
    HOLY_WATER_SLOTS,
    REFORGE_TYPE_COLUMNS,
    REFORGE_SLOTS,
    getReforgeLevelOptions,
    getReforgeLevelMax,
    BATTLE_CRY_REFORGE_LEVEL_OPTIONS,
    TRANSFORMATION_REFORGE_LEVEL_OPTIONS,
    REFLECTION_REFORGE_LEVEL_OPTIONS,
    CHARACTER_BUILDS,
    getRaceSkillInfo,
    MAGIC_CIRCLE_OPTIONS,
    MAGIC_CIRCLE_LIMIT,
    createDefaultSettings,
    comboStrikeStats,
    fatalPiercePercent,
    getEquipSet,
    withEquipSet,
    type EquipSet,
    SHARP_LEVEL_MAX,
    getNetPierceLevel,
    calculateOghamTotals,
    EVENT_BUFF_STATS,
    buildMergedSettings,
    applyNobleOath,
    shiftShieldHp,
    USAGE_SCENARIOS,
    createDefaultSkillUsageCounts,
    calculateAll,
    SKILL_VISIBILITY_SETTING_KEYS,
    calculateIronWallSacrifice,
    SACRIFICE_CAP,
    PET_BONUS_OPTIONS,
    TRANSFORMATION_OPTIONS,
    SPECIAL_REFORM_STAGE_COUNT,
    specialReformMaxStage,
    resolveSpecialReform,
    specialReformRCrit,
    specialReformSExtra,
    calculateSpecialReformTable,
    calculateOghamEfficiency,
    CRITICAL_DAMAGE_SET_BONUS,
    CRITICAL_RATE_ITEM_BONUS,
    MULIAS_RELIC_LEVEL_OPTIONS,
    MULIAS_RELIC_SACRIFICE_REGEN_PER_LEVEL,
    MULIAS_RELIC_REFLECTION_TRACE_PER_LEVEL,
    MULIAS_RELIC_REFLECTION_TRACE_BASE_PERCENT,
    MULIAS_RELIC_JUDGEMENT_STRIKE_BASE_PER_LEVEL,
    ALL_SKILL_META,
    calculateSkillsForSettings,
    calculateChargeHit,
    calculateTotalOutput,
    calculateDamageEfficiency,
    calculateHolyWaterComparison,
    getEffectiveSharpLevel,
    COMBO_CARD_OPTIONS,
    OGHAM_OPTIONS,
    OGHAM_SYNERGY_SCORES,
    OGHAM_OPTIONS_PER_SLOT,
    oghamSpecialLimit,
    type OghamSlot,
    COMBO_CARD_BONUS_PERCENT,
    comboCardAveragePercent,
    MAX_DAMAGE_TO_DEFENSE_POWER_RATE,
    SET_EFFECT_TAG_LABELS,
    type ShieldKnightSettings,
    type HolyWaterSlotKey,
    type HolyWaterAbilityId,
    type SkillUsageCounts,
    type ArmorBreakSettings,
    type DamageEfficiencyItem,
    type CritDisplayMode,
} from "../data/shieldKnightCalculator";
import { NET_PIERCE_MAX } from "../utils/protectionCompare";
import { ARCANA_AWAKENING_EXTRA_PER_LEVEL, ARCANA_AWAKENING_MAX_LEVEL, calculateSunMoonBonus, calculateSunMoonCoverage } from "../data/mabinogiCombat";
import { getSkillIcon } from "../utils/image";
import ProtectionBreakPanel from "../components/ProtectionBreakPanel.vue";
import SlotComparison from "../components/SlotComparison.vue";
import StatTradeoffChart from "../components/StatTradeoffChart.vue";

const route = useRoute();
const router = useRouter();
const settings = reactive<ShieldKnightSettings>(createDefaultSettings());

// 畫面偏好（分頁／暴擊顯示模式／技能卡片顯示）：只存這台瀏覽器，跟計算設定的存檔分開，重新整理後還原
const DISPLAY_PREFS_KEY = "shield_knight_calc_display_v1";
// 部位比較尚未定案，先隱藏（改成 true 即可恢復分頁）
const SHOW_SLOT_COMPARE = false;
const TAB_NAMES = ["character", "equipment", "critextra", "skill", "expensive", "ogham", "usage", "compare", ...(SHOW_SLOT_COMPARE ? ["slotcompare"] : []), "efficiency", "armorbreak"];
const CRIT_MODES: CritDisplayMode[] = ["noCrit", "crit", "expected"];
function loadDisplayPrefs(): { tab?: string; critMode?: string; showTalent?: boolean; showArcane?: boolean; applyCombo?: boolean } {
    try {
        return JSON.parse(localStorage.getItem(DISPLAY_PREFS_KEY) ?? "{}") ?? {};
    } catch {
        return {};
    }
}
const displayPrefs = loadDisplayPrefs();
// 舊版有獨立的「攻擊力」分頁（attack），已併入角色分頁
const activeTab = ref(TAB_NAMES.includes(displayPrefs.tab ?? "") ? (displayPrefs.tab as string) : "character");

const currentBuild = computed(() => CHARACTER_BUILDS.find((b) => b.id === settings.characterBuildId) ?? CHARACTER_BUILDS[0]);
const currentRaceSkill = computed(() => getRaceSkillInfo(currentBuild.value));
const currentTransformation = computed(() => TRANSFORMATION_OPTIONS.find((t) => t.id === currentBuild.value.transformationId) ?? TRANSFORMATION_OPTIONS[0]);
const transformationReforgeLocked = computed(() => currentBuild.value.transformationId === "none");
// 變身專屬細工：勾選開啟時預設 20 級，取消勾選歸零；等級本身用下拉選單（0~33，高到低）直接選
const transformationReforgeEnabled = computed({
    get: () => settings.transformationReforgeLevel >= 1,
    set: (v: boolean) => {
        settings.transformationReforgeLevel = v ? 20 : 0;
    },
});
const weaponOptions = computed(() => WEAPON_PRESETS[settings.weaponType]);
function shieldOptionLabel(s: (typeof SHIELD_PRESETS)[number]): string {
    const effects = [
        s.reduction ? `減傷${Math.round(s.reduction * 100)}%` : "",
        s.oneHandWeaponExtraDamagePercent ? `單手武器額外傷害+${s.oneHandWeaponExtraDamagePercent}%` : "",
        ...(s.tags ?? []).map((t) => SET_EFFECT_TAG_LABELS[t]),
    ].filter(Boolean);
    return effects.length ? `${s.label}（${effects.join("、")}）` : s.label;
}
function weaponOptionLabel(w: (typeof WEAPON_PRESETS)[keyof typeof WEAPON_PRESETS][number]): string {
    const effects = [
        w.extraDamagePercent ? `額外傷害+${w.extraDamagePercent}%` : "",
        w.smashDamageIncreasePercent ? `重擊傷害+${w.smashDamageIncreasePercent}%` : "",
        w.smashFinalIncreasePercent ? `重擊最終+${w.smashFinalIncreasePercent}%` : "",
        w.bashFinalIncreasePercent ? `猛擊最終+${w.bashFinalIncreasePercent}%` : "",
        ...(w.tags ?? []).map((t) => SET_EFFECT_TAG_LABELS[t]),
    ].filter(Boolean);
    return effects.length ? `${w.label}（${effects.join("、")}）` : w.label;
}
/** 「原始面板」模式下，各欄位旁顯示開高潔誓約後的值，方便和遊戲面板比對（遊戲顯示無條件捨去） */
function oathPreview(key: Parameters<typeof applyNobleOath>[0]): string {
    const raw = settings.character[key];
    if (settings.character.statBaseline !== "raw" || !raw) return "";
    return `高潔後：${fmtStat(applyNobleOath(key, raw))}`;
}
const shieldLocked = computed(() => settings.weaponType === "two_hand_sword" && !currentBuild.value.allowTwoHandSwordWithShield);

// 讀取存檔／自動存檔時（見 applyLoadedSettings）整批覆蓋 settings，此時這些 watch 只是在「還原」資料，
// 不是使用者手動切換，必須跳過下面的重設邏輯，否則會在整批賦值跑完後才觸發、把剛還原好的值又蓋掉
const isLoadingSettings = ref(false);
watch(
    () => settings.weaponType,
    (weaponType) => {
        if (isLoadingSettings.value) return;
        settings.weaponId = "none";
        const max = getReforgeLevelMax("weapon", weaponType);
        (["smash", "windmill", "charge"] as const).forEach((t) => {
            if (settings.reforge.weapon[t] > max) settings.reforge.weapon[t] = max;
        });
    },
);
/** 使用者換盾：最大生命值輸入含盾牌固定 HP，跟著增減（讀取存檔不走這裡） */
function changeShield(shieldId: string) {
    settings.character.maxHp = shiftShieldHp(settings.character, settings.shieldId, shieldId);
    settings.shieldId = shieldId;
}
watch(shieldLocked, (locked) => {
    if (isLoadingSettings.value) return;
    if (locked) changeShield("none");
});
watch(transformationReforgeLocked, (locked) => {
    if (isLoadingSettings.value) return;
    if (locked) settings.transformationReforgeLevel = 0;
});

function applyLoadedSettings(data: Partial<ShieldKnightSettings> | undefined) {
    isLoadingSettings.value = true;
    Object.assign(settings, buildMergedSettings(data));
    nextTick(() => {
        isLoadingSettings.value = false;
    });
}

function holyWaterMax(slotKey: HolyWaterSlotKey): number {
    const sel = settings.holyWater[slotKey];
    return HOLY_WATER_ABILITIES.find((a) => a.id === sel.abilityId)?.max ?? 0;
}
function onHolyWaterAbilityChange(slotKey: HolyWaterSlotKey) {
    settings.holyWater[slotKey].value = 0;
}
function fillAllHolyWater(abilityId: HolyWaterAbilityId) {
    const max = HOLY_WATER_ABILITIES.find((a) => a.id === abilityId)?.max ?? 0;
    HOLY_WATER_SLOTS.forEach((slot) => {
        settings.holyWater[slot.key] = { abilityId, value: max };
    });
}

const calcResult = computed(() => calculateAll(settings));
const finalStats = computed(() => calcResult.value.finalStats);
const defensePowerParts = computed(() => [
    { label: "防禦", value: finalStats.value.defense },
    { label: "保護", value: finalStats.value.protection },
    { label: "魔法防禦", value: finalStats.value.magicDefense },
    { label: "魔法保護", value: finalStats.value.magicProtection },
    { label: `最大傷害 × ${MAX_DAMAGE_TO_DEFENSE_POWER_RATE * 100}%（職業被動）`, value: finalStats.value.maxDamage * MAX_DAMAGE_TO_DEFENSE_POWER_RATE },
]);
const abilities = computed(() => calcResult.value.abilities);
const activeSetEffectLabels = computed(() => calcResult.value.activeTags.map((t) => SET_EFFECT_TAG_LABELS[t]));

const allSkills = computed(() => calculateSkillsForSettings(settings));
// 只有最下面「技能傷害」卡片可以切換暴擊顯示模式，其餘分頁（技能使用次數/裝備比較/傷害效益）維持固定用期望值，避免顯示跟總輸出對不上
const critDisplayMode = ref<CritDisplayMode>(CRIT_MODES.includes(displayPrefs.critMode as CritDisplayMode) ? (displayPrefs.critMode as CritDisplayMode) : "expected");
const showArcaneCards = ref(displayPrefs.showArcane !== false);
const showTalentCards = ref(displayPrefs.showTalent !== false);
/** 才能技能卡片是否套用連續技卡片（預設套用；只影響卡片顯示） */
const applyComboCard = ref(displayPrefs.applyCombo !== false);
watch([activeTab, critDisplayMode, showArcaneCards, showTalentCards, applyComboCard], () => {
    try {
        localStorage.setItem(
            DISPLAY_PREFS_KEY,
            JSON.stringify({
                tab: activeTab.value,
                critMode: critDisplayMode.value,
                showTalent: showTalentCards.value,
                showArcane: showArcaneCards.value,
                applyCombo: applyComboCard.value,
            }),
        );
    } catch {
        /* 瀏覽器禁用儲存時忽略 */
    }
});
const cardSkills = computed(() => calculateSkillsForSettings(settings, undefined, critDisplayMode.value));
const TALENT_SKILL_IDS = ["smash-hit", "windmill-hit", "meng-ji"] as const;
type TalentSkillId = (typeof TALENT_SKILL_IDS)[number];
const TALENT_ADDITIVE_KEY = { "smash-hit": "smash", "windmill-hit": "windmill", "meng-ji": "mengJi" } as const;
const skills = computed(() => cardSkills.value.filter((skill) => settings[SKILL_VISIBILITY_SETTING_KEYS[skill.skillId]]));
const arcaneCards = computed(() => skills.value.filter((s) => !(TALENT_SKILL_IDS as readonly string[]).includes(s.skillId)));
/**
 * 才能技能卡片固定以「連續技卡片裝在該技能上」計算（不受「裝備」分頁選的卡片影響，方便比較），
 * 並列出連擊 1~6 各位置的單次傷害：位置傷害 = 無卡片傷害 × (1+加成+位置增傷%) / (1+加成)
 */
const talentCards = computed(() => {
    const additives = calculateAll(settings).abilities.ratioAdditives;
    return TALENT_SKILL_IDS.flatMap((id: TalentSkillId) => {
        if (!settings[SKILL_VISIBILITY_SETTING_KEYS[id]]) return [];
        const withCard = calculateSkillsForSettings({ ...settings, comboCardSkillId: id }, undefined, critDisplayMode.value).find((s) => s.skillId === id);
        const noCard = calculateSkillsForSettings({ ...settings, comboCardSkillId: "none" }, undefined, critDisplayMode.value).find((s) => s.skillId === id);
        if (!withCard || !noCard) return [];
        const additive = additives[TALENT_ADDITIVE_KEY[id]];
        return [
            {
                skill: applyComboCard.value ? withCard : noCard,
                noCardDamage: noCard.finalDamage,
                noCardRatioPercent: noCard.terms[0]?.ratioPercent ?? 0,
                usageCount: settings.skillUsageCounts[id] ?? 0,
                averagePercent: comboCardAveragePercent(settings.skillUsageCounts[id]),
                positions: COMBO_CARD_BONUS_PERCENT.map((bonus) => ({
                    bonus,
                    damage: (noCard.finalDamage * (1 + additive + bonus / 100)) / (1 + additive),
                })),
            },
        ];
    });
});
/** 突擊卡片：顯示用，不吃連擊卡，不進總輸出 */
const chargeCard = computed(() => (settings.showChargeSkill ? calculateChargeHit(settings, critDisplayMode.value) : null));
const expandedTalentIds = ref<string[]>([]);
function toggleTalentExpanded(id: string) {
    const i = expandedTalentIds.value.indexOf(id);
    if (i >= 0) expandedTalentIds.value.splice(i, 1);
    else expandedTalentIds.value.push(id);
}
const sunMoonCoverage = computed(() => calculateSunMoonCoverage(settings.extraDamage.sunMoonTriggerSeconds));
const sunMoonBonus = computed(() => calculateSunMoonBonus(settings.extraDamage));
const totalOutput = computed(() => calculateTotalOutput(settings, settings.skillUsageCounts));
const hasAnyUsageCount = computed(() => ALL_SKILL_META.some((s) => settings.skillUsageCounts[s.id] > 0));
const efficiencyItems = computed(() => calculateDamageEfficiency(settings));
const EFFICIENCY_DETAILS: Record<string, string> = {
    weaponExtraDamage: "武器額外傷害由武器/盾牌自動帶出，不能手動輸入；這裡是假設它多 1% 時的效益。",
    extraDamage: "額外傷害＝稱號＋圖騰＋農場模型＋套裝效果＋日蝕平均加成，在「暴擊與額外傷害」分頁設定，與武器額外傷害合起來才是「通用額外傷害」。",
    talentIncreaseDamage:
        "才能增加傷害（乘算）＝(1+種族特殊技能%) × (1+猛擊 buff%)。種族技能需在「角色」分頁勾選開啟才計入，猛擊 buff 依「技能設定」的猛擊層數（需開啟顯示猛擊技能才計入）。對重擊/風車/突擊/猛擊全吃，7 個秘法技能只有「借用才能技能」的那部分吃到。這裡是假設多一個 +1% 的乘算來源（整個倍率 ×1.01）的效益。",
    finalIncreaseDamage:
        "最終增加傷害（乘算）＝戰鬥服務 +1% × 強力威光（達可達）+5% × 破防面板的「所受傷害增加」× 憤怒衝擊近戰%（需勾選憤怒衝擊中）。對所有技能最後整體乘上，重擊/風車/猛擊與 7 個秘法技能全吃（省察的痕跡只加成秘法技能，不在這一項）。這裡是假設多一個 +1% 的乘算來源（整個倍率 ×1.01）的效益。",
    arcaneExtraDamage: "只套用於 7 個秘法技能（聖域展開/零秒嘲諷/盾擊衝鋒/盾崩強襲/審判重擊/犧牲懲戒/光輝斷罪），重擊/風車/突擊/猛擊等才能技能不吃這項加成。",
    sharpLevel: "需在「破防」分頁勾選套用破防結果才會影響傷害，否則效益為 0；保護是查表無條件捨去，同一區間內多一級可能沒有變化。",
    muliasSacrificeRegen:
        "純顯示用，目前沒有基準值可疊加，不影響傷害輸出，效益固定是 0。實戰上犧牲的恢復主要看 boss 出招與駕駛員使用盾崩強襲的時機（觸發 HIT 才 +7），不是穩定的每秒被動數值，難以用固定公式估算。",
    muliasReflectionTrace: "只乘在 7 個秘法技能的最終增加傷害，重擊/風車/猛擊不吃；基礎 +10% 不隨遺物等級變，遺物每級再 +0.5%，這裡顯示遺物 +1 級的效益，固定以覆蓋率 100% 計算。",
    muliasJudgementStrike: "只影響審判重擊這個技能，其餘技能不吃這項加成。",
    manualWindmillBase30: "「裝備」分頁的套裝勾選（風車基礎倍率 +30%，莊嚴騎士）。這裡顯示開啟 vs 關閉的整體價值，跟目前是否勾選無關，3 項各自獨立測試（不是同時開 3 個疊加）。",
    chargeMasterTitle: "突擊大師稱號：突擊傷害 +15%，與突擊套裝 ×1.15 各自獨立相乘，也會影響盾擊衝鋒借用的突擊傷害。顯示開啟 vs 關閉的整體價值。",
    manualChargeEnhance: "突擊最終倍率 ×1.15。選擇神聖／兇猛哨兵／貓盾／靈魂解放者系列盾牌時已內建，這時開啟或關閉勾選都沒有差別（效益為 0）；沒選盾牌時才看得出價值。這裡顯示開啟 vs 關閉的整體價值，3 項各自獨立測試（不是同時開 3 個疊加）。",
    manualSmashEnhance: "「裝備」分頁的套裝勾選，目前沒有對應裝備資料自動帶出。這裡顯示開啟 vs 關閉的整體價值，跟目前是否勾選無關，3 項各自獨立測試（不是同時開 3 個疊加）。",
    erg: "效果依武器種類而定：單手斧風車基礎倍率 +100%；雙手劍沒有聚能加成。重擊的單手武器聚能（+60%）只有單手劍才有，本計算器沒有單手劍所以不計。",
    darkErg: "效果依武器種類而定：單手斧風車基礎倍率 +100%（滿 50 等；未滿請填實際 %）；雙手劍沒有黑暗聚能加成。",
    masterAbrasive: "名匠的研磨劑（最終傷害 +3%）開啟 vs 關閉的整體價值，跟目前是否勾選無關。",
    fatalPierce: "要害貫通：最終傷害 +15%，且穿刺等級 +1（需套用破防結果才有穿刺的部分）。開啟 vs 關閉的整體價值。",
    sunMoon: "日月效果：太陽 最大傷害 +40／最大生命 +200，日蝕保留前兩者並額外傷害 +5%，依「暴擊與額外傷害」分頁填的攻擊間隔換算平均覆蓋率。開啟 vs 關閉的整體價值。",
    hymnBattlefield: "聖詠演奏：把戰場的序曲 % 的 10% 再加進額外傷害那一桶；需戰場的序曲有發動且有填 %。開啟 vs 關閉的整體價值。",
    spiritWeakness: "精靈武器弱點分析：才能額外傷害 +10%，只算才能技能與秘法技能借用的才能部分。開啟 vs 關閉的整體價值。",
    spiritTransform: "精靈武器實體化：才能額外傷害 +10%（強化後 +25%），只算才能技能與秘法技能借用的才能部分。這裡比較「開實體化（不含強化）」vs 關閉。",
    battlefield: "戰場的序曲（攻擊力加成%）：以目前戰場% 再 +1% 計算，戰場%、狀態支援、力量團聚都會乘上攻擊係數，在「角色與攻擊力」分頁設定。",
    statusSupport: "狀態支援（+12%）開啟 vs 關閉的整體價值，跟目前是否勾選無關。",
    strengthGather: "力量團聚（+15%）開啟 vs 關閉的整體價值，跟目前是否勾選無關。",
    physicalPotion: "物理攻擊力增加藥水（×1.2）開啟 vs 關閉的整體價值，跟目前是否勾選無關。",
    rageSet:
        "憤怒衝擊套裝（近戰技能傷害 +2%）。套裝設定在「破防」分頁，這裡只拿得到合計近戰%，所以以目前近戰% 再 +2% 當作有套裝、現值當作沒套裝估算；需開啟「近距離額外傷害中」並套用破防結果才有效果。",
    rageCoverage:
        "憤怒衝擊覆蓋率：近距離額外傷害中時，平均有多少比例的技能施放吃得到加成。這裡固定以憤怒衝擊中計算，顯示覆蓋率 +10 個百分點（已 ≥ 90% 時改以 −10 反推）的效益，可用來判斷「提高命中／縮短冷卻」值不值得。",
    reflectionCoverage:
        "省察的痕跡覆蓋率：觸發中時，平均有多少比例的秘法技能施放吃得到加成（只影響 7 個秘法技能）。這裡固定以觸發中計算，顯示覆蓋率 +10 個百分點的效益。",
    raceSkill: "「裝備」分頁的種族特殊技能（人類 +5%／巨人 +15%，併入才能增加傷害）。顯示開啟 vs 關閉的整體價值，跟目前是否勾選無關；精靈的弓術種族技能對聖盾無效，效益為 0。",
    transformation: "變身的固定加成是另外加在面板上的髒髒大傷（吃攻擊係數），這裡比較開啟 vs 關閉的價值；角色型態沒有變身（黑暗騎士）則為 0。",
};
const EFFICIENCY_CATEGORIES: { label: string; ids: string[] }[] = [
    { label: "攻擊力／暴擊", ids: ["maxDamage", "criticalDamage", "criticalRate"] },
    { label: "額外傷害／增傷倍率", ids: ["weaponExtraDamage", "extraDamage", "arcaneExtraDamage", "talentIncreaseDamage", "finalIncreaseDamage"] },
    { label: "技能倍率／細工／銳利", ids: ["smashReforge", "windmillReforge", "chargeReforge", "sharpLevel"] },
    { label: "生存屬性", ids: ["defense", "maxHp"] },
    { label: "穆利亞斯的遺物", ids: ["muliasSacrificeRegen", "muliasReflectionTrace", "muliasJudgementStrike"] },
    { label: "套裝效果（裝備分頁）", ids: ["windmillSet15", "windmillSet10", "manualWindmillBase30", "manualChargeEnhance", "chargeMasterTitle", "manualSmashEnhance"] },
    { label: "攻擊係數（戰場序曲／狀態支援／力量團聚／藥水）", ids: ["battlefield", "statusSupport", "strengthGather", "physicalPotion"] },
    { label: "buff 覆蓋率", ids: ["rageCoverage", "reflectionCoverage"] },
    {
        label: "聚能／種族技能／變身／套裝／其他開關",
        ids: ["erg", "darkErg", "raceSkill", "transformation", "rageSet", "masterAbrasive", "fatalPierce", "hymnBattlefield", "twilightSet", "sunMoon", "outdoorSet", "comboStrikeChance", "spiritWeakness", "spiritTransform"],
    },
];
/** 傷害效益畫面不顯示：已經開啟的開關（再開沒有意義）、等同大傷為 0 的項目 */
const visibleEfficiencyItems = computed(() =>
    efficiencyItems.value.filter((i) => !i.active && !(i.equivalentMaxDamage !== null && Math.abs(i.equivalentMaxDamage) < 0.005)),
);
const efficiencySortByGain = ref(false);
const efficiencyTopN = ref(0);
const efficiencyGroups = computed(() => {
    if (efficiencySortByGain.value) {
        const sorted = visibleEfficiencyItems.value.filter((i) => i.deltaPercent != null).sort((a, b) => (b.deltaPercent ?? 0) - (a.deltaPercent ?? 0));
        const topN = efficiencyTopN.value || sorted.length;
        return [{ label: efficiencyTopN.value ? `依總輸出增幅排序（前 ${topN} 名）` : "依總輸出增幅排序", items: sorted.slice(0, topN) }];
    }
    return EFFICIENCY_CATEGORIES.map((c) => ({
        label: c.label,
        items: c.ids.map((id) => visibleEfficiencyItems.value.find((i) => i.id === id)).filter((i): i is (typeof efficiencyItems.value)[number] => !!i),
    }));
});

// ── 新手引導／自動結論 ──
const EXAMPLE_PANEL_MAX_DAMAGE = 2000;
const needsQuickStart = computed(() => settings.panelMaxDamage <= 0 || !hasAnyUsageCount.value);
const selectedScenarioId = ref("");
/** 套用次數情境：整組取代目前的次數，已有次數時先確認 */
async function applyUsageScenario(id: string) {
    const scenario = USAGE_SCENARIOS.find((x) => x.id === id);
    if (!scenario) return;
    if (hasAnyUsageCount.value) {
        try {
            await ElMessageBox.confirm(`要用「${scenario.label}」取代目前的技能使用次數嗎？`, "套用情境", { type: "warning" });
        } catch {
            selectedScenarioId.value = "";
            return;
        }
    }
    settings.skillUsageCounts = { ...createDefaultSkillUsageCounts(), ...scenario.counts };
    selectedScenarioId.value = "";
}
/** 只補上還空著的欄位，不蓋掉使用者已填的資料 */
function loadExample() {
    if (settings.panelMaxDamage <= 0) settings.panelMaxDamage = EXAMPLE_PANEL_MAX_DAMAGE;
    if (!hasAnyUsageCount.value) settings.skillUsageCounts = { ...createDefaultSkillUsageCounts(), ...USAGE_SCENARIOS[0].counts };
}
/** 每單位增幅最高的前三項（排除開關與不影響輸出的項目），用「總輸出 +x%」白話呈現 */
const topLevers = computed(() =>
    efficiencyItems.value
        .filter((i) => i.unit !== "開關" && i.id !== "maxDamage" && (i.deltaPercent ?? 0) > 0)
        .sort((a, b) => (b.deltaPercent ?? 0) - (a.deltaPercent ?? 0))
        .slice(0, 3),
);
// ── 歐甘（符文版本）──
// 沒勾「符文版本」就隱藏歐甘分頁（效果也不套用）；正在看歐甘分頁時取消勾選，退回第一個分頁
watch(
    () => settings.oghamEnabled,
    (enabled) => {
        if (!enabled && activeTab.value === "ogham") activeTab.value = "character";
    },
);
/** 目前的符文組（組合＋詞條加總）：使用次數跟傷害效益都要看是配哪組符文（會影響冷卻） */
const oghamLoadoutText = computed(() => {
    if (!settings.oghamEnabled) return "未啟用（勾選分頁上方的「符文版本」，才會出現歐甘分頁和歐甘詞條效益表）";
    const { synergy, synergyScore } = settings.ogham;
    const names = { none: "無組合", fortress: "盾崩強襲：要塞", execution: "光輝的斷罪：執行" };
    const totals = calculateOghamTotals(settings);
    const options = OGHAM_OPTIONS.filter((o) => totals[o.id]).map((o) => `${o.label.split("（")[0]} +${fmtRatio(totals[o.id])}${o.id === "axemastery" ? "" : "%"}`);
    return `${names[synergy]}${synergy === "none" ? "" : `（${synergyScore} 點）`}｜${options.length ? options.join("、") : "未選詞條"}`;
});
/** 暮光／日月／戶外套裝擇一 */
const equipSet = computed({
    get: () => getEquipSet(settings.extraDamage),
    set: (v: EquipSet) => {
        settings.extraDamage = withEquipSet(settings.extraDamage, v);
    },
});
const oghamSpecialCount = computed(() => settings.ogham.slots.filter((sl) => sl.type === "special").length);
const oghamLimit = computed(() => oghamSpecialLimit(settings.ogham.synergy));
/** 該欄位該列可選的詞條：一般歐甘不能選特殊詞條，同一顆不可重複選 */
function oghamChoices(slot: OghamSlot, row: number) {
    const taken = slot.options.filter((_, i) => i !== row).map((o) => o.id);
    return OGHAM_OPTIONS.filter((o) => (slot.type === "special" || !o.special) && !taken.includes(o.id));
}
const oghamMaxLevel = (id: string): number => OGHAM_OPTIONS.find((o) => o.id === id)?.maxLevel ?? 1;
/** 選了詞條就預設最高等級（和韓服一致），之後可自行調整 */
function onOghamOptionChange(slot: OghamSlot, row: number) {
    const opt = slot.options[row];
    opt.level = opt.id === "none" ? 1 : oghamMaxLevel(opt.id);
}
/** 特殊歐甘超過上限（沒組合 5、有組合 3）就把其他的特殊歐甘降成一般，剛改的那顆保留 */
function enforceOghamSpecialLimit(keepIndex: number) {
    let excess = oghamSpecialCount.value - oghamLimit.value;
    for (let i = settings.ogham.slots.length - 1; i >= 0 && excess > 0; i--) {
        if (i !== keepIndex && settings.ogham.slots[i].type === "special") {
            settings.ogham.slots[i].type = "normal";
            resetSpecialOnlyOptions(settings.ogham.slots[i]);
            excess--;
        }
    }
}
function resetSpecialOnlyOptions(slot: OghamSlot) {
    slot.options.forEach((opt) => {
        if (opt.id !== "none" && OGHAM_OPTIONS.find((o) => o.id === opt.id)?.special) {
            opt.id = "none";
            opt.level = 1;
        }
    });
}
function onOghamTypeChange(index: number) {
    const slot = settings.ogham.slots[index];
    if (slot.type === "none") slot.options.forEach((opt) => ((opt.id = "none"), (opt.level = 1)));
    else if (slot.type === "normal") resetSpecialOnlyOptions(slot);
    enforceOghamSpecialLimit(index);
}
watch(
    () => settings.ogham.synergy,
    () => enforceOghamSpecialLimit(-1),
);
const oghamSynergyText = computed(() => {
    const score = settings.ogham.synergyScore;
    const step = score - 5;
    if (settings.ogham.synergy === "fortress") {
        return `盾崩強襲：要塞（${score} 點）\n• 風車倍率 +${5 + 5 * step}%（150% → ${150 + 5 + 5 * step}%）\n• 基礎傷害倍率 +${200 + 100 * step}%、防禦力倍率 +300%、最大生命倍率 +50%\n• 不進公式的效果：要塞化每層犧牲獲取量 +${10 + 5 * step}%（最多 3 層、15 秒）、攻擊範圍 6m／150 度、累計冷卻上限 12 秒`;
    }
    if (settings.ogham.synergy === "execution") {
        return `光輝的斷罪：執行（${score} 點）\n• 常時以第 3 階段運作，基礎傷害／防禦力／最大生命倍率 ×${(1.1 + 0.1 * step).toFixed(1)}（斷罪詞條另外加算，不乘組合倍率）\n• 不進公式的效果：高潔誓約下每次獲得 4 犧牲、冷卻 2.5 秒、技能位移距離 ${(6 + 0.5 * step).toFixed(1)}m`;
    }
    return "";
});

// ── 武器特殊改造（R 暴擊傷害／S 追加傷害，第 8 階只有靈魂解放者／日月劍） ──
const reformMaxStage = computed(() => specialReformMaxStage(settings.weaponId));
const reformStageList = computed(() => Array.from({ length: SPECIAL_REFORM_STAGE_COUNT }, (_, i) => i + 1).filter((n) => n <= reformMaxStage.value));
const reformResolved = computed(() => resolveSpecialReform(settings));
const reformRStage = computed(() => reformResolved.value.rStage);
// 特殊改造 R／S 只能擇一：用「種類 + 階段」兩個控制項，寫回原本的兩個欄位（另一個歸零）
const reformKind = computed<"none" | "R" | "S">({
    get: () => (reformResolved.value.sStage > 0 ? "S" : reformResolved.value.rStage > 0 ? "R" : "none"),
    set: (kind) => {
        const stage = Math.max(reformResolved.value.rStage, reformResolved.value.sStage) || Math.min(7, reformMaxStage.value);
        settings.criticalDamage.weaponSpecialReforgeTier = kind === "R" ? stage : 0;
        settings.weaponSpecialReformSStage = kind === "S" ? stage : 0;
    },
});
const reformStage = computed<number>({
    get: () => Math.max(reformResolved.value.rStage, reformResolved.value.sStage),
    set: (n) => {
        if (reformKind.value === "S") settings.weaponSpecialReformSStage = n;
        else settings.criticalDamage.weaponSpecialReforgeTier = n;
    },
});
// 舊存檔的字串階段（"r7"）、同時填了 R 與 S、或超出該武器上限的階段，統一轉成合法值
watch(
    [() => settings.weaponId, () => settings.criticalDamage.weaponSpecialReforgeTier, () => settings.weaponSpecialReformSStage],
    () => {
        settings.criticalDamage.weaponSpecialReforgeTier = reformResolved.value.rStage;
        settings.weaponSpecialReformSStage = reformResolved.value.sStage;
    },
    { immediate: true },
);
const specialReformRows = computed(() => calculateSpecialReformTable(settings));
const oghamEfficiencyRows = computed(() => calculateOghamEfficiency(settings));
/** 歐甘詞條表的排序欄（由高到低）；null = 原本的詞條順序 */
const oghamSortKey = ref<"levelPercent" | "maxPercent" | null>(null);
const OGHAM_SORT_COLUMNS = [
    { key: "levelPercent", label: "再加 1 級" },
    { key: "maxPercent", label: "滿級" },
] as const;
const sortedOghamEfficiencyRows = computed(() => {
    const key = oghamSortKey.value;
    return key ? [...oghamEfficiencyRows.value].sort((a, b) => (b[key] ?? -Infinity) - (a[key] ?? -Infinity)) : oghamEfficiencyRows.value;
});

// ── 技能傷害來源比例 ──
const usageRows = computed(() => {
    const rows = ALL_SKILL_META.map((meta) => {
        const count = settings.skillUsageCounts[meta.id] ?? 0;
        return { id: meta.id, label: meta.label, count, subtotal: (allSkills.value.find((s) => s.skillId === meta.id)?.finalDamage ?? 0) * count };
    });
    const total = rows.reduce((sum, r) => sum + r.subtotal, 0);
    return rows.map((r) => ({ ...r, share: total > 0 ? (r.subtotal / total) * 100 : 0 }));
});
const usageShareOf = (id: string): number => usageRows.value.find((r) => r.id === id)?.share ?? 0;

// ── 標準戰鬥力：固定用「打王」範本次數計算，才能跨配置／跨使用者比較（不受自己填的次數影響） ──
const standardUsageCounts = computed<SkillUsageCounts>(() => ({ ...createDefaultSkillUsageCounts(), ...USAGE_SCENARIOS[0].counts }));
const standardPower = computed(() => calculateTotalOutput(settings, standardUsageCounts.value));
const standardPowerBattleCry = computed(() =>
    calculateTotalOutput({ ...settings, attackCoefficient: { ...settings.attackCoefficient, battleCryActive: true } }, standardUsageCounts.value),
);

/** 連續技卡片裝哪張總輸出最高（用目前的技能使用次數、期望值計算） */
const comboRanking = computed(() => {
    const base = calculateTotalOutput({ ...settings, comboCardSkillId: "none" }, settings.skillUsageCounts);
    const rows = COMBO_CARD_OPTIONS.map((o) => {
        const total = calculateTotalOutput({ ...settings, comboCardSkillId: o.id }, settings.skillUsageCounts);
        return { id: o.id, label: o.label, total, gainPercent: base !== 0 ? ((total - base) / base) * 100 : null };
    });
    const best = rows.reduce((a, b) => (b.total > a.total ? b : a), rows[0]);
    return { rows, bestId: best.total > base ? best.id : null };
});
const effectiveSharpLevel = computed(() => getEffectiveSharpLevel(settings));
/** 破防套用中才有的目標狀態摘要 */
const targetSummary = computed(() =>
    settings.armorBreak.enabled
        ? {
              effectiveSharp: getNetPierceLevel(settings),
              reductionPercent: (1 - calcResult.value.protectionReduction) * 100,
              damageTakenPercent: settings.armorBreak.damageTakenPercent,
          }
        : null,
);

/** 貼到 Discord 的純文字結果摘要 */
function buildSummaryText(): string {
    const c = calcResult.value;
    const lines = [
        "【聖盾騎士傷害計算器】",
        `最大傷害：${fmtInt(c.finalMaxDamageGameValue)}　暴擊率：${fmtRatio(c.criticalRatePercent)}%　暴擊傷害：${fmtRatio(c.criticalDamagePercent)}%`,
        `通用額外傷害：${fmtMultiplier(c.generalExtraDamageMultiplier)}　秘法額外傷害：+${fmtRatio(c.arcaneExtraDamagePercent)}%`,
        `才能增加傷害：${fmtMultiplier(c.talentIncreaseDamageMultiplier)}　最終增加傷害：${fmtMultiplier(c.finalIncreaseDamageMultiplier)}`,
        `總輸出：${fmtInt(totalOutput.value)}　標準戰鬥力：${fmtInt(standardPower.value)}`,
    ];
    const used = usageRows.value.filter((r) => r.count > 0).sort((a, b) => b.share - a.share);
    if (used.length) {
        lines.push("", "傷害來源比例");
        used.forEach((r) => lines.push(`${r.label}　${fmtInt(r.subtotal)}　次數 ${r.count}　${fmtDecimal(r.share)}%`));
    }
    if (topLevers.value.length) {
        lines.push("", "提升效益前三（每單位總輸出增幅）");
        topLevers.value.forEach((i) => lines.push(`${i.label}（每 ${i.unit}）+${fmtDecimal(i.deltaPercent ?? 0)}%`));
    }
    return lines.join("\n");
}
const copySummary = () => copyText(buildSummaryText(), "已複製結果摘要");
const holyWaterComparison = computed(() => calculateHolyWaterComparison(settings));
const bestHolyWaterId = computed(() => holyWaterComparison.value.reduce((best, x) => (x.deltaOutput > best.deltaOutput ? x : best), holyWaterComparison.value[0])?.id);

const ironWallPreview = computed(() => calculateIronWallSacrifice(settings.ironWallHitCount, settings.currentSacrifice, settings.nobleOathEnabled));

function advanceRadiantStage() {
    settings.radiantJudgementStage = settings.radiantJudgementStage >= 3 ? 1 : ((settings.radiantJudgementStage + 1) as 1 | 2 | 3);
}

function applyIronWallSacrifice() {
    settings.currentSacrifice = ironWallPreview.value.newTotal;
    settings.ironWallHitCount = 0;
}

function resetAll() {
    Object.assign(settings, createDefaultSettings());
}

const fmtInt = (n: number): string => Math.round(n).toLocaleString("zh-Hant");
/** 生命值與防保照遊戲面板無條件捨去（加一個極小量避開浮點誤差） */
const fmtStat = (n: number): string => Math.floor(n + 1e-9).toLocaleString("zh-Hant");
const fmtPercent = (ratio: number): string => `${(ratio * 100).toFixed(0)}%`;
/** 消除倍率計算（例如 ×1.15）造成的浮點數誤差，例如 873.9999999999999 顯示成 874 */
const fmtRatio = (n: number): string => String(Math.round(n * 100) / 100);
const fmtMultiplier = (n: number): string => `×${n.toFixed(3)}`;
const fmtDecimal = (n: number): string => n.toLocaleString("zh-Hant", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const skillImageId = (skillId: (typeof ALL_SKILL_META)[number]["id"]): number => ALL_SKILL_META.find((s) => s.id === skillId)?.imageId ?? 0;

/** 最終面板每個條目點擊 info 顯示的詳細說明（公式結構，非即時代入數值） */
const RESULT_DETAILS: Record<string, string> = {
    cleanMaxDamage: "乾淨最大傷害 = 面板最大傷害 − 面板內不吃攻擊係數的常數部分（精靈武器強化）。髒髒總和不在無狀態面板內，不扣。",
    dirtyMaxDamageTotal: "髒髒總和 = 變身（含細工等級）+ 寵物加成 + 辦桌 + 活動 Buff 的最大傷害 + 聖水大傷，這些非常態的加成不在無狀態面板內，另外加在乾淨最大傷害上，一起吃攻擊係數（藥水/三項注魔）；來源在「角色與攻擊力」分頁設定。",
    constantAttackPower:
        "常數攻擊力 = 精靈武器攻擊力強化（依武器種類，先從面板扣掉再加回這裡）+ 秘法同步獎勵（聖盾無此加成，恆為 0）+ 盾牌固定加成（如鍋子 +40），不吃攻擊係數（髒髒總和才吃）。",
    finalMaxDamage:
        "最終最大傷害 = ((乾淨最大傷害 + 髒髒總和) × 攻擊係數 + 常數攻擊力) × (1+戰場%×係數) × (1+特殊樂譜%×係數) × (1+狀態支援%×係數) × (1+力量團聚%×係數)。這裡顯示的是遊戲面板的整數（每一步無條件捨去：攻擊水 → 狀態支援 → 戰場 → 戰吼 → 團聚），技能傷害與總輸出用未捨去的連續值計算。",
    maxHp: "最大生命值 = 角色基本數值.最大生命值（含目前盾牌的固定HP，如靈魂解放者盾牌+1000）+ 聖水HP加總（若「我的面板含聖水」未勾選）+ 高潔誓約加成（若數值基準=原始面板）。",
    defense:
        "防禦 = 角色基本數值.防禦 + 聖水防禦加總（若「我的面板含聖水」未勾選）+ 高潔誓約加成（若數值基準=原始面板）。備註：防禦和血量有許多疊加方式，且每個條件都遠比大傷複雜，所以聖水部分的加乘只會算進高潔誓約，建議自行填寫面板。",
    protection: "保護 = 角色基本數值.保護 + 高潔誓約加成（若數值基準=原始面板）。",
    magicDefense: "魔法防禦 = 角色基本數值.魔法防禦 + 高潔誓約加成（若數值基準=原始面板）。",
    magicProtection: "魔法保護 = 角色基本數值.魔法保護 + 高潔誓約加成（若數值基準=原始面板）。",
    defensePower: "加護力（遊戲內稱防禦力）= 防禦 + 保護 + 魔法防禦 + 魔法保護（玩家實測為四項相加），再加最終最大傷害 × 3%（聖盾職業被動：最大傷害的 3% 增加加護力）。",
    shieldDamageReduction: "盾牌減傷率 = 目前裝備的盾牌自帶減傷率，見「裝備」分頁的盾牌選單。",
    criticalRatePercent: "暴擊率 = 暴擊率基準值 + 道具加成（+1%），見「暴擊與額外傷害」分頁。",
    criticalDamagePercent:
        "暴擊傷害 = 基礎100% + 暴擊技能R1 + 評價滿 + 精靈武器 + 武器特殊改造 + 暴擊傷害套裝 + 圖騰 + 娃娃背包 + 農場模型 + 稱號 + 布里萊赫的硬幣 + 聖水暴擊傷害 + 刺客服裝，這是「暴擊當下」的傷害倍率。",
    criticalDamageExpected:
        "暴擊傷害期望值 = 100 + 暴擊率% × (暴擊傷害% − 100) / 100。把暴擊／不暴擊兩種結果依機率加權平均，才能/秘法技能公式實際套用這個值。",
    weaponExtraDamagePercent: "武器額外傷害 = 武器本身的額外傷害% + 單手武器搭配盾牌時盾牌提供的額外傷害%（雙手武器不吃盾牌這項），在「裝備」分頁選武器/盾牌自動帶出，不能手動填。",
    generalExtraDamageMultiplier:
        "通用額外傷害 = (1+武器額外傷害%) × (1+稱號+圖騰+農場模型+套裝效果%) × (1+暴擊時通用額外傷害%×暴擊率)，破防的暴擊時通用額外傷害（如銳利目光）非暴擊不套用，用暴擊率換算成期望值近似。",
    arcaneExtraDamagePercent:
        "秘法額外傷害 = 不完美的空想王冠光環 + 布里萊赫的硬幣 + 穆利亞斯的遺物 + 秘法覺醒（每級 0.1%）+ 活動 Buff，加總後併入額外傷害那一桶，即 (1+武器額外傷害)×(1+額外傷害+秘法額外傷害)（加在額外傷害那一桶裡，不是獨立乘區），只影響 7 個秘法技能（聖域展開/零秒嘲諷/盾擊衝鋒/盾崩強襲/審判重擊/犧牲懲戒/光輝斷罪），重擊/風車/突擊/猛擊等才能技能不吃。",
    protectionReduction: "保護減算 = 1 − 破後物理減傷率（怪物保護先扣破防%、再扣固定值、最後扣銳利，無條件捨去後查減傷表；銳利等級在「裝備」分頁填寫；「破防」分頁勾選套用時才生效，否則 ×1），乘進才能／秘法技能的目標傷害。",
    talentIncreaseDamageMultiplier: "才能增加傷害 =(1+種族技能%) × (1+猛擊層數對應%)，乘算，只影響才能技能（重擊/風車/突擊/猛擊）。",
    finalIncreaseDamageMultiplier:
        "最終增加傷害 = 戰鬥服務 × 達可達 × 名匠的研磨劑 × 要害貫通 × 連續攻擊（期望值）× 死神烙印 × 憤怒衝擊 × 命運編織 × 洞察之眼 × 幸運草，所有技能都吃；穆利亞斯的省察的痕跡（基礎 10% + 遺物每級 0.5%）另外只乘在 7 個秘法技能。",
    reflectionTraceMultiplier:
        "省察的痕跡 = 1 + (基礎 10% + 遺物等級 × 0.5%) × 覆蓋率，只乘在 7 個秘法技能，重擊/風車/突擊/猛擊不吃。覆蓋率在「技能設定」分頁，遺物等級在「很貴的項目」分頁。秘法技能實際吃的最終增加傷害 = 上面的最終增加傷害 × 這一項。",
    windmillDamage:
        "風車傷害 = 才能技能公式：最終攻擊力 × 風車倍率% × 暴擊傷害期望值% × (1+武器額外傷害)×(1+額外傷害+才能額外傷害) × 才能增加傷害 × 最終增加傷害。風車倍率 = (500%+細工+風車套裝30%+單手斧聚能) × (1+風車套裝10%) × (1+風車套裝15%)；連續技卡片只加在風車技能本身，7 個秘法技能借用的風車傷害不吃。",
    chargeDamage: "突擊傷害 = 才能技能公式，結構同風車傷害，改套用突擊倍率% = (基礎+魔法陣+細工) × 突擊套裝。",
    smashDamage:
        "重擊傷害 = 才能技能公式，結構同風車傷害，改套用重擊倍率% = (900%+魔法陣+細工) × 雙手武器 1.2 × (1+重擊最終傷害增加) × (1+武器重擊傷害增加+重擊套裝+連續技卡片)。",
    totalOutput: "總輸出 = Σ（每個技能單次傷害 × 該技能使用次數），使用次數在「技能使用次數」分頁設定。",
};

// ═══════════════════════════════════════════════════════
//  紀錄保存 / 讀取
// ═══════════════════════════════════════════════════════
const SHIELD_KNIGHT_STORAGE_KEY = "shield_knight_calc_presets_v3";

interface ShieldKnightPreset {
    name: string;
    timestamp: number;
    data: ShieldKnightSettings;
}

function loadAllPresets(): ShieldKnightPreset[] {
    try {
        const raw = localStorage.getItem(SHIELD_KNIGHT_STORAGE_KEY);
        if (raw) return JSON.parse(raw) || [];
    } catch {
        /* ignore */
    }
    return [];
}

const presets = ref<ShieldKnightPreset[]>(loadAllPresets());
const newPresetName = ref("");
// ── buff 覆蓋率估算：覆蓋率 = 持續秒數 ÷ (持續秒數 + 平均空窗秒數)，空窗秒數看實戰紀錄兩次觸發中間空幾秒（已含沒命中、冷卻、暴擊刷新等實際情況），結果要按鈕才會填進覆蓋率欄位 ──
const RAGE_IMPACT_DURATION_SECONDS = 7;
const RAGE_IMPACT_BASE_COOLDOWN_SECONDS = 30;
const coverageFromGap = (durationSeconds: number, gapSeconds: number): number => (durationSeconds * 100) / (durationSeconds + Math.max(0, gapSeconds));
/** 預設空窗 = 冷卻 − 持續秒數（命中率 100%、沒有冷卻縮減，也就是 7 ÷ 30 ≈ 23%） */
const rageGapSeconds = ref(RAGE_IMPACT_BASE_COOLDOWN_SECONDS - RAGE_IMPACT_DURATION_SECONDS);
const rageCoverageEstimate = computed(() => coverageFromGap(RAGE_IMPACT_DURATION_SECONDS, rageGapSeconds.value));
const REFLECTION_TRACE_BASE_SECONDS = 15;
const REFLECTION_TRACE_SECONDS_PER_REFORGE_LEVEL = 0.15;
const reflectionGapSeconds = ref(0);
const reflectionDurationSeconds = computed(() => REFLECTION_TRACE_BASE_SECONDS + settings.reflectionReforgeLevel * REFLECTION_TRACE_SECONDS_PER_REFORGE_LEVEL);
const reflectionCoverageEstimate = computed(() => coverageFromGap(reflectionDurationSeconds.value, reflectionGapSeconds.value));
const showPresetPanel = ref(false);
const showDebugPanel = ref(false);

const saveLocalPresets = () => localStorage.setItem(SHIELD_KNIGHT_STORAGE_KEY, JSON.stringify(presets.value));
const accountSync = useAccountSync("shield_knight_presets", presets, mergeByTimestamp, saveLocalPresets);

function persistPresets() {
    saveLocalPresets();
    accountSync.push();
}

// 目前讀取的存檔（用 timestamp 當識別，刪除／排序不會錯位）
const loadedPresetTimestamp = ref<number | null>(null);
const loadedPreset = computed(() => presets.value.find((p) => p.timestamp === loadedPresetTimestamp.value) ?? null);

// ═══════════════════════════════════════════════════════
//  技能次數組合／破防組合（各自可存多組，供「裝備比較」的 3 個 select 任選搭配）
// ═══════════════════════════════════════════════════════
const usagePresets = useNamedPresetList<SkillUsageCounts>("shield_knight_calc_usage_presets_v1", "shield_knight_usage_presets");
const newUsagePresetName = ref("");
function saveUsagePreset() {
    usagePresets.saveAsNew(newUsagePresetName.value, settings.skillUsageCounts);
    newUsagePresetName.value = "";
}

const armorBreakPresets = useNamedPresetList<ArmorBreakSettings>("shield_knight_calc_armorbreak_presets_v1", "shield_knight_armorbreak_presets");
const newArmorBreakPresetName = ref("");
function saveArmorBreakPreset() {
    armorBreakPresets.saveAsNew(newArmorBreakPresetName.value, settings.armorBreak);
    newArmorBreakPresetName.value = "";
}

// 傷害效益快照：存下目前這份「各屬性等同大傷」的結果，供未來「裝備提升幅度」比較功能讀取
const efficiencySnapshots = useNamedPresetList<DamageEfficiencyItem[]>("shield_knight_calc_efficiency_snapshots_v1", "shield_knight_efficiency_snapshots");
const newEfficiencySnapshotName = ref("");
function saveEfficiencySnapshot() {
    efficiencySnapshots.saveAsNew(newEfficiencySnapshotName.value, efficiencyItems.value);
    newEfficiencySnapshotName.value = "";
}
const viewingSnapshotTimestamp = ref<number | null>(null);
const viewingSnapshot = computed(() => efficiencySnapshots.presets.value.find((p) => p.timestamp === viewingSnapshotTimestamp.value) ?? null);

function saveAsNewPreset() {
    const name = newPresetName.value.trim() || `配置 ${presets.value.length + 1}`;
    const timestamp = Date.now();
    presets.value.push({ name, timestamp, data: JSON.parse(JSON.stringify(settings)) });
    persistPresets();
    newPresetName.value = "";
    loadedPresetTimestamp.value = timestamp;
}

async function savePreset() {
    const target = loadedPreset.value;
    if (!target) return saveAsNewPreset();
    try {
        await ElMessageBox.confirm(`目前讀取的是「${target.name}」，要更新這個存檔，還是另存新檔？`, "儲存", {
            confirmButtonText: "更新此存檔",
            cancelButtonText: "另存新檔",
            distinguishCancelAndClose: true,
            type: "info",
        });
        target.data = JSON.parse(JSON.stringify(settings));
        target.timestamp = Date.now();
        loadedPresetTimestamp.value = target.timestamp;
        persistPresets();
    } catch (action) {
        if (action === "cancel") saveAsNewPreset();
    }
}

type ArmorBreakResult = { protBeforePierce: number; pierceResist: number; damageTakenPercent: number; critDamagePercent: number; meleePercent: number };
// 面板在頁面 onMounted 還原自動存檔之前就會發第一次結果，這裡留一份，還原後再套一次，避免被舊存檔蓋掉
let latestArmorBreakResult: ArmorBreakResult | null = null;
function onArmorBreakResult(r: ArmorBreakResult) {
    latestArmorBreakResult = r;
    settings.armorBreak.protBeforePierce = r.protBeforePierce;
    settings.armorBreak.pierceResist = r.pierceResist;
    settings.armorBreak.damageTakenPercent = r.damageTakenPercent;
    settings.armorBreak.critDamagePercent = r.critDamagePercent;
    settings.armorBreak.meleePercent = r.meleePercent;
}

function loadPreset(idx: number) {
    const data = presets.value[idx]?.data;
    if (!data) return;
    applyLoadedSettings(data);
    if (latestArmorBreakResult) onArmorBreakResult(latestArmorBreakResult);
    loadedPresetTimestamp.value = presets.value[idx].timestamp;
}

// ═══════════════════════════════════════════════════════
//  裝備比較（最多 3 欄，每欄各自挑「裝備配置／技能次數組合／破防組合」，未選則用目前分頁的活值）
// ═══════════════════════════════════════════════════════
const COMPARISON_SLOT_COUNT = 3;
interface ComparisonSlot {
    equipIdx: number | null;
    usageIdx: number | null;
    breakIdx: number | null;
}
const comparisonSlots = ref<ComparisonSlot[]>(
    Array.from({ length: COMPARISON_SLOT_COUNT }, () => ({ equipIdx: null, usageIdx: null, breakIdx: null })),
);

interface ComparisonResult {
    name: string;
    skills: ReturnType<typeof calculateSkillsForSettings>;
    totalOutput: number;
}

const comparisonResults = computed<(ComparisonResult | null)[]>(() =>
    comparisonSlots.value.map((slot) => {
        if (slot.equipIdx === null) return null;
        const preset = presets.value[slot.equipIdx];
        if (!preset) return null;
        // 技能次數／破防未選擇時，沿用目前分頁上的活值；三者都可獨立換，同一欄可以是任意組合
        const usageCounts = slot.usageIdx !== null ? (usagePresets.presets.value[slot.usageIdx]?.data ?? settings.skillUsageCounts) : settings.skillUsageCounts;
        // 明確在下拉選了某個破防組合，語意上就是「套用這組」，不管當初存檔當下主開關是否勾選，這裡都強制視為已套用，
        // 否則若存檔當下「套用破防結果」剛好沒勾，這組破防會整包被當成停用，選哪組都變成「沒有破防」、結果跟沒選一樣
        const armorBreak =
            slot.breakIdx !== null
                ? { ...(armorBreakPresets.presets.value[slot.breakIdx]?.data ?? settings.armorBreak), enabled: true }
                : settings.armorBreak;
        const comparedSettings = { ...buildMergedSettings(preset.data), armorBreak };
        return {
            name: preset.name,
            skills: calculateSkillsForSettings(comparedSettings, usageCounts),
            totalOutput: calculateTotalOutput(comparedSettings, usageCounts),
        };
    }),
);

function comparisonDamageFor(result: ComparisonResult | null, skillId: (typeof ALL_SKILL_META)[number]["id"]): number | null {
    return result?.skills.find((s) => s.skillId === skillId)?.finalDamage ?? null;
}

/** 該欄位是否為目前有比較的配置中傷害最高者（只有 2 組以上、且數值有差異時才標亮） */
function isComparisonBest(values: (number | null)[], idx: number): boolean {
    const validValues = values.filter((v): v is number => v !== null);
    if (validValues.length < 2) return false;
    const max = Math.max(...validValues);
    const min = Math.min(...validValues);
    if (max === min) return false;
    return values[idx] === max;
}

function isSkillDamageBest(meta: (typeof ALL_SKILL_META)[number], idx: number): boolean {
    return isComparisonBest(
        comparisonResults.value.map((r) => comparisonDamageFor(r, meta.id)),
        idx,
    );
}

function isTotalOutputBest(idx: number): boolean {
    return isComparisonBest(
        comparisonResults.value.map((r) => (r ? r.totalOutput : null)),
        idx,
    );
}

function deletePreset(idx: number) {
    if (presets.value[idx]?.timestamp === loadedPresetTimestamp.value) loadedPresetTimestamp.value = null;
    presets.value.splice(idx, 1);
    persistPresets();
}

function renamePreset(idx: number, name: string) {
    const item = presets.value[idx];
    if (item) {
        item.name = name;
        persistPresets();
    }
}

function fmtDate(ts: number): string {
    return new Date(ts).toLocaleString("zh-TW", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// ═══════════════════════════════════════════════════════
//  Debug：下載完整資料／複製區塊（回報 bug 用）
// ═══════════════════════════════════════════════════════
//  分享：只編碼「和預設不同」的欄位成 base64url 代碼，可複製代碼或帶 ?s= 的連結
// ═══════════════════════════════════════════════════════
function encodeShareCode(): string {
    const defaults = createDefaultSettings() as unknown as Record<string, unknown>;
    const current = settings as unknown as Record<string, unknown>;
    const diff: Record<string, unknown> = {};
    for (const key of Object.keys(defaults)) {
        // windmillFinalSet 一律寫入：代碼裡沒有它代表舊代碼，匯入時會依裝備推回去
        if (key === "windmillFinalSet" || JSON.stringify(current[key]) !== JSON.stringify(defaults[key])) diff[key] = current[key];
    }
    const bytes = new TextEncoder().encode(JSON.stringify(diff));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 解碼並驗證：只收預設設定裡存在、且型別相同的欄位，其餘一律丟掉；格式不對回傳 null */
function decodeShareCode(code: string): Partial<ShieldKnightSettings> | null {
    try {
        const b64 = code.trim().replace(/-/g, "+").replace(/_/g, "/");
        const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
        const parsed = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
        const defaults = createDefaultSettings() as unknown as Record<string, unknown>;
        const picked: Record<string, unknown> = {};
        for (const key of Object.keys(defaults)) {
            if (Object.prototype.hasOwnProperty.call(parsed, key) && typeof parsed[key] === typeof defaults[key]) picked[key] = parsed[key];
        }
        return picked as Partial<ShieldKnightSettings>;
    } catch {
        return null;
    }
}

async function copyText(text: string, okMessage: string) {
    try {
        await navigator.clipboard.writeText(text);
        ElMessage.success(okMessage);
    } catch {
        ElMessage.error("無法寫入剪貼簿，請檢查瀏覽器權限");
    }
}
const copyShareCode = () => copyText(encodeShareCode(), "已複製設定代碼");
const copyShareLink = () => copyText(`${location.origin}${location.pathname}#/shield-knight?s=${encodeShareCode()}`, "已複製分享連結");

async function importShareCode(code?: string) {
    try {
        if (code === undefined) {
            const { value } = await ElMessageBox.prompt("貼上他人分享的設定代碼（或整個分享連結）", "匯入設定", { inputType: "textarea" });
            code = value;
        }
    } catch {
        return;
    }
    const fromLink = /[?&]s=([A-Za-z0-9_-]+)/.exec(code ?? "");
    const data = decodeShareCode(fromLink ? fromLink[1] : (code ?? ""));
    if (!data) {
        ElMessage.error("代碼格式不正確，無法匯入");
        return;
    }
    try {
        await ElMessageBox.confirm("匯入會覆蓋目前的所有設定（可先用「儲存目前設定」備份），要繼續嗎？", "匯入設定", { type: "warning" });
    } catch {
        return;
    }
    applyLoadedSettings(data);
    ElMessage.success("已匯入設定");
}

// ═══════════════════════════════════════════════════════
const copiedBlock = ref<"settings" | "calcResult" | null>(null);
let copiedBlockTimer: ReturnType<typeof setTimeout> | undefined;

async function copyDebugBlock(block: "settings" | "calcResult") {
    const text = JSON.stringify(block === "settings" ? settings : calcResult.value, null, 2);
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        return; // 剪貼簿權限被拒或不支援，靜默略過
    }
    copiedBlock.value = block;
    clearTimeout(copiedBlockTimer);
    copiedBlockTimer = setTimeout(() => (copiedBlock.value = null), 1500);
}

function downloadDebugData() {
    const payload = { exportedAt: new Date().toISOString(), settings, calcResult: calcResult.value };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shield-knight-debug-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

// ═══════════════════════════════════════════════════════
//  自動儲存（每次修改都存一份「目前設定」，跟已命名的配置分開存，
//  重新整理頁面時優先還原這份，不用怕手動忘記按「儲存目前設定」）
// ═══════════════════════════════════════════════════════
const SHIELD_KNIGHT_AUTOSAVE_KEY = "shield_knight_calc_autosave_v1";
let autosaveTimer: ReturnType<typeof setTimeout> | undefined;

function loadAutosave(): Partial<ShieldKnightSettings> | null {
    try {
        const raw = localStorage.getItem(SHIELD_KNIGHT_AUTOSAVE_KEY);
        if (raw) return JSON.parse(raw);
    } catch {
        /* ignore */
    }
    return null;
}

function persistAutosaveNow() {
    localStorage.setItem(SHIELD_KNIGHT_AUTOSAVE_KEY, JSON.stringify(settings));
}

watch(
    settings,
    () => {
        clearTimeout(autosaveTimer);
        autosaveTimer = setTimeout(persistAutosaveNow, 500);
    },
    { deep: true },
);

onMounted(() => {
    const autosaved = loadAutosave();
    if (autosaved) {
        applyLoadedSettings(autosaved);
    } else if (presets.value.length > 0) {
        loadPreset(0);
    }
    if (latestArmorBreakResult) onArmorBreakResult(latestArmorBreakResult);
    // 分享連結：處理完就把 ?s= 從網址拿掉，避免重新整理又被詢問／覆蓋
    const shared = route.query.s;
    if (typeof shared === "string") {
        router.replace({ query: {} });
        importShareCode(shared);
    }
});
</script>

<template>
    <div class="sk-calc">
        <h1 class="page-title">
            <span class="text-gradient">聖盾騎士傷害計算器</span>
            <span class="page-subtitle">角色 / 裝備 → 攻擊力 → 暴擊與額外傷害 → 最終面板 → 技能傷害拆解</span>
        </h1>

        <el-alert type="warning" :closable="false" show-icon class="verify-alert" title="此計算部分仍待驗證" />

        <el-alert v-if="needsQuickStart" type="info" :closable="false" class="verify-alert" title="快速開始：最少只要填 2 項">
            <ol class="quick-start-list">
                <li>
                    「<el-link type="primary" @click="activeTab = 'character'">角色與攻擊力</el-link>」分頁填<b>面板最大傷害</b>
                    <span v-if="settings.panelMaxDamage > 0">（已填）</span>
                </li>
                <li>
                    「<el-link type="primary" @click="activeTab = 'usage'">技能使用次數</el-link>」填各技能打幾次
                    <span v-if="hasAnyUsageCount">（已填）</span>
                </li>
                <li>選填：「<el-link type="primary" @click="activeTab = 'critextra'">暴擊與額外傷害</el-link>」微調暴擊率、暴擊傷害與增傷來源（已有預設值）</li>
            </ol>
            <el-button size="small" type="primary" @click="loadExample">先載入範例數值看看</el-button>
            <span class="field-hint">只會補上還空著的欄位。</span>
        </el-alert>

        <div class="sim-layout">
            <!-- ════════ 左側 — 設定 ════════ -->
            <div class="form-panel">
                <el-card class="preset-card">
                    <div class="preset-head" :class="{ open: showPresetPanel }" @click="showPresetPanel = !showPresetPanel">
                        <span class="preset-head-title">💾 儲存 / 讀取</span>
                        <span class="preset-head-count">{{ presets.length }} 套</span>
                        <span v-if="loadedPreset" class="preset-loaded">目前讀取：{{ loadedPreset.name }}</span>
                        <span class="preset-head-chevron" :style="{ transform: showPresetPanel ? 'rotate(180deg)' : 'rotate(0deg)' }">▼</span>
                    </div>
                    <template v-if="showPresetPanel">
                        <div class="preset-save-row">
                            <el-input v-model="newPresetName" placeholder="配置名稱（留空自動命名）" size="small" clearable @keyup.enter="savePreset" />
                            <el-button type="primary" size="small" @click="savePreset">儲存目前設定</el-button>
                        </div>
                        <div v-if="presets.length === 0" class="preset-empty">尚無儲存配置</div>
                        <div v-else class="preset-list">
                            <div v-for="(preset, idx) in presets" :key="idx" class="preset-item" :class="{ 'preset-item-loaded': preset.timestamp === loadedPresetTimestamp }">
                                <el-input :model-value="preset.name" size="small" class="preset-name-input" @change="(v: string) => renamePreset(idx, v)" />
                                <span class="preset-date">{{ fmtDate(preset.timestamp) }}</span>
                                <el-button size="small" plain @click="loadPreset(idx)">讀取</el-button>
                                <el-button size="small" type="danger" plain @click="deletePreset(idx)">✕</el-button>
                            </div>
                        </div>
                    </template>
                </el-card>

                <div class="quick-actions">
                    <el-checkbox v-model="settings.oghamEnabled">符文版本（顯示歐甘分頁）</el-checkbox>
                    <el-button size="small" plain @click="resetAll">重置設定</el-button>
                    <el-button size="small" plain @click="copyShareLink">複製分享連結</el-button>
                    <el-button size="small" plain @click="copyShareCode">複製設定代碼</el-button>
                    <el-button size="small" plain @click="importShareCode()">匯入代碼</el-button>
                    <el-button size="small" plain @click="copySummary">複製結果摘要</el-button>
                </div>

                <el-tabs v-model="activeTab" type="border-card" class="setting-tabs">
                    <!-- 角色基本數值＋攻擊力 -->
                    <el-tab-pane label="角色與攻擊力" name="character">
                        <div class="tab-body">
                            <div class="field-section-label">角色基本數值</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.character.panelIncludesHolyWater" />
                                <span class="switch-label">我的面板含聖水（勾選後最大生命值／防禦不會再自動加總聖水加成）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">數值基準</label>
                                <el-radio-group v-model="settings.character.statBaseline" size="small">
                                    <el-radio-button value="raw">原始面板</el-radio-button>
                                    <el-radio-button value="buffed">上完buff</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-hint">
                                預設為「原始面板」：下方最大生命值／防禦／保護／魔法防禦／魔法保護請填未開啟高潔誓約的面板數值（最大生命值含目前盾牌的固定 HP，換盾時自動增減），旁邊的「高潔後」可和遊戲面板比對。計算時依「技能設定」的高潔誓約開關（預設開啟）套用，聖水的 HP／防禦／魔防會先加進原始值再吃誓約加成（含上限：HP 最大 +3000、防禦／魔防最大 +150、保護／魔保最大 +15）。選「上完buff」則填開啟高潔誓約後的面板數值，會先還原成原始值。攻擊力的面板最大傷害不受影響，仍維持原始面板語意。
                            </div>
                            <div class="field-hint">
                                備註：防禦和血量有許多疊加方式，且每個條件都遠比大傷複雜，所以聖水部分的加乘只會算進高潔誓約（聖水的 HP／防禦會先加進基礎值再吃誓約加成）。建議自行填寫面板。
                            </div>
                            <div class="field-hint">備註：加護力（遊戲內稱防禦力，為避免和「防禦」混淆而改稱）= 防禦 + 保護 + 魔法防禦 + 魔法保護（玩家實測結果），另加職業被動「最大傷害的 3% 增加加護力」；技能公式裡的「加護力」項用這個值。</div>
                            <div class="field-row">
                                <label class="field-label">最大生命值</label>
                                <el-input-number v-model="settings.character.maxHp" :min="0" size="small" class="field-select" />
                                <span v-if="oathPreview('maxHp')" class="oath-preview">{{ oathPreview("maxHp") }}</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">防禦</label>
                                <el-input-number v-model="settings.character.defense" :min="0" size="small" class="field-select" />
                                <span v-if="oathPreview('defense')" class="oath-preview">{{ oathPreview("defense") }}</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">保護</label>
                                <el-input-number v-model="settings.character.protection" :min="0" size="small" class="field-select" />
                                <span v-if="oathPreview('protection')" class="oath-preview">{{ oathPreview("protection") }}</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">魔法防禦</label>
                                <el-input-number v-model="settings.character.magicDefense" :min="0" size="small" class="field-select" />
                                <span v-if="oathPreview('magicDefense')" class="oath-preview">{{ oathPreview("magicDefense") }}</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">魔法保護</label>
                                <el-input-number v-model="settings.character.magicProtection" :min="0" size="small" class="field-select" />
                                <span v-if="oathPreview('magicProtection')" class="oath-preview">{{ oathPreview("magicProtection") }}</span>
                            </div>
                            <div class="field-hint">最大傷害改到下方「面板最大傷害」用面板數值＋各項加成推算，這裡不用填。</div>
                            <div class="field-hint" v-if="!settings.character.panelIncludesHolyWater">
                                最大生命值／防禦請填未計入聖水的數值，聖水加成會在「裝備」分頁填寫後自動加總進來。
                            </div>

                            <div class="field-section-label">角色型態</div>
                            <div class="field-row">
                                <label class="field-label">角色型態</label>
                                <el-select v-model="settings.characterBuildId" size="small" class="field-select">
                                    <el-option v-for="b in CHARACTER_BUILDS" :key="b.id" :value="b.id" :label="b.label" />
                                </el-select>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.raceSkillActive" />
                                <span class="switch-label">種族特殊技能已開啟（主動技能，才能增加傷害）</span>
                            </div>
                            <div class="field-hint">{{ currentRaceSkill.label }}</div>
                            <div class="field-hint">對於秘法技能，只增傷秘法技能的才能技能部分傷害。</div>

                            <div class="field-row">
                                <label class="field-label">秘法覺醒等級</label>
                                <el-input-number v-model="settings.arcaneExtraDamage.awakeningLevel" :min="0" :max="ARCANA_AWAKENING_MAX_LEVEL" :step="1" step-strictly :value-on-clear="0" size="small" class="field-select" />
                                <span class="switch-label">秘法額外傷害 +{{ fmtRatio((settings.arcaneExtraDamage.awakeningLevel ?? 0) * ARCANA_AWAKENING_EXTRA_PER_LEVEL) }}%（每級 +{{ ARCANA_AWAKENING_EXTRA_PER_LEVEL }}%，0 = 未覺醒）</span>
                            </div>

                            <div class="field-section-label">面板最大傷害</div>
                            <div class="field-row">
                                <label class="field-label">面板最大傷害</label>
                                <el-input-number v-model="settings.panelMaxDamage" :min="0" size="small" class="field-select" />
                            </div>
                            <div class="field-hint">
                                請輸入無狀態下（未使用藥水/狀態支援/力量團聚等技能buff）的面板數值，未計入聖水加成；聖水大傷會在「裝備」分頁填寫後自動加總進來，鍋子等其他永久裝備加成也會自動加總。
                            </div>

                            <div class="field-section-label">髒髒最大傷害</div>
                            <div class="field-row">
                                <el-radio-group v-model="settings.dirtyMaxDamage.panelAlreadyIncludesDirty" size="small">
                                    <el-radio-button :value="false">面板未記入</el-radio-button>
                                    <el-radio-button :value="true">面板已計入</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-hint">
                                面板未記入（預設）：面板沒有含這些非常態加成，以下欄位會另外加在面板上，和面板一樣吃攻擊係數。面板已計入：面板最大傷害已經含這些加成，以下欄位改為唯讀參考，不參與計算。
                            </div>
                            <div class="field-row">
                                <label class="field-label">寵物加成</label>
                                <el-checkbox-group v-model="settings.dirtyMaxDamage.petIds" :disabled="settings.dirtyMaxDamage.panelAlreadyIncludesDirty">
                                    <el-checkbox v-for="p in PET_BONUS_OPTIONS" :key="p.id" :value="p.id" :label="`${p.label} (+${p.bonus})`" />
                                </el-checkbox-group>
                            </div>
                            <div class="field-row">
                                <label class="field-label">辦桌</label>
                                <el-input-number
                                    v-model="settings.dirtyMaxDamage.banquetBonus"
                                    :min="0"
                                    size="small"
                                    class="field-select"
                                    :disabled="settings.dirtyMaxDamage.panelAlreadyIncludesDirty"
                                />
                            </div>
                            <div class="field-row">
                                <el-checkbox
                                    v-model="settings.dirtyMaxDamage.transformationActive"
                                    :disabled="transformationReforgeLocked || settings.dirtyMaxDamage.panelAlreadyIncludesDirty"
                                />
                                <span class="switch-label">變身中：{{ currentTransformation.label }}（依角色型態決定，固定 +{{ currentTransformation.baseDamage }}）</span>
                            </div>
                            <div class="field-row" v-if="!transformationReforgeLocked">
                                <el-checkbox
                                    v-model="transformationReforgeEnabled"
                                    :disabled="!settings.dirtyMaxDamage.transformationActive || settings.dirtyMaxDamage.panelAlreadyIncludesDirty"
                                />
                                <span class="switch-label">變身專屬細工</span>
                                <el-select
                                    v-model="settings.transformationReforgeLevel"
                                    size="small"
                                    class="field-select"
                                    :disabled="!transformationReforgeEnabled || !settings.dirtyMaxDamage.transformationActive || settings.dirtyMaxDamage.panelAlreadyIncludesDirty"
                                >
                                    <el-option v-for="o in TRANSFORMATION_REFORGE_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                                </el-select>
                                <span class="switch-label">（未突破 +{{ currentTransformation.untamedDamage }}，27~33 突破 +{{ currentTransformation.brokenDamage }}）</span>
                            </div>

                            <div class="field-section-label">活動 Buff</div>
                            <div class="field-hint">每次活動的項目和數值不同，自行新增；有多個選項時，可都加進來再用勾選切換比較。填在這裡的效果不要又算在上面的面板數值裡（「面板已計入」只會略過最大傷害）。同一種能力的多筆相加。</div>
                            <div v-for="(buff, idx) in settings.eventBuffs" :key="idx" class="field-row">
                                <el-checkbox v-model="buff.active" :aria-label="`啟用第 ${idx + 1} 筆活動 Buff`" />
                                <el-select v-model="buff.stat" size="small" style="width: 160px" :aria-label="`第 ${idx + 1} 筆活動 Buff 的能力`">
                                    <el-option v-for="s in EVENT_BUFF_STATS" :key="s.id" :value="s.id" :label="s.label" />
                                </el-select>
                                <el-input-number v-model="buff.value" :min="0" :value-on-clear="0" size="small" class="field-select-sm" :aria-label="`第 ${idx + 1} 筆活動 Buff 的數值`" />
                                <span class="switch-label">{{ EVENT_BUFF_STATS.find((s) => s.id === buff.stat)?.unit }}</span>
                                <el-button size="small" type="danger" plain :aria-label="`刪除第 ${idx + 1} 筆活動 Buff`" @click="settings.eventBuffs.splice(idx, 1)">✕</el-button>
                            </div>
                            <div class="field-row">
                                <el-button size="small" plain @click="settings.eventBuffs.push({ stat: 'maxDamage', value: 0, active: true })">新增活動 Buff</el-button>
                            </div>

                            <div class="field-section-label">常數攻擊力</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.spiritWeaponAttackActive" />
                                <span class="switch-label">精靈武器攻擊力強化（依武器種類：雙手劍+50，單手斧+40）</span>
                            </div>
                            <div class="field-hint">
                                精靈武器攻擊力通常已包含在無狀態面板內：計算時會先從面板扣掉（不吃攻擊係數），最後再加回常數攻擊力；「面板已計入」模式下不扣也不加。
                            </div>

                            <div class="field-section-label">攻擊係數</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackCoefficient.physicalPotionActive" />
                                <span class="switch-label">物理攻擊力增加藥水（×1.2）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackCoefficient.tripleEnchantActive" disabled />
                                <span class="switch-label">職業魔劍三項注魔（×1.1，僅魔劍職業適用，聖盾騎士非魔劍職業，暫時停用）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackCoefficient.statusSupportActive" :disabled="settings.finalIncreaseDamage.fatalPierceActive" />
                                <span class="switch-label">[狀態支援]（+12%）{{ settings.finalIncreaseDamage.fatalPierceActive ? "：要害貫通開啟中，不生效" : "" }}</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackCoefficient.strengthGatherActive" />
                                <span class="switch-label">[力量團聚]（+15%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackCoefficient.battlefieldActive" />
                                <span class="switch-label">[戰場的序曲]</span>
                                <el-input-number
                                    v-model="settings.attackCoefficient.battlefieldPercent"
                                    :min="0"
                                    :step="0.01"
                                    :precision="2"
                                    size="small"
                                    class="field-select"
                                    :disabled="!settings.attackCoefficient.battlefieldActive"
                                />
                                <span class="switch-label">%（跟下面的「戰場上的狂吼」是不同的獨立加成）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackCoefficient.battleCryActive" />
                                <span class="switch-label">[戰場上的狂吼]（31.2% + 細工樂器演奏等級×0.2%）</span>
                            </div>
                            <div class="field-row" v-if="settings.attackCoefficient.battleCryActive">
                                <label class="field-label">樂器演奏細工等級</label>
                                <el-select v-model="settings.attackCoefficient.battleCryReforgeLevel" size="small" class="field-select">
                                    <el-option v-for="o in BATTLE_CRY_REFORGE_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                                </el-select>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 裝備 -->
                    <el-tab-pane label="裝備" name="equipment">
                        <div class="tab-body">
                            <div class="field-section-label">武器</div>
                            <div class="field-row">
                                <label class="field-label">武器種類</label>
                                <el-radio-group v-model="settings.weaponType" size="small">
                                    <el-radio-button v-for="t in WEAPON_TYPE_OPTIONS" :key="t.id" :value="t.id">{{ t.label }}</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-row">
                                <label class="field-label">武器</label>
                                <el-select v-model="settings.weaponId" size="small" class="field-select">
                                    <el-option v-for="w in weaponOptions" :key="w.id" :value="w.id" :label="weaponOptionLabel(w)" />
                                </el-select>
                            </div>
                            <div class="field-row">
                                <label class="field-label">銳利等級</label>
                                <el-input-number v-model="settings.sharpLevel" :min="0" :max="11" size="small" class="field-select" />
                                <span class="switch-label">武器／裝備各自不同，手動輸入（不含職業被動）；單手武器搭配盾牌時職業被動自動 +3，目前實際 {{ effectiveSharpLevel }}；合計上限 {{ SHARP_LEVEL_MAX }}；套用破防結果時，扣除怪物銳利抵抗後最多採計 {{ NET_PIERCE_MAX }} 級，每級 −5 怪物保護</span>
                            </div>

                            <div class="field-section-label">聚能</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.ergActive" />
                                <span class="switch-label">聚能已滿（單手斧：風車+100%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">黑暗聚能</label>
                                <el-input-number v-model="settings.darkErgPercent" :min="0" :max="100" size="small" class="field-select" />
                                <span class="switch-label">單手斧風車基礎倍率 +%（滿 50 等 = 100）</span>
                            </div>

                            <div class="field-section-label">盾牌</div>
                            <div class="field-row">
                                <label class="field-label">盾牌</label>
                                <el-select :model-value="settings.shieldId" size="small" class="field-select" :disabled="shieldLocked" @change="changeShield">
                                    <el-option v-for="s in SHIELD_PRESETS" :key="s.id" :value="s.id" :label="shieldOptionLabel(s)" />
                                </el-select>
                            </div>
                            <div class="field-hint" v-if="shieldLocked">雙手劍無法與盾牌同時裝備（僅巨人型態例外），已鎖定為「無」。</div>

                            <div class="field-section-label">聖水（8 部位，各選一種能力＋填數值）</div>
                            <div class="field-row">
                                <el-button size="small" plain @click="fillAllHolyWater('maxDamage')">全滿大傷</el-button>
                                <el-button size="small" plain @click="fillAllHolyWater('criticalDamage')">全滿暴傷</el-button>
                                <el-button size="small" plain @click="fillAllHolyWater('maxHp')">全滿HP</el-button>
                                <el-button size="small" plain @click="fillAllHolyWater('defense')">全滿防禦</el-button>
                            </div>
                            <div class="equip-table-wrap">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>部位</th>
                                            <th>聖水能力</th>
                                            <th>聖水數值</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="slot in HOLY_WATER_SLOTS" :key="slot.key">
                                            <td class="equip-slot-label">{{ slot.label }}</td>
                                            <td>
                                                <el-select v-model="settings.holyWater[slot.key].abilityId" size="small" class="holy-water-select" @change="onHolyWaterAbilityChange(slot.key)">
                                                    <el-option value="none" label="無" />
                                                    <el-option v-for="a in HOLY_WATER_ABILITIES" :key="a.id" :value="a.id" :label="`${a.label}（上限 ${a.max}）`" />
                                                </el-select>
                                            </td>
                                            <td>
                                                <el-input-number
                                                    v-model="settings.holyWater[slot.key].value"
                                                    :min="0"
                                                    :max="holyWaterMax(slot.key)"
                                                    :disabled="settings.holyWater[slot.key].abilityId === 'none'"
                                                    :controls="false"
                                                    size="small"
                                                    class="equip-input"
                                                />
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            <div class="field-section-label">細工（武器／飾品，重擊/風車/突擊各自獨立選等級）</div>
                            <div class="equip-table-wrap">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>部位</th>
                                            <th v-for="col in REFORGE_TYPE_COLUMNS" :key="col.id">{{ col.label }}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="slot in REFORGE_SLOTS" :key="slot.key">
                                            <td class="equip-slot-label">{{ slot.label }}</td>
                                            <td v-for="col in REFORGE_TYPE_COLUMNS" :key="col.id">
                                                <el-select v-model="settings.reforge[slot.key][col.id]" size="small" class="reforge-level-select">
                                                    <el-option v-for="o in getReforgeLevelOptions(slot.key, settings.weaponType)" :key="o.value" :value="o.value" :label="o.label" />
                                                </el-select>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div class="field-hint">
                                武器選單手斧：0~13（≥11 突破限定）；武器選雙手劍：0~25（≥21 突破限定）；飾品：0~4（4 為突破限定）。
                            </div>

                            <div class="field-section-label">細工-XX魔法盾持續時間（共 4 種，只取最高）</div>
                            <div class="field-row">
                                <label class="field-label">等級</label>
                                <el-select v-model="settings.reflectionReforgeLevel" size="small" class="reforge-level-select">
                                    <el-option v-for="o in REFLECTION_REFORGE_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                                </el-select>
                            </div>
                            <div class="field-hint">
                                影響省察的痕跡的持續時間，只出在頭和身體（一般建議頭），共 4 種詞條取最高的那個等級填入。持續時間 = 15 + 等級 × 0.15 秒，目前 {{ settings.reflectionReforgeLevel }} 級；用於「技能設定」分頁的覆蓋率估算。
                            </div>

                            <div class="field-section-label">套裝效果（猛擊/突擊套裝與武器專屬增傷由武器／盾牌自動帶出，風車套裝請自行勾選）</div>
                            <div class="field-hint">憤怒衝擊套裝（近戰技能傷害 +2%）在「破防」分頁設定。</div>
                            <div class="field-row">
                                <label class="field-label">風車最終傷害套裝</label>
                                <el-radio-group v-model="settings.windmillFinalSet" size="small" aria-label="風車最終傷害套裝">
                                    <el-radio-button value="none">無</el-radio-button>
                                    <el-radio-button value="10">+10%（兇猛級）</el-radio-button>
                                    <el-radio-button value="15">+15%（貓武／靈魂級）</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-hint">單手斧和盾牌要同級兩件一起裝才發動，雙手劍單把即可。</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.manualWindmillBase30Active" />
                                <span class="switch-label">風車基礎倍率 +30%（莊嚴騎士盔甲＋手套）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.manualChargeEnhanceActive" />
                                <span class="switch-label">突擊最終倍率 +15%（四種盾牌都已內建，這裡給沒選盾牌或其他來源用，不會重複疊加）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.manualSmashEnhanceActive" />
                                <span class="switch-label">重擊套裝 +15%</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.finalIncreaseDamage.comboStrikeChanceSetActive" />
                                <span class="switch-label">連續攻擊發動機率 5% → 6%</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.chargeMasterTitleActive" />
                                <span class="switch-label">突擊大師稱號（突擊傷害 +15%，與突擊套裝 ×1.15 各自獨立相乘；盾擊衝鋒借用的突擊傷害也會吃到）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.examinationTraceActive" />
                                <span class="switch-label">審視的痕跡（秘法技能借用的風車／突擊部分 ×1.10，實測推得；聖域展開、犧牲懲戒不受影響）</span>
                            </div>

                            <div class="field-section-label">連續技卡片（只能裝備一張，秘法技能不吃加成）</div>
                            <div class="field-row">
                                <el-radio-group v-model="settings.comboCardSkillId" size="small">
                                    <el-radio-button v-for="o in COMBO_CARD_OPTIONS" :key="o.id" :value="o.id">{{ o.label }}</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div v-if="hasAnyUsageCount" class="field-hint">
                                依目前技能使用次數，各卡片的總輸出（期望值）：
                                <template v-for="(row, i) in comboRanking.rows" :key="row.id">
                                    <b :class="{ 'combo-best': row.id === comboRanking.bestId }">{{ row.label }}</b> {{ fmtInt(row.total) }}
                                    <template v-if="row.id !== 'none' && row.gainPercent !== null">（{{ row.gainPercent >= 0 ? "+" : "" }}{{ fmtDecimal(row.gainPercent) }}%）</template>
                                    <template v-if="row.id === comboRanking.bestId">★最佳</template>
                                    <template v-if="i < comboRanking.rows.length - 1">｜</template>
                                </template>
                            </div>
                            <div class="field-hint">
                                同一技能連續使用 6 下，第 1~6 下依序增傷 0% / 10% / 22% / 37% / 57% / 87%（合計 213%），使用次數依 1→6 循環平均分配，單次傷害顯示分配後的加權平均；未填使用次數時以完整 6 連的平均（{{ fmtRatio(comboCardAveragePercent(0)) }}%）預覽。
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 暴擊與額外傷害 -->
                    <el-tab-pane label="暴擊與額外傷害" name="critextra">
                        <div class="tab-body">
                            <div class="field-section-label">暴擊率</div>
                            <div class="field-row">
                                <label class="field-label">暴擊率基準值</label>
                                <el-input-number v-model="settings.criticalRate.baseCriticalRatePercent" :min="0" :max="100" :step="0.1" :precision="1" size="small" class="field-select" />
                                <span class="switch-label">%（依角色屬性/裝備而定，自行輸入；活動提高暴擊率上限請用「角色與攻擊力」分頁的活動 Buff）</span>
                            </div>
                            <div class="field-hint">
                                暴擊率合計：{{ fmtRatio(calcResult.criticalRatePercent) }}%（含「很貴的項目」分頁的結界模型 +{{ CRITICAL_RATE_ITEM_BONUS }}%，若有勾選）；暴擊傷害期望值＝100 + 暴擊率% × (暴擊傷害% − 100) / 100 ＝
                                {{ fmtRatio(calcResult.criticalDamageExpected) }}%，才能/秘法技能公式實際套用這個值。
                            </div>

                            <div class="field-section-label">暴擊傷害（基礎 100% 起跳）</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.criticalDamage.skillR1Active" />
                                <span class="switch-label">暴擊技能 R1（+150%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.criticalDamage.fullGradeActive" />
                                <span class="switch-label">評價滿（+10%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.criticalDamage.spiritWeaponCritActive" />
                                <span class="switch-label">精靈武器（+15%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">武器特殊改造</label>
                                <el-radio-group v-model="reformKind" size="small">
                                    <el-radio-button value="none">無</el-radio-button>
                                    <el-radio-button value="R">R（暴擊傷害）</el-radio-button>
                                    <el-radio-button value="S">S（追加傷害）</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-row" v-if="reformKind !== 'none'">
                                <label class="field-label">階段</label>
                                <el-select v-model="reformStage" size="small" class="field-select">
                                    <el-option
                                        v-for="n in reformStageList"
                                        :key="n"
                                        :value="n"
                                        :label="reformKind === 'S' ? `S${n}（追加傷害 +${specialReformSExtra(n)}%）` : `R${n}（暴擊傷害 +${specialReformRCrit(n)}%）`"
                                    />
                                </el-select>
                            </div>
                            <div class="field-hint">
                                R 與 S 只能擇一。單手斧在 9/17 上修後與雙手劍數值相同，第 8 階只有靈魂解放者／日月劍（穹之奏鳴曲）才能強化。S 的最大傷害已含在面板最大傷害，這裡只計追加傷害 %，算進通用額外傷害的「額外傷害」那一桶（和武器本身的額外傷害不同）。
                            </div>
                            <div class="field-row">
                                <label class="field-label">暴擊傷害套裝</label>
                                <el-select v-model="settings.criticalDamage.setTier" size="small" class="field-select">
                                    <el-option value="none" label="無" />
                                    <el-option value="tier4" :label="`+${CRITICAL_DAMAGE_SET_BONUS.tier4}%`" />
                                    <el-option value="tier7" :label="`+${CRITICAL_DAMAGE_SET_BONUS.tier7}%`" />
                                    <el-option value="tier10" :label="`+${CRITICAL_DAMAGE_SET_BONUS.tier10}%（整套暮光）`" />
                                </el-select>
                            </div>
                            <div class="field-row">
                                <label class="field-label">艾爾班訓練所圖騰</label>
                                <el-radio-group v-model="settings.criticalDamage.totemChoice" size="small">
                                    <el-radio-button value="none">無</el-radio-button>
                                    <el-radio-button value="critical_damage">+5% 暴擊傷害</el-radio-button>
                                </el-radio-group>
                                <span class="switch-label">（+25 大傷選項已移除：填面板最大傷害時這個永久加成通常已經算進去了，避免重複計算）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">娃娃背包</label>
                                <el-input-number v-model="settings.criticalDamage.dollBagPercent" :min="0" :max="5" size="small" class="field-select" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">農場模型</label>
                                <el-input-number v-model="settings.criticalDamage.farmModelPercent" :min="0" :max="17" size="small" class="field-select" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">稱號</label>
                                <el-input-number v-model="settings.criticalDamage.titlePercent" :min="0" :max="3" size="small" class="field-select" />
                            </div>
                            <div class="field-row">
                                <span class="switch-label">聖水暴擊傷害（自動讀取裝備分頁）：+{{ fmtRatio(calcResult.criticalDamagePercent - 100 - (settings.criticalDamage.skillR1Active ? 150 : 0) - (settings.criticalDamage.fullGradeActive ? 10 : 0) - (settings.criticalDamage.spiritWeaponCritActive ? 15 : 0) - specialReformRCrit(reformRStage) - CRITICAL_DAMAGE_SET_BONUS[settings.criticalDamage.setTier] - (settings.criticalDamage.totemChoice === 'critical_damage' ? 5 : 0) - settings.criticalDamage.dollBagPercent - settings.criticalDamage.farmModelPercent - settings.criticalDamage.titlePercent - settings.criticalDamage.brireheCoinPercent - (settings.criticalDamage.assassinOutfitActive ? 12 : 0)) }}%</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.criticalDamage.assassinOutfitActive" />
                                <span class="switch-label">刺客服裝效果發動中（+12%，20 秒）</span>
                            </div>
                            <div class="field-hint">暴擊傷害總計：{{ fmtRatio(calcResult.criticalDamagePercent) }}%</div>

                            <div class="field-section-label">額外傷害（通用額外傷害 = (1+武器額外傷害) × (1+以下加總)）</div>
                            <div class="field-row">
                                <label class="field-label">稱號</label>
                                <el-input-number v-model="settings.extraDamage.titlePercent" :min="0" :max="1" :step="0.1" :precision="1" size="small" class="field-select" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">圖騰</label>
                                <el-input-number v-model="settings.extraDamage.totemPercent" :min="0" :max="1" :step="0.1" :precision="1" size="small" class="field-select" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">農場模型</label>
                                <el-input-number v-model="settings.extraDamage.farmModelPercent" :min="0" :max="5" size="small" class="field-select" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">裝備套裝（擇一）</label>
                                <el-radio-group v-model="equipSet" size="small" aria-label="裝備套裝">
                                    <el-radio-button value="none">無</el-radio-button>
                                    <el-radio-button value="twilight">暮光</el-radio-button>
                                    <el-radio-button value="sunMoon">日月</el-radio-button>
                                    <el-radio-button value="outdoor">戶外</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-hint">暮光：額外傷害 +5%；日月：隨機發動，依覆蓋率算平均；戶外：連續攻擊 200% → 230%、要害貫通 15% → 18%。</div>
                            <template v-if="settings.extraDamage.sunMoonActive">
                                <div class="field-row">
                                    <label class="field-label">平均幾秒攻擊一次</label>
                                    <el-input-number v-model="settings.extraDamage.sunMoonTriggerSeconds" :min="1" :max="60" :step="1" size="small" class="field-select" aria-label="日月效果平均幾秒攻擊一次" />
                                    <span class="switch-label">秒（每秒最多觸發 1 次，所以最低 1 秒）</span>
                                </div>
                                <div class="field-hint">
                                    覆蓋率：太陽 {{ fmtRatio(sunMoonCoverage.sun * 100) }}%、月亮 {{ fmtRatio(sunMoonCoverage.moon * 100) }}%、日蝕 {{ fmtRatio(sunMoonCoverage.eclipse * 100) }}%。
                                    平均加成：最大傷害 +{{ fmtRatio(sunMoonBonus.maxDamage) }}、最大生命 +{{ fmtRatio(sunMoonBonus.maxHp) }}、額外傷害 +{{ fmtRatio(sunMoonBonus.extraDamagePercent) }}%。
                                    面板最大傷害請填沒有太陽／日蝕時的數值；結果區的「最終最大傷害」是遊戲面板值，不含這項平均加成。
                                </div>
                            </template>
                            <div class="field-row">
                                <el-checkbox v-model="settings.extraDamage.hymnBattlefieldBonusActive" />
                                <span class="switch-label">聖詠演奏（戰場序曲 % 的 10% 再加進額外傷害；需有發動戰場的序曲）</span>
                            </div>
                            <div class="field-hint">通用額外傷害倍率：{{ fmtMultiplier(calcResult.generalExtraDamageMultiplier) }}</div>

                            <div class="field-section-label">才能額外傷害（精靈武器，只算才能技能與秘法技能借用的才能部分）</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.extraDamage.spiritWeaknessActive" />
                                <span class="switch-label">弱點分析（+10%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.extraDamage.spiritTransformActive" />
                                <span class="switch-label">實體化（+10%）</span>
                                <el-checkbox v-model="settings.extraDamage.spiritTransformEnhanceActive" :disabled="!settings.extraDamage.spiritTransformActive" />
                                <span class="switch-label">實體化強化（再 +15%，合計 +25%）</span>
                            </div>
                            <div class="field-hint">才能額外傷害合計：+{{ fmtRatio(calcResult.talentExtraDamagePercent) }}%</div>

                            <div class="field-section-label">最終增加傷害（乘算）</div>
                            <div class="field-hint">
                                死神烙印、憤怒衝擊、命運編織．倒吊人、洞察之眼、幸運草標記等增傷已由「破防」分頁提供（所受傷害增加、近戰技能傷害），這裡只保留戰鬥服務與強力威光；秘法額外傷害與穆利亞斯遺物（省察的痕跡）在「很貴的項目」分頁。
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.finalIncreaseDamage.combatServiceBuffActive" />
                                <span class="switch-label">戰鬥服務 buff（+1%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.finalIncreaseDamage.dakotaGlowActive" />
                                <span class="switch-label">達可達的強力威光（+5%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.finalIncreaseDamage.masterAbrasiveActive" />
                                <span class="switch-label">名匠的研磨劑（+3%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.finalIncreaseDamage.fatalPierceActive" />
                                <span class="switch-label">要害貫通（+{{ fatalPiercePercent(settings) }}%，同時穿刺／銳利等級 +1（合計上限 {{ SHARP_LEVEL_MAX }}），銳利欄位不用再加；無法與狀態支援並用）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.finalIncreaseDamage.comboStrikeActive" />
                                <span class="switch-label">特性：連續攻擊（被動，{{ comboStrikeStats(settings).chance }}% 機率追加 {{ comboStrikeStats(settings).damage }}% 傷害，以期望值 +{{ fmtRatio((comboStrikeStats(settings).chance * comboStrikeStats(settings).damage) / 100) }}% 計）</span>
                            </div>
                            <div class="field-hint">最終增加傷害倍率：{{ fmtMultiplier(calcResult.finalIncreaseDamageMultiplier) }}</div>
                        </div>
                    </el-tab-pane>

                    <!-- 職業 / 技能設定 -->
                    <el-tab-pane label="技能設定" name="skill">
                        <div class="tab-body">
                            <div class="field-section-label">顯示的技能</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.showHolySanctuary" />
                                <span class="switch-label">聖域展開</span>
                                <el-checkbox v-model="settings.showInstantTaunt" />
                                <span class="switch-label">零秒嘲諷</span>
                                <el-checkbox v-model="settings.showShieldCharge" />
                                <span class="switch-label">盾擊衝鋒</span>
                                <el-checkbox v-model="settings.showIronWallStrike" />
                                <span class="switch-label">盾崩強襲</span>
                                <el-checkbox v-model="settings.showJudgementStrike" />
                                <span class="switch-label">審判重擊</span>
                                <el-checkbox v-model="settings.showSacrificePunishment" />
                                <span class="switch-label">犧牲懲戒</span>
                                <el-checkbox v-model="settings.showRadiantJudgement" />
                                <span class="switch-label">光輝斷罪</span>
                                <el-checkbox v-model="settings.showRepentance" />
                                <span class="switch-label">懺悔（覺醒，未開放）</span>
                                <el-checkbox v-model="settings.showSmashSkill" />
                                <span class="switch-label">重擊</span>
                                <el-checkbox v-model="settings.showWindmillSkill" />
                                <span class="switch-label">風車</span>
                                <el-checkbox v-model="settings.showMengJiSkill" />
                                <span class="switch-label">猛擊</span>
                                <el-checkbox v-model="settings.showChargeSkill" />
                                <span class="switch-label">突擊（只顯示傷害，不進總輸出）</span>
                            </div>
                            <div class="field-row" v-if="settings.showMengJiSkill">
                                <label class="field-label">猛擊層數</label>
                                <el-radio-group v-model="settings.mengJiStack" size="small">
                                    <el-radio-button :value="1">1</el-radio-button>
                                    <el-radio-button :value="2">2</el-radio-button>
                                    <el-radio-button :value="3">3</el-radio-button>
                                    <el-radio-button :value="4">4</el-radio-button>
                                    <el-radio-button :value="5">5</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-hint" v-if="settings.showMengJiSkill">
                                每次使用 +1 階，滿 5 階持續 20 秒，時間到降 1 階；勾選「猛擊」即視為對應層數的近戰才能技能傷害 buff 生效中，併入才能增加傷害。
                            </div>

                            <div class="field-section-label">魔法陣（最多選 {{ MAGIC_CIRCLE_LIMIT }} 個）</div>
                            <div class="field-row">
                                <el-select v-model="settings.magicCircleIds" multiple :multiple-limit="MAGIC_CIRCLE_LIMIT" size="small" class="field-select" style="width: 100%">
                                    <el-option v-for="c in MAGIC_CIRCLE_OPTIONS" :key="c.id" :value="c.id" :label="c.label" />
                                </el-select>
                            </div>
                            <div class="field-hint">
                                備註：憤怒衝擊魔法陣（近戰技能傷害 +0.3%／級，最高 +3%）的等級在「破防」分頁設定，但它同樣佔用這 {{ MAGIC_CIRCLE_LIMIT }} 個魔法陣欄位，選了它就要少選上面一個。
                            </div>

                            <div class="field-section-label">狀態</div>
                            <div class="field-row">
                                <el-switch v-model="settings.nobleOathEnabled" />
                                <span class="switch-label">
                                    <img width="20" height="20" :src="getSkillIcon(59088)" alt="高潔誓約" class="skill-icon-inline" />
                                    高潔誓約
                                </span>
                            </div>
                            <div class="field-row">
                                <el-switch v-model="settings.rageImpactBuffActive" />
                                <span class="switch-label">近距離額外傷害中（憤怒衝擊，觸發後 7 秒內；數值在「破防」分頁的憤怒衝擊來源調整，需套用破防結果才生效）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">憤怒衝擊覆蓋率</label>
                                <el-input-number v-model="settings.rageImpactCoveragePercent" :min="0" :max="100" :step="5" size="small" class="field-select" />
                                <span class="switch-label">%（平均有多少比例的技能施放吃得到加成，預設 100%＝全程有效）</span>
                            </div>
                            <div class="field-hint">
                                憤怒衝擊範圍窄、可能打不中，冷卻 {{ RAGE_IMPACT_BASE_COOLDOWN_SECONDS }} 秒（裝備可縮短 0~20 秒，暴擊時可能刷新冷卻再施放），必須命中才會附加 {{ RAGE_IMPACT_DURATION_SECONDS }} 秒的效果。建議填「兩次效果中間平均空幾秒」（已含沒命中、冷卻縮減、刷新），覆蓋率 = {{ RAGE_IMPACT_DURATION_SECONDS }} ÷ ({{ RAGE_IMPACT_DURATION_SECONDS }} + 空窗)。
                            </div>
                            <div class="field-row">
                                <label class="field-label">平均空窗（秒）</label>
                                <el-input-number v-model="rageGapSeconds" :min="0" :step="1" size="small" class="field-select-sm" />
                                <span class="switch-label">預設 {{ RAGE_IMPACT_BASE_COOLDOWN_SECONDS - RAGE_IMPACT_DURATION_SECONDS }} 秒＝每次冷卻一好就命中、沒有縮減</span>
                            </div>
                            <div class="field-row">
                                <span class="switch-label">估算覆蓋率：{{ fmtRatio(rageCoverageEstimate) }}%（{{ RAGE_IMPACT_DURATION_SECONDS }} ÷ ({{ RAGE_IMPACT_DURATION_SECONDS }} + {{ rageGapSeconds }}) 秒）</span>
                                <el-button size="small" plain @click="settings.rageImpactCoveragePercent = Math.round(rageCoverageEstimate)">填入覆蓋率</el-button>
                            </div>

                            <div class="field-section-label">省察的痕跡（穆利亞斯的遺物）覆蓋率</div>
                            <div class="field-hint">
                                空窗取決於犧牲懲戒的發動頻率（目前「技能使用次數」填了犧牲懲戒 {{ settings.skillUsageCounts["sacrifice-punishment"] ?? 0 }} 次）；犧牲的主要來源是盾崩成功觸發格擋的次數。是否觸發中與遺物等級在「很貴的項目」分頁，細工等級在「裝備」分頁。
                            </div>
                            <div class="field-row">
                                <label class="field-label">省察覆蓋率</label>
                                <el-input-number v-model="settings.muliasRelic.reflectionTraceCoveragePercent" :min="0" :max="100" :step="5" size="small" class="field-select" />
                                <span class="switch-label">%（觸發中時，平均有多少比例的秘法技能施放吃得到加成，預設 100%）</span>
                            </div>
                            <div class="field-hint">
                                持續時間 = {{ REFLECTION_TRACE_BASE_SECONDS }} + 細工等級 × {{ REFLECTION_TRACE_SECONDS_PER_REFORGE_LEVEL }} 秒（細工等級在「裝備」分頁填，目前 {{ settings.reflectionReforgeLevel }} 級 → {{ fmtRatio(reflectionDurationSeconds) }} 秒）。實戰上觸發之間常有空窗，建議填「兩次觸發中間平均空幾秒」，覆蓋率 = 持續 ÷ (持續 + 空窗)。
                            </div>
                            <div class="field-row">
                                <label class="field-label">平均空窗（秒）</label>
                                <el-input-number v-model="reflectionGapSeconds" :min="0" :step="1" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <span class="switch-label">估算覆蓋率：{{ fmtRatio(reflectionCoverageEstimate) }}%（{{ fmtRatio(reflectionDurationSeconds) }} ÷ ({{ fmtRatio(reflectionDurationSeconds) }} + {{ reflectionGapSeconds }}) 秒）</span>
                                <el-button size="small" plain @click="settings.muliasRelic.reflectionTraceCoveragePercent = Math.round(reflectionCoverageEstimate)">填入覆蓋率</el-button>
                            </div>

                            <div class="field-section-label">施工中（公式尚待驗證，暫時停用）</div>
                            <div class="field-row">
                                <label class="field-label">目前犧牲</label>
                                <el-input-number v-model="settings.currentSacrifice" :min="0" :max="SACRIFICE_CAP" size="small" class="field-select" disabled />
                            </div>
                            <div class="field-row">
                                <label class="field-label">光輝斷罪階段</label>
                                <el-radio-group v-model="settings.radiantJudgementStage" size="small" disabled>
                                    <el-radio-button :value="1">1</el-radio-button>
                                    <el-radio-button :value="2">2</el-radio-button>
                                    <el-radio-button :value="3">3</el-radio-button>
                                </el-radio-group>
                                <el-button size="small" plain disabled @click="advanceRadiantStage">使用後推進</el-button>
                            </div>
                            <div class="field-row">
                                <label class="field-label">本次受到 HIT 數（盾崩強襲 → 犧牲）</label>
                                <el-input-number v-model="settings.ironWallHitCount" :min="0" size="small" class="field-select" disabled />
                            </div>
                            <div class="iron-wall-preview">
                                <span>本次獲得 <strong>+{{ ironWallPreview.gained }}</strong> 犧牲</span>
                                <span>犧牲：{{ settings.currentSacrifice }} → {{ ironWallPreview.newTotal }}<template v-if="ironWallPreview.capped">（已達上限 {{ SACRIFICE_CAP }}）</template></span>
                                <el-button size="small" type="primary" plain disabled @click="applyIronWallSacrifice">套用到目前犧牲</el-button>
                            </div>
                            <div class="field-hint">盾崩強襲的犧牲獲取僅在「高潔誓約」開啟時生效。</div>
                        </div>
                    </el-tab-pane>

                    <!-- 很貴的項目 -->
                    <el-tab-pane label="很貴的項目" name="expensive">
                        <div class="tab-body">
                            <div class="field-hint">
                                價格高、多數人沒有的項目放這裡，沒有就整頁不用填。除了硬幣的暴擊傷害、結界模型的暴擊率會影響所有技能，其餘項目只影響 7 個秘法技能，重擊／風車／猛擊不吃。
                            </div>

                            <div class="field-section-label">布里萊赫的硬幣（3 個詞條，素質隨機）</div>
                            <div class="field-hint">
                                大傷（1~20）已含在「面板最大傷害」裡，不用另外填；想知道擲到的詞條值不值，可到「傷害效益」分頁比較大傷、暴擊傷害、秘法額外傷害的每單位效益。
                            </div>
                            <div class="field-row">
                                <label class="field-label">暴擊傷害</label>
                                <el-input-number v-model="settings.criticalDamage.brireheCoinPercent" :min="0" :max="10" :step="1" size="small" class="field-select" />
                                <span class="switch-label">% （1~10，每格 1；影響所有技能）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">秘法額外傷害</label>
                                <el-input-number v-model="settings.arcaneExtraDamage.brireheCoinPercent" :min="0" :max="3" :step="0.15" :precision="2" size="small" class="field-select" />
                                <span class="switch-label">% （0.15~3，每格 0.15；只影響秘法技能）</span>
                            </div>

                            <div class="field-section-label">浪漫農場卡莉亞赫的結界模型</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.criticalRate.itemBonusActive" />
                                <span class="switch-label">暴擊率上限 +{{ CRITICAL_RATE_ITEM_BONUS }}%（影響所有技能）</span>
                            </div>

                            <div class="field-section-label">秘法額外傷害來源</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.arcaneExtraDamage.imperfectCrownAuraActive" />
                                <span class="switch-label">不完美的空想王冠光環（+3%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">穆利亞斯的遺物 接尾賦予總數量</label>
                                <el-input-number v-model="settings.arcaneExtraDamage.muliasRelicCount" :min="0" :max="3" size="small" class="field-select" />
                                <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                    <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                    接尾賦予包含：管理者／後悔／片段（魔攻）／自我（煉金），身上這幾種的總數量加起來填入（0~3 個），每個 +1% 秘法額外傷害。
                                </el-popover>
                                <span class="switch-label">每個 +1%</span>
                            </div>
                            <div class="field-hint">
                                秘法額外傷害加總：+{{ fmtRatio(calcResult.arcaneExtraDamagePercent) }}%（已套用於 7 個秘法技能的傷害公式，重擊/風車/突擊/猛擊等才能技能不吃）
                            </div>

                            <div class="field-section-label">穆利亞斯的遺物（3 件，各自獨立 Lv0~10）</div>
                            <div class="field-row">
                                <label class="field-label">誓約每秒犧牲恢復</label>
                                <el-select v-model="settings.muliasRelic.sacrificeRegenLevel" size="small" class="field-select-sm">
                                    <el-option v-for="o in MULIAS_RELIC_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                                </el-select>
                                <span class="switch-label">高潔誓約每秒犧牲恢復量 +{{ (settings.muliasRelic.sacrificeRegenLevel * MULIAS_RELIC_SACRIFICE_REGEN_PER_LEVEL).toFixed(2) }}/秒（每級 +{{ MULIAS_RELIC_SACRIFICE_REGEN_PER_LEVEL }}，純顯示，尚無基準值可疊加）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">省察的痕跡</label>
                                <el-select v-model="settings.muliasRelic.reflectionTraceLevel" size="small" class="field-select-sm">
                                    <el-option v-for="o in MULIAS_RELIC_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                                </el-select>
                                <span class="switch-label">犧牲懲戒觸發省察的痕跡時 +{{ (MULIAS_RELIC_REFLECTION_TRACE_BASE_PERCENT + settings.muliasRelic.reflectionTraceLevel * MULIAS_RELIC_REFLECTION_TRACE_PER_LEVEL).toFixed(1) }}%（基礎 {{ MULIAS_RELIC_REFLECTION_TRACE_BASE_PERCENT }}% + 每級 {{ MULIAS_RELIC_REFLECTION_TRACE_PER_LEVEL }}%）秘法技能傷害，只乘在 7 個秘法技能，重擊/風車/猛擊不吃；實際吃到的比例看「技能設定」分頁的省察覆蓋率（預設 100%，填 0% 等於沒觸發）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">審判重擊基礎傷害</label>
                                <el-select v-model="settings.muliasRelic.judgementStrikeLevel" size="small" class="field-select-sm">
                                    <el-option v-for="o in MULIAS_RELIC_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                                </el-select>
                                <span class="switch-label">審判重擊基礎傷害比例 +{{ settings.muliasRelic.judgementStrikeLevel * MULIAS_RELIC_JUDGEMENT_STRIKE_BASE_PER_LEVEL }}%（3500% → {{ 3500 + settings.muliasRelic.judgementStrikeLevel * MULIAS_RELIC_JUDGEMENT_STRIKE_BASE_PER_LEVEL }}%）</span>
                            </div>

                        </div>
                    </el-tab-pane>

                    <!-- 歐甘（符文版本） -->
                    <el-tab-pane v-if="settings.oghamEnabled" label="歐甘" name="ogham">
                        <div class="tab-body">
                            <div class="field-hint">
                                歐甘只算單次傷害；要塞化的犧牲加成、累計冷卻、位移距離、攻擊範圍等效果暫不計入。精通斧頭的最大傷害若已含在面板最大傷害，請不要再選，否則會重複計算。
                            </div>

                            <div class="field-section-label">歐甘組合</div>
                            <div class="field-row">
                                <label class="field-label">組合</label>
                                <el-select v-model="settings.ogham.synergy" size="small" class="field-select">
                                    <el-option value="none" label="未選擇" />
                                    <el-option value="fortress" label="盾崩強襲：要塞" />
                                    <el-option value="execution" label="光輝的斷罪：執行" />
                                </el-select>
                                <label class="field-label">點數</label>
                                <el-select v-model="settings.ogham.synergyScore" size="small" class="field-select-sm" :disabled="settings.ogham.synergy === 'none'">
                                    <el-option v-for="n in OGHAM_SYNERGY_SCORES" :key="n" :value="n" :label="`${n} 點`" />
                                </el-select>
                            </div>
                            <div v-if="oghamSynergyText" class="ogham-synergy-text">{{ oghamSynergyText }}</div>

                            <div class="field-section-label">
                                歐甘欄位（特殊歐甘最多 {{ oghamLimit }} 個，目前 {{ oghamSpecialCount }} 個）
                            </div>
                            <div v-for="(slot, si) in settings.ogham.slots" :key="si" class="ogham-slot">
                                <div class="field-row">
                                    <label class="field-label">歐甘 #{{ si + 1 }}</label>
                                    <el-select v-model="slot.type" size="small" class="field-select-sm" @change="onOghamTypeChange(si)">
                                        <el-option value="none" label="未裝備" />
                                        <el-option value="normal" label="一般歐甘" />
                                        <el-option value="special" label="特殊歐甘" />
                                    </el-select>
                                </div>
                                <template v-if="slot.type !== 'none'">
                                    <div v-for="row in OGHAM_OPTIONS_PER_SLOT" :key="row" class="field-row">
                                        <label class="field-label">詞條 {{ row }}</label>
                                        <el-select v-model="slot.options[row - 1].id" size="small" class="field-select" @change="onOghamOptionChange(slot, row - 1)">
                                            <el-option value="none" label="無" />
                                            <el-option v-for="o in oghamChoices(slot, row - 1)" :key="o.id" :value="o.id" :label="o.label" />
                                        </el-select>
                                        <el-select
                                            v-model="slot.options[row - 1].level"
                                            size="small"
                                            class="field-select-sm"
                                            :disabled="slot.options[row - 1].id === 'none'"
                                        >
                                            <el-option v-for="lv in oghamMaxLevel(slot.options[row - 1].id)" :key="lv" :value="lv" :label="`${lv} 級`" />
                                        </el-select>
                                    </div>
                                </template>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 技能使用次數 -->
                    <el-tab-pane label="技能使用次數" name="usage">
                        <div class="tab-body">
                            <div class="ogham-loadout">目前符文組：{{ oghamLoadoutText }}</div>
                            <div class="field-section-label">各技能使用次數（用於計算總輸出／裝備比較／傷害效益）</div>
                            <div class="field-row">
                                <label class="field-label">套用情境範本</label>
                                <el-select
                                    v-model="selectedScenarioId"
                                    placeholder="選一個情境當起點（估算值，可再修改）"
                                    size="small"
                                    class="field-select"
                                    @change="applyUsageScenario"
                                >
                                    <el-option v-for="sc in USAGE_SCENARIOS" :key="sc.id" :label="sc.label" :value="sc.id" />
                                </el-select>
                            </div>
                            <div class="equip-table-wrap">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>技能</th>
                                            <th>單次傷害</th>
                                            <th>使用次數</th>
                                            <th>小計</th>
                                            <th>占比</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="meta in ALL_SKILL_META" :key="meta.id">
                                            <td class="equip-slot-label">
                                                <img width="20" height="20" :src="getSkillIcon(meta.imageId)" :alt="meta.label" class="skill-icon-inline" />
                                                {{ meta.label }}
                                            </td>
                                            <td>{{ fmtInt(allSkills.find((s) => s.skillId === meta.id)?.finalDamage ?? 0) }}</td>
                                            <td>
                                                <el-input-number v-model="settings.skillUsageCounts[meta.id]" :min="0" :controls="false" size="small" class="equip-input" />
                                            </td>
                                            <td>{{ fmtInt((allSkills.find((s) => s.skillId === meta.id)?.finalDamage ?? 0) * settings.skillUsageCounts[meta.id]) }}</td>
                                            <td>{{ fmtDecimal(usageShareOf(meta.id)) }}%</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div class="field-hint">總輸出＝Σ（單次傷害 × 使用次數），供「裝備比較」與「傷害效益」分頁計算使用。</div>

                            <div class="field-section-label">技能次數組合（另存目前次數，供「裝備比較」任選搭配）</div>
                            <div class="field-row">
                                <el-input v-model="newUsagePresetName" placeholder="組合名稱（留空自動命名）" size="small" clearable class="field-select" @keyup.enter="saveUsagePreset" />
                                <el-button size="small" type="primary" @click="saveUsagePreset">另存為新組合</el-button>
                            </div>
                            <div v-if="usagePresets.presets.value.length === 0" class="field-hint">尚無儲存組合。</div>
                            <div v-else class="preset-list">
                                <div v-for="(p, idx) in usagePresets.presets.value" :key="p.timestamp" class="preset-item">
                                    <el-input :model-value="p.name" size="small" class="preset-name-input" @change="(v: string) => usagePresets.rename(idx, v)" />
                                    <el-button size="small" @click="Object.assign(settings.skillUsageCounts, p.data)">套用</el-button>
                                    <el-button size="small" type="danger" plain @click="usagePresets.remove(idx)">✕</el-button>
                                </div>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 裝備比較 -->
                    <el-tab-pane label="裝備比較" name="compare">
                        <div class="tab-body">
                            <div class="field-section-label">
                                最多 3 欄，每欄各自挑「裝備配置／技能次數組合／破防組合」；技能次數／破防未選擇時，沿用「技能使用次數」「破防」分頁目前的活值
                            </div>
                            <div v-if="presets.length === 0" class="field-hint">尚無儲存配置，請先在「儲存 / 讀取」保存至少一組設定。</div>
                            <template v-else>
                                <div class="field-row">
                                    <el-button size="small" plain @click="comparisonSlots.forEach((s) => (s.equipIdx = comparisonSlots[0].equipIdx))">裝備統一</el-button>
                                    <el-button size="small" plain @click="comparisonSlots.forEach((s) => (s.usageIdx = comparisonSlots[0].usageIdx))">技能次數統一</el-button>
                                    <el-button size="small" plain @click="comparisonSlots.forEach((s) => (s.breakIdx = comparisonSlots[0].breakIdx))">破防統一</el-button>
                                </div>
                                <div class="field-hint">以上按鈕會把配置 1 的選擇套用到其他欄，方便只改單一軸來比較差異。</div>
                                <div class="field-row" v-for="(slot, idx) in comparisonSlots" :key="idx">
                                    <label class="field-label">配置 {{ idx + 1 }}</label>
                                    <el-select v-model="slot.equipIdx" size="small" class="field-select" clearable placeholder="裝備：未選擇">
                                        <el-option v-for="(p, pIdx) in presets" :key="pIdx" :value="pIdx" :label="p.name" />
                                    </el-select>
                                    <el-select v-model="slot.usageIdx" size="small" class="field-select" clearable placeholder="技能次數：目前活值">
                                        <el-option v-for="(p, pIdx) in usagePresets.presets.value" :key="pIdx" :value="pIdx" :label="p.name" />
                                    </el-select>
                                    <el-select v-model="slot.breakIdx" size="small" class="field-select" clearable placeholder="破防：目前活值">
                                        <el-option v-for="(p, pIdx) in armorBreakPresets.presets.value" :key="pIdx" :value="pIdx" :label="p.name" />
                                    </el-select>
                                </div>

                                <div class="equip-table-wrap">
                                    <table class="equip-table">
                                        <thead>
                                            <tr>
                                                <th>技能</th>
                                                <th v-for="(r, idx) in comparisonResults" :key="idx">{{ r?.name ?? "-" }}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr v-for="meta in ALL_SKILL_META" :key="meta.id">
                                                <td class="equip-slot-label">
                                                    <img width="20" height="20" :src="getSkillIcon(meta.imageId)" :alt="meta.label" class="skill-icon-inline" />
                                                    {{ meta.label }}
                                                </td>
                                                <td v-for="(r, idx) in comparisonResults" :key="idx" :class="{ 'comparison-best': r && isSkillDamageBest(meta, idx) }">
                                                    {{ r ? fmtInt(comparisonDamageFor(r, meta.id) ?? 0) : "-" }}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td class="equip-slot-label">總輸出（依技能使用次數）</td>
                                                <td v-for="(r, idx) in comparisonResults" :key="idx" :class="{ 'comparison-best': r && isTotalOutputBest(idx) }">
                                                    <strong>{{ r ? fmtInt(r.totalOutput) : "-" }}</strong>
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </template>
                        </div>
                    </el-tab-pane>

                    <!-- 部位比較 -->
                    <el-tab-pane v-if="SHOW_SLOT_COMPARE" label="部位比較" name="slotcompare">
                        <div class="tab-body">
                            <SlotComparison :settings="settings" />
                        </div>
                    </el-tab-pane>

                    <!-- 傷害效益 -->
                    <el-tab-pane label="傷害效益" name="efficiency">
                        <div class="tab-body">
                            <div class="ogham-loadout">目前符文組：{{ oghamLoadoutText }}</div>
                            <div class="field-section-label">各屬性 1 單位等同多少「面板最大傷害」（賦予、裝備上的大傷加在面板，之後才乘攻擊係數；依目前設定 + 技能使用次數，微擾量測邊際效益）</div>
                            <div v-if="hasAnyUsageCount" class="field-row">
                                <el-checkbox v-model="efficiencySortByGain" />
                                <span class="switch-label">依「總輸出增幅」由高到低排序</span>
                                <el-select v-if="efficiencySortByGain" v-model="efficiencyTopN" size="small" style="width: 110px">
                                    <el-option :value="0" label="全部" />
                                    <el-option :value="5" label="前 5 名" />
                                    <el-option :value="10" label="前 10 名" />
                                </el-select>
                            </div>
                            <div v-if="hasAnyUsageCount && efficiencySortByGain" class="field-hint">
                                單位為「開關」的項目是整個效果開啟 vs 關閉的總價值，和「每 1%／1 級」的增幅不能直接比較，排序時僅供參考。
                            </div>
                            <div v-if="!hasAnyUsageCount" class="field-hint">請先在「技能使用次數」分頁設定至少一個技能的使用次數，才能計算屬性效益。</div>
                            <div class="equip-table-wrap" v-else>
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>屬性</th>
                                            <th>單位</th>
                                            <th>等同大傷</th>
                                            <th>總輸出增幅</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <template v-for="group in efficiencyGroups" :key="group.label">
                                            <tr v-if="group.items.length" class="efficiency-group-row">
                                                <td colspan="4">{{ group.label }}</td>
                                            </tr>
                                            <tr v-for="item in group.items" :key="item.id">
                                                <td class="equip-slot-label">
                                                    {{ item.label }}
                                                    <el-popover v-if="EFFICIENCY_DETAILS[item.id]" trigger="click" :width="280" popper-class="detail-popover">
                                                        <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                                        {{ EFFICIENCY_DETAILS[item.id] }}
                                                    </el-popover>
                                                </td>
                                                <td>{{ item.unit }}</td>
                                                <td>{{ item.equivalentMaxDamage === null ? "-" : fmtDecimal(item.equivalentMaxDamage) }}</td>
                                                <td>{{ item.deltaPercent == null ? "-" : `${item.deltaPercent >= 0 ? "+" : ""}${fmtDecimal(item.deltaPercent)}%` }}</td>
                                            </tr>
                                        </template>
                                    </tbody>
                                </table>
                            </div>

                            <div class="field-section-label">A／B 取捨（兩個提升項目哪個好、什麼時候該換）</div>
                            <StatTradeoffChart :settings="settings" />

                            <div class="field-section-label">武器特殊改造效益（R／S 只能擇一，各階段相當多少大傷，相對於完全沒有特殊改造）</div>
                            <div v-if="!hasAnyUsageCount" class="field-hint">請先在「技能使用次數」分頁設定至少一個技能的使用次數。</div>
                            <div v-else class="equip-table-wrap">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>階段</th>
                                            <th>S（追加傷害）</th>
                                            <th>R（暴擊傷害）</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="row in specialReformRows" :key="row.stage">
                                            <td class="equip-slot-label">{{ row.stage }}{{ row.available ? "" : "（此武器不可）" }}</td>
                                            <template v-if="row.available">
                                                <td>
                                                    {{ row.sEquivalentMaxDamage === null ? "-" : fmtDecimal(row.sEquivalentMaxDamage) }}
                                                    <span class="field-hint">（+{{ row.sExtraPercent }}%、最大傷害 +{{ row.sMaxDamage }}）</span>
                                                </td>
                                                <td>
                                                    {{ row.rEquivalentMaxDamage === null ? "-" : fmtDecimal(row.rEquivalentMaxDamage) }}
                                                    <span class="field-hint">（暴擊傷害 +{{ row.rCritPercent }}%）</span>
                                                </td>
                                            </template>
                                            <template v-else>
                                                <td>-</td>
                                                <td>-</td>
                                            </template>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div class="field-hint">
                                S 的最大傷害已含在面板，換算成最終最大傷害時乘「面板 +1 對最終最大傷害的增幅」；S 的追加傷害算進額外傷害那一桶。第 8 階只有靈魂解放者／日月劍可用。
                            </div>

                            <template v-if="settings.oghamEnabled">
                                <div class="field-section-label">歐甘詞條效益（在目前設定再加 1 級／滿級，相當多少面板大傷）</div>
                                <div v-if="!hasAnyUsageCount" class="field-hint">請先在「技能使用次數」分頁設定至少一個技能的使用次數。</div>
                                <div v-else class="equip-table-wrap">
                                    <table class="equip-table">
                                        <thead>
                                            <tr>
                                                <th>詞條</th>
                                                <th v-for="col in OGHAM_SORT_COLUMNS" :key="col.key" :aria-sort="oghamSortKey === col.key ? 'descending' : 'none'">
                                                    <button type="button" class="sort-header" title="點一下由高到低排序，再點一下回復原順序" @click="oghamSortKey = oghamSortKey === col.key ? null : col.key">
                                                        {{ col.label }} {{ oghamSortKey === col.key ? "▼" : "↕" }}
                                                    </button>
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr v-for="row in sortedOghamEfficiencyRows" :key="row.id">
                                                <td class="equip-slot-label">{{ row.label }}{{ row.special ? "（特殊歐甘）" : "" }}</td>
                                                <td>
                                                    {{ row.levelEquivalent === null ? "-" : fmtDecimal(row.levelEquivalent) }}
                                                    <span class="field-hint">（{{ row.levelPercent === null ? "-" : `+${fmtRatio(row.levelPercent)}%` }}）</span>
                                                </td>
                                                <td>
                                                    {{ row.maxEquivalent === null ? "-" : fmtDecimal(row.maxEquivalent) }}
                                                    <span class="field-hint">（{{ row.maxLevel }} 級，{{ row.maxPercent === null ? "-" : `+${fmtRatio(row.maxPercent)}%` }}）</span>
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                                <div class="field-hint">
                                    詞條要裝在歐甘欄位才有效，特殊詞條只有特殊歐甘能選；若已經裝備同一詞條，這裡量的是繼續往上加的邊際效益。
                                </div>
                            </template>

                            <div class="field-section-label">儲存傷害效益（存下目前這份結果，未來「計算裝備提升幅度」會讀取這裡的快照來比較）</div>
                            <div class="field-row">
                                <el-input
                                    v-model="newEfficiencySnapshotName"
                                    placeholder="快照名稱（留空自動命名）"
                                    size="small"
                                    clearable
                                    class="field-select"
                                    @keyup.enter="saveEfficiencySnapshot"
                                />
                                <el-button size="small" type="primary" :disabled="!hasAnyUsageCount" @click="saveEfficiencySnapshot">另存為新快照</el-button>
                            </div>
                            <div v-if="efficiencySnapshots.presets.value.length === 0" class="field-hint">尚無儲存快照。</div>
                            <div v-else class="preset-list">
                                <div v-for="(p, idx) in efficiencySnapshots.presets.value" :key="p.timestamp" class="preset-item">
                                    <el-input :model-value="p.name" size="small" class="preset-name-input" @change="(v: string) => efficiencySnapshots.rename(idx, v)" />
                                    <span class="preset-date">{{ fmtDate(p.timestamp) }}</span>
                                    <el-button size="small" plain @click="viewingSnapshotTimestamp = viewingSnapshotTimestamp === p.timestamp ? null : p.timestamp">
                                        {{ viewingSnapshotTimestamp === p.timestamp ? "收合" : "檢視" }}
                                    </el-button>
                                    <el-button size="small" type="danger" plain @click="efficiencySnapshots.remove(idx)">✕</el-button>
                                </div>
                            </div>
                            <div class="equip-table-wrap" v-if="viewingSnapshot">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>屬性</th>
                                            <th>單位</th>
                                            <th>等同大傷</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="item in viewingSnapshot.data" :key="item.id">
                                            <td class="equip-slot-label">{{ item.label }}</td>
                                            <td>{{ item.unit }}</td>
                                            <td>{{ item.equivalentMaxDamage === null ? "-" : fmtDecimal(item.equivalentMaxDamage) }}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            <div class="field-section-label">聖水單格比較（多一格聖水、填滿上限的直接結果，已含暴擊期望值）</div>
                            <div class="field-hint">HP／防禦的聖水加乘只會算進高潔誓約，其他疊加方式未計入，建議自行填寫面板。</div>
                            <div v-if="!hasAnyUsageCount" class="field-hint">請先在「技能使用次數」分頁設定至少一個技能的使用次數。</div>
                            <div class="equip-table-wrap" v-else>
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>聖水能力</th>
                                            <th>數值</th>
                                            <th>總輸出增加</th>
                                            <th>增幅</th>
                                            <th>等同大傷</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="item in holyWaterComparison" :key="item.id" :class="{ 'comparison-best': item.id === bestHolyWaterId }">
                                            <td class="equip-slot-label">{{ item.label }}</td>
                                            <td>{{ item.valueText }}</td>
                                            <td>{{ fmtInt(item.deltaOutput) }}</td>
                                            <td>{{ item.deltaPercent === null ? "-" : `${fmtDecimal(item.deltaPercent)}%` }}</td>
                                            <td>{{ item.id === "maxDamage" ? "基準" : item.equivalentMaxDamage === null ? "-" : fmtDecimal(item.equivalentMaxDamage) }}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- Debug -->
                    <el-tab-pane label="破防" name="armorbreak">
                        <div class="tab-body">
                            <div class="field-row">
                                <el-checkbox v-model="settings.armorBreak.enabled" />
                                <span class="switch-label">
                                    套用破防結果到傷害計算（物理側：保護減算 ×{{ calcResult.protectionReduction.toFixed(2) }}、所受傷害
                                    +{{ fmtRatio(settings.armorBreak.damageTakenPercent) }}%、暴擊時通用額外傷害 +{{ fmtRatio(settings.armorBreak.critDamagePercent) }}%（非暴擊不套用，銳利目光等）、近戰技能傷害 +{{ fmtRatio(settings.armorBreak.meleePercent) }}%）
                                </span>
                            </div>
                            <div class="field-hint">
                                聖盾騎士傷害全為物理。所受傷害增加（死神烙印、倒吊人、洞察之眼、幸運草等）與近戰技能傷害（憤怒衝擊，需開啟「技能設定」的「近距離額外傷害中」）都由這裡提供，最終增加傷害不再另外設定；追加傷害尚未實作，也未接入。
                            </div>

                            <div class="field-section-label">破防組合（另存目前破防結果，供「裝備比較」任選搭配，例如「日常」／「爆發」）</div>
                            <div class="field-row">
                                <el-input v-model="newArmorBreakPresetName" placeholder="組合名稱（留空自動命名）" size="small" clearable class="field-select" @keyup.enter="saveArmorBreakPreset" />
                                <el-button size="small" type="primary" @click="saveArmorBreakPreset">另存為新組合</el-button>
                            </div>
                            <div v-if="armorBreakPresets.presets.value.length === 0" class="field-hint">尚無儲存組合。</div>
                            <div v-else class="preset-list">
                                <div v-for="(p, idx) in armorBreakPresets.presets.value" :key="p.timestamp" class="preset-item">
                                    <el-input :model-value="p.name" size="small" class="preset-name-input" @change="(v: string) => armorBreakPresets.rename(idx, v)" />
                                    <el-button size="small" @click="onArmorBreakResult(p.data)">套用</el-button>
                                    <el-button size="small" type="danger" plain @click="armorBreakPresets.remove(idx)">✕</el-button>
                                </div>
                            </div>
                        </div>
                        <div class="pb-embed">
                            <ProtectionBreakPanel single :pierce="effectiveSharpLevel" @result="onArmorBreakResult" />
                        </div>
                    </el-tab-pane>
                </el-tabs>

                <el-card class="preset-card debug-card">
                    <div class="preset-head" :class="{ open: showDebugPanel }" @click="showDebugPanel = !showDebugPanel">
                        <span class="preset-head-title">🐞 Debug</span>
                        <span class="preset-head-chevron" :style="{ transform: showDebugPanel ? 'rotate(180deg)' : 'rotate(0deg)' }">▼</span>
                    </div>
                    <template v-if="showDebugPanel">
                        <div class="tab-body">
                            <div class="field-row">
                                <el-button size="small" type="primary" plain @click="downloadDebugData">下載完整 Debug 資料（settings + calcResult）</el-button>
                            </div>
                            <div class="field-section-label">
                                settings（原始輸入值，會自動存檔的那份）
                                <el-button size="small" text @click="copyDebugBlock('settings')">{{ copiedBlock === "settings" ? "已複製" : "複製" }}</el-button>
                            </div>
                            <pre class="debug-dump">{{ JSON.stringify(settings, null, 2) }}</pre>
                            <div class="field-section-label">
                                calcResult（依 settings 算出來的衍生數值）
                                <el-button size="small" text @click="copyDebugBlock('calcResult')">{{ copiedBlock === "calcResult" ? "已複製" : "複製" }}</el-button>
                            </div>
                            <pre class="debug-dump">{{ JSON.stringify(calcResult, null, 2) }}</pre>
                        </div>
                    </template>
                </el-card>
            </div>

            <!-- ════════ 右側 — 最終面板 ════════ -->
            <div class="dashboard-panel">
                <div class="result-card grade-inspiring">
                    <div class="result-card-header">
                        <span class="grade-name">最終面板</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            乾淨最大傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.cleanMaxDamage }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtInt(calcResult.cleanMaxDamage) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            髒髒總和
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.dirtyMaxDamageTotal }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtInt(calcResult.dirtyMaxDamageTotal) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            常數攻擊力
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.constantAttackPower }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtInt(calcResult.constantAttackPower) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            最終最大傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.finalMaxDamage }}
                            </el-popover>
                        </span>
                        <span class="result-value">{{ fmtInt(calcResult.finalMaxDamageGameValue) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            最大生命值
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.maxHp }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtStat(finalStats.maxHp) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            防禦
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.defense }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtStat(finalStats.defense) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            保護
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.protection }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtStat(finalStats.protection) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            魔法防禦
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.magicDefense }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtStat(finalStats.magicDefense) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            魔法保護
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.magicProtection }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtStat(finalStats.magicProtection) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            加護力
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                <div class="detail-breakdown">
                                    <div v-for="p in defensePowerParts" :key="p.label" class="detail-breakdown-row">
                                        <span>{{ p.label }}</span>
                                        <span>{{ fmtDecimal(p.value) }}</span>
                                    </div>
                                    <div class="detail-breakdown-row detail-breakdown-total">
                                        <span>加護力</span>
                                        <span>{{ fmtDecimal(finalStats.defensePower) }}</span>
                                    </div>
                                </div>
                                {{ RESULT_DETAILS.defensePower }}
                            </el-popover>
                        </span>
                        <span class="result-value">{{ fmtInt(finalStats.defensePower) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            盾牌減傷率
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.shieldDamageReduction }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtPercent(finalStats.shieldDamageReduction) }}</span>
                    </div>
                    <div class="result-group-label">暴擊／額外傷害／增傷倍率</div>
                    <div class="result-row">
                        <span class="result-label">
                            暴擊率
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.criticalRatePercent }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtRatio(calcResult.criticalRatePercent) }}%</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            暴擊傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.criticalDamagePercent }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtRatio(calcResult.criticalDamagePercent) }}%</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            暴擊傷害期望值
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.criticalDamageExpected }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtRatio(calcResult.criticalDamageExpected) }}%</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            武器額外傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.weaponExtraDamagePercent }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">+{{ fmtRatio(calcResult.weaponExtraDamagePercent) }}%</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            通用額外傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.generalExtraDamageMultiplier }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.generalExtraDamageMultiplier) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            秘法額外傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.arcaneExtraDamagePercent }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">+{{ fmtRatio(calcResult.arcaneExtraDamagePercent) }}%</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            保護減算
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.protectionReduction }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.protectionReduction) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            才能增加傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.talentIncreaseDamageMultiplier }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.talentIncreaseDamageMultiplier) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            最終增加傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.finalIncreaseDamageMultiplier }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.finalIncreaseDamageMultiplier) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            省察的痕跡（只乘秘法技能）
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.reflectionTraceMultiplier }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.arcaneFinalIncreaseDamageMultiplier / calcResult.finalIncreaseDamageMultiplier) }}</span>
                    </div>
                    <div class="result-group-label">才能技能能力值（風車/突擊餵進秘法技能公式，重擊僅供參考）</div>
                    <div class="result-row">
                        <span class="result-label">
                            風車傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.windmillDamage }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtInt(abilities.windmillDamage) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            突擊傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.chargeDamage }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtInt(abilities.chargeDamage) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            重擊傷害
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.smashDamage }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtInt(abilities.smashDamage) }}</span>
                    </div>
                    <div class="result-group-label">發動中的套裝效果</div>
                    <div class="result-row" v-if="activeSetEffectLabels.length === 0">
                        <span class="result-label">無</span>
                    </div>
                    <div class="result-row" v-for="label in activeSetEffectLabels" :key="label">
                        <span class="result-label">{{ label }}</span>
                    </div>
                    <div class="result-group-label">總輸出（見「技能使用次數」分頁）</div>
                    <div class="result-row">
                        <span class="result-label">
                            總輸出
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.totalOutput }}
                            </el-popover>
                        </span>
                        <span class="result-value">{{ fmtInt(totalOutput) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            標準戰鬥力
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon"><InfoFilled /></el-icon></template>
                                固定用「打王」範本的技能次數計算總輸出，不受你自己填的次數影響，可以直接和不同配置、不同人的結果比較強度。
                            </el-popover>
                        </span>
                        <span class="result-value">{{ fmtInt(standardPower) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">標準戰鬥力（含戰場上的狂吼）</span>
                        <span class="result-value sub">{{ fmtInt(standardPowerBattleCry) }}</span>
                    </div>
                    <template v-if="targetSummary">
                        <div class="result-group-label">目標狀態（破防）</div>
                        <div class="result-row">
                            <span class="result-label">最終有效銳利等級</span>
                            <span class="result-value sub">{{ targetSummary.effectiveSharp }}</span>
                        </div>
                        <div class="result-row">
                            <span class="result-label">最終目標減傷</span>
                            <span class="result-value sub">{{ fmtDecimal(targetSummary.reductionPercent) }}%</span>
                        </div>
                        <div class="result-row">
                            <span class="result-label">目標受擊增傷</span>
                            <span class="result-value sub">+{{ fmtDecimal(targetSummary.damageTakenPercent) }}%</span>
                        </div>
                    </template>
                </div>

                <div class="util-copyrights">
                    重擊/風車/突擊/猛擊（才能技能）已套用完整的攻擊力/暴擊傷害/額外傷害公式。7 個秘法技能也都已正式套用秘法技能公式：盾崩強襲/審判重擊/光輝斷罪借用風車傷害、盾擊衝鋒借用突擊傷害當「採計的才能技能目標傷害」，聖域展開/零秒嘲諷/犧牲懲戒則是純秘法技能（不借用任何才能技能）。
                </div>
            </div>
        </div>

        <!-- ════════ 技能傷害 ════════ -->
        <div class="skill-section">
            <div class="skill-section-header">
                <h2 class="skill-section-title">技能傷害</h2>
                <el-radio-group v-model="critDisplayMode" size="small">
                    <el-radio-button value="noCrit">沒暴擊</el-radio-button>
                    <el-radio-button value="crit">暴擊</el-radio-button>
                    <el-radio-button value="expected">期望值</el-radio-button>
                </el-radio-group>
            </div>
            <div class="skill-section-filters">
                <el-checkbox v-model="showTalentCards">顯示才能技能</el-checkbox>
                <el-checkbox v-model="showArcaneCards">顯示秘法技能</el-checkbox>
                <el-checkbox v-model="applyComboCard">套用連續技卡片（才能技能）</el-checkbox>
            </div>
            <div class="field-hint skill-section-hint">
                只影響這裡的卡片顯示；其餘分頁（技能使用次數／裝備比較／傷害效益／總輸出）固定用期望值計算，不受此切換影響。
            </div>
            <div v-if="showArcaneCards && arcaneCards.length" class="skill-grid">
                <div v-for="skill in arcaneCards" :key="skill.skillId" class="skill-card" :class="{ 'skill-card-locked': skill.locked }">
                    <div class="skill-card-header">
                        <span class="skill-name">
                            <img width="24" height="24" :src="getSkillIcon(skillImageId(skill.skillId))" :alt="skill.name" />
                            {{ skill.name }}
                        </span>
                        <span class="skill-damage">{{ fmtInt(skill.finalDamage) }}</span>
                    </div>
                    <div v-if="skill.locked" class="locked-badge">🔒 {{ skill.lockedReason }}</div>

                    <div class="skill-terms">
                        <div v-for="term in skill.terms" :key="term.label" class="term-row">
                            <span class="term-label">{{ term.label }}</span>
                            <span class="term-ratio">{{ fmtRatio(term.ratioPercent) }}%</span>
                            <span class="term-value">{{ fmtInt(term.amount) }}</span>
                        </div>
                    </div>

                    <div v-if="skill.passiveLabel" class="skill-passive">職業被動：{{ skill.passiveLabel }}</div>

                    <table v-if="skill.stages" class="stage-table">
                        <thead>
                            <tr>
                                <th>階段</th>
                                <th>傷害</th>
                                <th>犧牲</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="s in skill.stages" :key="s.stage" :class="{ 'stage-current': s.stage === settings.radiantJudgementStage }">
                                <td>{{ s.stage }}</td>
                                <td>{{ fmtInt(s.finalDamage) }}</td>
                                <td>{{ s.sacrificeGain ? `+${s.sacrificeGain}` : "-" }}</td>
                            </tr>
                        </tbody>
                    </table>

                    <div v-if="skill.totalOverDuration" class="skill-extra">15 秒總傷害：{{ fmtInt(skill.totalOverDuration) }}</div>

                    <div class="skill-footer">
                        <span class="skill-sacrifice" v-if="skill.sacrificeNote">{{ skill.sacrificeNote }}</span>
                        <span class="skill-sacrifice" v-else-if="skill.sacrificeGain">犧牲獲取：+{{ skill.sacrificeGain }}</span>
                        <span class="skill-cd">{{ skill.cooldownText }}</span>
                    </div>
                </div>
            </div>
            <div v-if="showTalentCards && (talentCards.length || chargeCard)" class="skill-grid">
                <div v-for="card in talentCards" :key="card.skill.skillId" class="skill-card">
                    <div class="skill-card-header">
                        <span class="skill-name">
                            <img width="24" height="24" :src="getSkillIcon(skillImageId(card.skill.skillId))" :alt="card.skill.name" />
                            {{ card.skill.name }}
                        </span>
                        <span class="skill-damage">{{ fmtInt(card.skill.finalDamage) }}</span>
                    </div>
                    <template v-if="applyComboCard">
                    <div class="field-hint">
                        連擊卡：使用 {{ card.usageCount }} 次{{ card.usageCount === 0 ? "（未填，以 6 連平均預覽）" : "" }}，依 1→6 循環分配，平均 +{{ fmtRatio(card.averagePercent) }}%
                    </div>
                    <div class="field-hint">
                        倍率 {{ fmtRatio(card.noCardRatioPercent) }}% → {{ fmtRatio(card.skill.terms[0]?.ratioPercent ?? 0) }}%｜無卡片傷害：{{ fmtInt(card.noCardDamage) }}
                    </div>
                    </template>
                    <div v-else class="field-hint">未套用連續技卡片（卡片傷害為無卡片的基礎值）</div>

                    <div class="skill-terms">
                        <div v-for="term in card.skill.terms" :key="term.label" class="term-row">
                            <span class="term-label">{{ term.label }}</span>
                            <span class="term-ratio">{{ fmtRatio(term.ratioPercent) }}%</span>
                            <span class="term-value">{{ fmtInt(term.amount) }}</span>
                        </div>
                    </div>

                    <button
                        type="button"
                        class="combo-toggle"
                        :aria-expanded="expandedTalentIds.includes(card.skill.skillId)"
                        @click="toggleTalentExpanded(card.skill.skillId)"
                    >
                        {{ expandedTalentIds.includes(card.skill.skillId) ? "▼" : "▶" }} 連擊 1~6 各位置傷害
                    </button>
                    <table v-if="expandedTalentIds.includes(card.skill.skillId)" class="stage-table">
                        <thead>
                            <tr>
                                <th>連擊</th>
                                <th>增傷</th>
                                <th>傷害</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(pos, i) in card.positions" :key="i">
                                <td>{{ i + 1 }}</td>
                                <td>+{{ pos.bonus }}%</td>
                                <td>{{ fmtInt(pos.damage) }}</td>
                            </tr>
                        </tbody>
                    </table>

                    <div class="skill-footer">
                        <span class="skill-cd">{{ card.skill.cooldownText }}</span>
                    </div>
                </div>
                <div v-if="chargeCard" class="skill-card">
                    <div class="skill-card-header">
                        <span class="skill-name">
                            <img width="24" height="24" :src="getSkillIcon(20011)" alt="突擊" />
                            {{ chargeCard.name }}
                        </span>
                        <span class="skill-damage">{{ fmtInt(chargeCard.finalDamage) }}</span>
                    </div>
                    <div class="skill-terms">
                        <div v-for="term in chargeCard.terms" :key="term.label" class="term-row">
                            <span class="term-label">{{ term.label }}</span>
                            <span class="term-ratio">{{ fmtRatio(term.ratioPercent) }}%</span>
                            <span class="term-value">{{ fmtInt(term.amount) }}</span>
                        </div>
                    </div>
                    <div class="skill-footer">
                        <span class="skill-cd">CD 10 秒（細工每級 −0.25 秒）</span>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.sk-calc {
    min-height: 100vh;
    padding: 1.5rem;
    box-sizing: border-box;
}

.page-title {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    font-size: 1.8rem;
}
.page-subtitle {
    font-size: 1rem;
    color: var(--color-text-muted, #6b7280);
    font-weight: 400;
}
.quick-start-list {
    margin: 0.25rem 0 0.6rem;
    padding-left: 1.2rem;
    line-height: 1.7;
}
.setting-tabs :deep(.el-tabs__item) {
    padding: 0 10px;
}
.combo-best {
    color: var(--color-accent-hover, #fcd34d);
}
.verify-alert {
    max-width: 1280px;
    margin: 0 auto 1.5rem;
}

.sim-layout {
    display: grid;
    grid-template-columns: 1fr 280px;
    gap: 1.5rem;
    max-width: 1280px;
    margin: 0 auto;
    align-items: flex-start;
}

.form-panel {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
}

.quick-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}
.ogham-slot {
    margin-bottom: 0.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--color-border-primary, #374151);
    border-radius: 8px;
}
.ogham-synergy-text {
    white-space: pre-line;
    margin: 0.25rem 0 0.75rem;
    font-size: 0.8rem;
    color: var(--color-text-muted, #9ca3af);
}

/* ── 紀錄保存 / 讀取 ── */
.preset-card {
    background: var(--color-bg-secondary, #1f2937);
    border: 1px solid var(--color-border-primary, #374151);
    border-radius: 12px;
}
.preset-card :deep(.el-card__body) {
    padding: 0.85rem 1rem;
}
.preset-head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
    user-select: none;
}
.preset-head.open {
    margin-bottom: 0.75rem;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid var(--color-border-primary, #374151);
}
.preset-head-title {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--color-text-secondary, #d1d5db);
}
.preset-head-count {
    font-size: 0.72rem;
    color: var(--color-text-disabled, #6b7280);
}
.preset-loaded {
    font-size: 0.72rem;
    color: var(--color-accent-hover, #fcd34d);
}
.preset-item-loaded {
    outline: 1px solid var(--color-accent-hover, #fcd34d);
}
.preset-head-chevron {
    margin-left: auto;
    font-size: 0.8rem;
    color: var(--color-text-muted, #9ca3af);
    transition: transform 0.2s ease;
}
.preset-save-row {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
}
.preset-empty {
    font-size: 0.78rem;
    color: var(--color-text-disabled, #6b7280);
    padding: 0.4rem 0;
}
.preset-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}
.preset-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    background: rgba(0, 0, 0, 0.25);
    border-radius: 8px;
    padding: 0.35rem 0.6rem;
}
.preset-name-input {
    flex: 1;
    min-width: 80px;
}
.preset-date {
    font-size: 0.7rem;
    color: var(--color-text-disabled, #6b7280);
    white-space: nowrap;
    flex-shrink: 0;
}

/* ── 設定分頁 ── */
.setting-tabs {
    border-radius: 12px;
    overflow: hidden;
}
.tab-body {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding-top: 0.25rem;
}

.field-section-label {
    margin: 0.5rem 0 0.1rem;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--color-accent-hover, #fcd34d);
    border-bottom: 1px dashed rgba(255, 255, 255, 0.12);
    padding-bottom: 0.2rem;
}
.field-section-label:first-child {
    margin-top: 0;
}

.field-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
}
.field-select {
    width: 220px;
    max-width: 100%;
    flex-shrink: 0;
}
.field-select-sm {
    width: 120px;
    max-width: 100%;
    flex-shrink: 0;
}
.field-label {
    font-size: 0.83rem;
    color: var(--color-text-secondary, #d1d5db);
    width: 140px;
    flex-shrink: 0;
    line-height: 1.3;
}
.switch-label {
    font-size: 0.83rem;
    color: var(--color-text-secondary, #d1d5db);
}
.sort-header {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
}
.ogham-loadout {
    font-size: 0.8rem;
    color: var(--color-text-secondary, #d1d5db);
    border-left: 3px solid var(--color-border-primary, #374151);
    padding-left: 0.5rem;
}
.oath-preview {
    flex-basis: 100%;
    margin-top: -0.4rem;
    padding-left: calc(140px + 0.6rem);
    font-size: 0.75rem;
    color: var(--color-text-muted, #9ca3af);
}
.field-hint {
    font-size: 0.72rem;
    color: var(--color-text-disabled, #6b7280);
    flex-basis: 100%;
}
.debug-dump {
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid var(--color-border-primary, #374151);
    border-radius: 8px;
    padding: 0.75rem;
    font-size: 0.7rem;
    line-height: 1.5;
    color: var(--color-text-secondary, #d1d5db);
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 480px;
    overflow-y: auto;
}

/* ── 小表格（裝備欄位/聖水/細工共用） ── */
.equip-table-wrap {
    overflow-x: auto;
}
.equip-table {
    border-collapse: collapse;
    width: 100%;
    font-size: 0.78rem;
}
.equip-table th,
.equip-table td {
    padding: 0.3rem 0.35rem;
    border-bottom: 1px solid var(--color-border-primary, #374151);
    text-align: left;
    white-space: nowrap;
}
.equip-table thead th {
    color: var(--color-text-muted, #9ca3af);
    font-weight: 600;
}
.equip-slot-label {
    color: var(--color-text-secondary, #d1d5db);
    font-weight: 600;
}
.efficiency-group-row td {
    padding-top: 0.7rem;
    color: var(--color-accent-hover, #fcd34d);
    font-weight: 600;
    font-size: 0.78rem;
    border-bottom: 1px dashed rgba(255, 255, 255, 0.12);
}
/* 嵌入的破防面板：套用本頁的卡片／標題／表格樣式（面板本身維持獨立頁面的樣式） */
.pb-embed :deep(.pb-panel) {
    font-size: 0.8rem;
}
.pb-embed :deep(.pb-panel .el-card) {
    background: var(--color-bg-secondary, #1f2937) !important;
    border: 1px solid var(--color-border-primary, #374151) !important;
    border-radius: 8px !important;
    box-shadow: none !important;
    padding: 0 !important;
    margin-bottom: 0.75rem !important;
}
.pb-embed :deep(.pb-panel .el-card__body) {
    padding: 0.6rem 0.75rem;
}
.pb-embed :deep(.pb-panel h2) {
    font-size: 0.85rem;
    color: var(--color-accent-hover, #fcd34d);
}
.pb-embed :deep(.pb-panel .cfg-grid) {
    grid-template-columns: 1fr !important;
}
.pb-embed :deep(.pb-panel .cmp-table) {
    font-size: 0.78rem;
}
.skill-icon-inline {
    display: inline-block;
    vertical-align: middle;
    margin-right: 0.3rem;
    border-radius: 4px;
}
.equip-input {
    width: 90px;
}
.equip-input :deep(.el-input__inner) {
    text-align: left;
}
.holy-water-select {
    width: 190px;
}
.reforge-level-select {
    width: 110px;
}
.equip-na-cell {
    text-align: center;
    color: var(--color-text-disabled, #6b7280);
}
.comparison-best {
    background: rgba(251, 191, 36, 0.12);
    color: var(--color-accent-hover, #fcd34d);
    font-weight: 700;
}

/* ── 鐵壁猛擊 HIT 計算 ── */
.iron-wall-preview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
    padding: 0.5rem 0.75rem;
    background: rgba(255, 255, 255, 0.04);
    border: 1px dashed rgba(255, 255, 255, 0.12);
    border-radius: 8px;
    font-size: 0.8rem;
    color: var(--color-text-secondary, #d1d5db);
}

/* ── 右側最終面板 ── */
.dashboard-panel {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    position: sticky;
    top: 1rem;
}
.result-card {
    background: var(--color-bg-secondary, #1f2937);
    border-radius: 12px;
    padding: 1.1rem 1.25rem;
    border: 1px solid var(--color-border-primary, #374151);
}
.grade-inspiring {
    border-color: var(--color-accent-primary, #fbbf24);
}
.result-card-header {
    margin-bottom: 0.6rem;
    padding-bottom: 0.4rem;
    border-bottom: 1px solid var(--color-border-primary, #374151);
}
.grade-name {
    font-size: 1rem;
    font-weight: 700;
    color: var(--color-text-primary, #f9fafb);
}
.grade-inspiring .grade-name {
    color: var(--color-accent-hover, #fcd34d);
}
.result-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 0.2rem 0;
    gap: 0.5rem;
}
.result-label {
    display: inline-flex;
    align-items: center;
    font-size: 0.85rem;
    color: var(--color-text-muted, #9ca3af);
}
.info-icon {
    margin-left: 0.3rem;
    font-size: 0.78rem;
    color: var(--color-text-disabled, #6b7280);
    cursor: pointer;
    flex-shrink: 0;
}
.info-icon:hover {
    color: var(--color-accent-hover, #fcd34d);
}
.result-value {
    font-size: 1.35rem;
    font-weight: 700;
    font-family: var(--font-family-mono, monospace);
    color: var(--color-text-primary, #f9fafb);
    white-space: nowrap;
}
.result-value.sub {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--color-text-secondary, #9ca3af);
}
.result-group-label {
    margin-top: 0.5rem;
    padding-top: 0.5rem;
    border-top: 1px dashed var(--color-border-primary, #374151);
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--color-text-disabled, #6b7280);
}

.util-copyrights {
    font-size: 0.72rem;
    color: var(--color-text-disabled, #6b7280);
    line-height: 1.6;
}

/* ── 技能傷害 ── */
.skill-section {
    max-width: 1280px;
    margin: 1.5rem auto 0;
}
.skill-section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.4rem;
}
.skill-section-title {
    font-size: 1.2rem;
    margin: 0;
    color: var(--color-text-primary, #f9fafb);
}
.skill-section-hint {
    margin-bottom: 0.75rem;
}
.skill-section-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1.25rem;
    margin-bottom: 0.5rem;
}
.skill-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 1rem;
    margin-bottom: 1rem;
}
.combo-toggle {
    align-self: flex-start;
    background: none;
    border: none;
    padding: 0.1rem 0;
    cursor: pointer;
    font-size: 0.8rem;
    color: var(--color-accent-hover, #fcd34d);
}
.combo-toggle:focus-visible {
    outline: 2px solid var(--color-accent-hover, #fcd34d);
    outline-offset: 2px;
}
.skill-card {
    background: var(--color-bg-secondary, #1f2937);
    border: 1px solid var(--color-border-primary, #374151);
    border-radius: 12px;
    padding: 1rem 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}
.skill-card-locked {
    opacity: 0.75;
}
.skill-card-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    padding-bottom: 0.4rem;
    border-bottom: 1px solid var(--color-border-primary, #374151);
}
.skill-name {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--color-text-primary, #f9fafb);
}
.skill-name img {
    border-radius: 4px;
    flex-shrink: 0;
}
.skill-damage {
    font-size: 1.3rem;
    font-weight: 700;
    font-family: var(--font-family-mono, monospace);
    color: var(--color-accent-hover, #fcd34d);
    white-space: nowrap;
}
.locked-badge {
    font-size: 0.74rem;
    color: #f87171;
}
.skill-terms {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
}
.term-row {
    display: grid;
    grid-template-columns: 1fr 3.5rem 5rem;
    gap: 0.4rem;
    font-size: 0.78rem;
    color: var(--color-text-muted, #9ca3af);
}
.term-ratio {
    text-align: right;
    color: var(--color-text-disabled, #6b7280);
}
.term-value {
    text-align: right;
    font-family: var(--font-family-mono, monospace);
    color: var(--color-text-secondary, #d1d5db);
}
.skill-passive {
    font-size: 0.76rem;
    color: #7dd3fc;
}
.skill-extra {
    font-size: 0.76rem;
    color: var(--color-text-secondary, #d1d5db);
}
.stage-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.76rem;
}
.stage-table th,
.stage-table td {
    padding: 0.2rem 0.3rem;
    border-bottom: 1px solid var(--color-border-primary, #374151);
    text-align: left;
}
.stage-current {
    background: rgba(251, 191, 36, 0.1);
}
.skill-footer {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.72rem;
    color: var(--color-text-disabled, #6b7280);
    margin-top: auto;
    padding-top: 0.4rem;
    border-top: 1px dashed rgba(255, 255, 255, 0.12);
}

/* 響應式 */
@media (max-width: 900px) {
    .sim-layout {
        grid-template-columns: 1fr;
    }
    .dashboard-panel {
        position: static;
    }
    .field-label {
        width: 130px;
    }
}
</style>

<style>
/* el-popover 的內容會 teleport 到 body，scoped 樣式碰不到，另外開一個全域區塊 */
.detail-popover {
    font-size: 0.78rem;
    line-height: 1.6;
}
.detail-breakdown {
    margin-bottom: 0.4rem;
    padding-bottom: 0.3rem;
    border-bottom: 1px dashed rgba(255, 255, 255, 0.2);
}
.detail-breakdown-row {
    display: flex;
    justify-content: space-between;
    gap: 0.6rem;
}
.detail-breakdown-total {
    margin-top: 0.2rem;
    font-weight: 700;
}
</style>
