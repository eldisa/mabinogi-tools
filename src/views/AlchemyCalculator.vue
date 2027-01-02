<script setup lang="ts">
import { reactive, ref, computed, watch } from "vue";
import {
    ELEMENTS,
    ELEMENT_LABELS,
    MASTERY_REFORGE_STEP,
    MASTERY_REFORGE_MAX,
    CYLINDER_OPTIONS,
    REFORGE_FIELDS,
    OGHAM_OPTIONS,
    oghamSpecialLimit,
    oghamOptionValue,
    normalizeOghamSlots,
    calculateOghamTotals,
    calculateOghamEfficiency,
    MAGIC_CIRCLE_FIELDS,
    MAGIC_CIRCLE_MAX_LEVEL,
    OGHAM_COMBOS,
    OGHAM_COMBO_LEVELS,
    chemicalBlazeBonus,
    SPIRAL_CONDENSE_MAX_IMPACTS,
    spiralCondenseMultiplier,
    COMBO_CARD_SKILLS,
    COMBO_META,
    COMBO_MAX_CRYSTALS,
    RELIC_MAX_LEVEL,
    RELIC_DESC,
    HAMSTER_ALCH_DAMAGE,
    SECONDARY_TITLE_OPTIONS,
    calculateTalentExtraPercent,
    calculateArcaneExtraPercent,
    NIGHTMARE_RATIOS,
    CHEMICAL_FOLLOW_UP_AVG_RATIO,
    SKILL_META,
    createDefaultSettings,
    ALCHEMY_EVENT_BUFF_STATS,
    ALCHEMY_TRADEOFF,
    alchemyPierceLevel,
    mergeSettings,
    calculateAlchemy,
    calculateTotalOutput,
    flamerHits,
    calculateCatalyst,
    calculateAlchDamage,
    type ArcaneId,
    type OghamOptionId,
    type OghamSlot,
    type AlchemySettings,
    DARK_CONDENSATION_MAX_LEVEL,
    DARK_CONDENSATION_PER_LEVEL,
    WEAPON_EXTRA_OPTIONS,
    calculatePresetOutput,
    calculateEfficiency,
    USAGE_SAMPLES,
} from "../data/alchemyCalculator";
import CalcDisclaimer from "../components/CalcDisclaimer.vue";
import ProtectionBreakPanel from "../components/ProtectionBreakPanel.vue";
import ComboCardFields from "../components/ComboCardFields.vue";
import { useArmorBreakResult } from "../composables/useArmorBreakResult";
import { readJson, useAutosave, useDisplayPrefs } from "../composables/useCalculatorStorage";
import { useCalculatorPresets, useSetupCompare } from "../composables/useNamedPresets";
import PresetPanel from "../components/PresetPanel.vue";
import CombatBonusFields from "../components/CombatBonusFields.vue";
import EventBuffList from "../components/EventBuffList.vue";
import InfoTip from "../components/InfoTip.vue";
import ResultRow from "../components/ResultRow.vue";
import SkillDamageCards from "../components/SkillDamageCards.vue";
import AttackBuffFields from "../components/AttackBuffFields.vue";
import SpecialReformFields from "../components/SpecialReformFields.vue";
import UsageSamples from "../components/UsageSamples.vue";
import PresetGroup from "../components/PresetGroup.vue";
import SetupPicks from "../components/SetupPicks.vue";
import { buildResultSummary } from "../utils/resultSummary";
import { copyText } from "../utils/clipboard";
import ShareSettings from "../components/ShareSettings.vue";
import EfficiencyTable from "../components/EfficiencyTable.vue";
import HolyWaterCompare from "../components/HolyWaterCompare.vue";
import SetupCompareTable from "../components/SetupCompareTable.vue";
import SkillUsageTable from "../components/SkillUsageTable.vue";
import { fmtGain, fmtInt, fmtMultiplier, fmtPct, fmtRatio } from "../utils/calcFormat";
import SetCompareChart from "../components/SetCompareChart.vue";
import StatTradeoffChart from "../components/StatTradeoffChart.vue";

const settings = reactive<AlchemySettings>(createDefaultSettings());
const ARCANE_IDS: ArcaneId[] = ["spiral", "chemical", "nightmare"];
const ARCANE_LABELS: Record<ArcaneId, string> = { spiral: "地裂螺旋", chemical: "化學狂歡", nightmare: "召喚噩夢" };
const RELIC_NOTES: Record<ArcaneId, string> = {
    spiral: "秘法部分 ×(1 + 2%／級)，10 級 ×1.2（說明 200% ÷ 10）",
    chemical: "秘法部分 ×(1 + 3%／級)，10 級 ×1.3（說明 300% ÷ 10），第一次與後續爆炸相同",
    nightmare: "4 能量額外傷害值倍率 +5%／級，10 級 480% → 530%",
};

const TAB_NAMES = ["attack", "reforge", "critextra", "skill", "ogham", "armorbreak", "usage", "compare", "efficiency"];
// 火焰噴射卡片：顯示整段或單下（整段 ÷ 段數）
const flamerSingle = ref(false);
const { activeTab, critDisplayMode } = useDisplayPrefs("alchemy_calc_display_v1", TAB_NAMES, { flamerSingle });

// ── 歐甘（符文版本） ──
const oghamSpecialCount = computed(() => settings.oghamSlots.filter((x) => x.type === "special").length);
/** 這一列可選的詞條：普通符文不能選特殊詞條，同一顆不可重複 */
const oghamChoices = (slot: OghamSlot, row: number) => OGHAM_OPTIONS.filter((o) => (slot.type === "special" || !o.special) && !slot.options.some((x, i) => i !== row && x.id === o.id));
const oghamMaxLevel = (id: OghamOptionId | "none") => OGHAM_OPTIONS.find((o) => o.id === id)?.maxLevel ?? 1;
/** 改符文種類或組合後，套用特殊符文上限並清掉不合規的詞條 */
const fixOghamSlots = (keep = -1) => (settings.oghamSlots = normalizeOghamSlots(settings.oghamSlots, settings.oghamCombo.id, keep));
const oghamLoadoutText = computed(() => {
    if (!settings.oghamEnabled) return "未啟用（勾選分頁上方的「符文版本」才會計算）";
    const combo = OGHAM_COMBOS.find((o) => o.id === settings.oghamCombo.id)!;
    const totals = calculateOghamTotals(settings);
    const lines = OGHAM_OPTIONS.filter((o) => totals[o.id]).map((o) => `${SKILL_META.find((m) => m.id === o.id)!.label.split("（")[0]} +${fmtRatio(totals[o.id])}%`);
    return `${combo.id === "none" ? "無組合" : `${combo.label}（${settings.oghamCombo.level} 級）`}｜${lines.join("、") || "未選詞條"}`;
});
/** 技能卡片的符文標示：組合、自己的詞條、秘法借用的才能技能詞條 */
const OGHAM_COMBO_SKILL: Record<string, string> = { condense: "spiral", blaze: "chemical" };
const ARCANE_BORROWS: Record<ArcaneId, OghamOptionId> = { spiral: "waterCannon", chemical: "heatBuster", nightmare: "flamer" };
const skillOghamTags = computed<Record<string, { combo: string; lines: string[] }>>(() => {
    const totals = calculateOghamTotals(settings);
    const { id: comboId, level } = settings.oghamCombo;
    return Object.fromEntries(
        SKILL_META.map(({ id }) => {
            const combo = settings.oghamEnabled && OGHAM_COMBO_SKILL[comboId] === id ? `符文 ${OGHAM_COMBOS.find((o) => o.id === comboId)!.label.split("：")[1]} ${level} 級` : "";
            const own = totals[id] ? `符文詞條 +${fmtRatio(totals[id])}%` : "";
            const borrowed = ARCANE_BORROWS[id as ArcaneId];
            const borrow = borrowed && totals[borrowed] ? `${SKILL_META.find((m) => m.id === borrowed)!.label.split("（")[0]}符文詞條 +${fmtRatio(totals[borrowed])}%` : "";
            return [id, { combo, lines: [own, borrow].filter(Boolean) }];
        }),
    );
});
watch(
    () => settings.oghamEnabled,
    (on) => {
        if (!on && activeTab.value === "ogham") activeTab.value = "attack";
    },
    { immediate: true },
);

// ── 破防：面板發出魔法側結果，存進 settings（跟著存檔走），是否套用由 settings.armorBreak.enabled 決定 ──
const { onArmorBreakResult, applyArmorBreak, reapplyArmorBreak } = useArmorBreakResult(settings);

// ── 計算 ──
const calcResult = computed(() => calculateAlchemy(settings));
const cardSkills = computed(() =>
    calculateAlchemy(settings, critDisplayMode.value).skills.map((sk) =>
        sk.id !== "flamer" ? sk : flamerSingle.value ? { ...sk, label: "火焰噴射（單下）", damage: sk.damage / Math.floor(flamerHits(settings)) } : { ...sk, label: "火焰噴射（整段）" },
    ),
);
const totalOutput = computed(() => calculateTotalOutput(settings));
const catalystPercent = computed(() => (calculateCatalyst(settings, calculateAlchDamage(settings).average) * 100).toFixed(1));
const hasAnyUsage = computed(() => SKILL_META.some((s) => settings.usage[s.id] > 0));


// 武器額外：常見值用下拉選，選「自訂」才顯示輸入框（值不在常見值裡時自動視為自訂）
type WeaponSlot = "weaponMain" | "weaponOff";
const weaponCustom = reactive<Record<WeaponSlot, boolean>>({ weaponMain: false, weaponOff: false });
(["weaponMain", "weaponOff"] as WeaponSlot[]).forEach((k) =>
    watch(
        () => settings.extra[k],
        (v) => (weaponCustom[k] = !WEAPON_EXTRA_OPTIONS.includes(v)),
        { immediate: true },
    ),
);
const weaponSelect = (k: WeaponSlot) => (weaponCustom[k] ? "custom" : settings.extra[k]);
function onWeaponSelect(k: WeaponSlot, v: number | "custom") {
    weaponCustom[k] = v === "custom";
    if (v !== "custom") settings.extra[k] = v;
}

// ═══════════════════════════════════════════════════════
//  儲存 / 讀取（本機）＋ 自動存檔
// ═══════════════════════════════════════════════════════
const AUTOSAVE_KEY = "alchemy_calc_autosave_v2";

function applyLoadedSettings(data: unknown) {
    Object.assign(settings, mergeSettings(data));
    reapplyArmorBreak();
}
const presetStore = useCalculatorPresets<AlchemySettings>("alchemy_calc_presets_v2", "alchemy_calc_presets", settings, applyLoadedSettings);
const { presets, loadedTimestamp } = presetStore;
function importShared(data: unknown) {
    applyLoadedSettings(data);
    loadedTimestamp.value = null;
}
function resetAll() {
    applyLoadedSettings(createDefaultSettings());
    loadedTimestamp.value = null;
}

const autosaved = readJson<unknown>(AUTOSAVE_KEY);
if (autosaved) applyLoadedSettings(autosaved);
useAutosave(AUTOSAVE_KEY, settings);

// ── 裝備比較：最多 3 欄，裝備存檔、技能次數組合、破防組合可分開挑，沒挑的用目前設定 ──
const { usageList, breakList, axes, setups } = useSetupCompare("alchemy", presets, () => ({ settings, usage: settings.usage, armorBreak: settings.armorBreak }));
const comparisonColumns = computed(() =>
    setups.value.map((x) => {
        const { skills, total } = calculatePresetOutput(x.settings, x);
        return { name: x.name, damages: skills.map((x) => x.damage), total: total || null };
    }),
);

/** 貼到 Discord 的結果摘要 */
function copySummary() {
    const c = calcResult.value;
    const text = buildResultSummary({
        title: "鍊金術傷害計算器",
        stats: [
            `鍊金術傷害（4 屬性平均）：${fmtInt(c.alch.average)}　暴擊率：${fmtRatio(c.critRatePercent)}%　暴擊傷害：${fmtRatio(c.critDamagePercent)}%`,
            `才能技能額外：${fmtMultiplier(c.talentExtra)}　秘法技能額外：${fmtMultiplier(c.arcaneExtra)}　獨立加成：${fmtMultiplier(c.independent)}`,
            `總輸出：${hasAnyUsage.value ? fmtInt(totalOutput.value) : "未填技能使用次數"}`,
        ],
        skills: c.skills.map((x) => {
            const count = settings.usage[x.id] ?? 0;
            return { label: x.label, count, subtotal: x.damage * count };
        }),
        efficiency: hasAnyUsage.value ? calculateEfficiency(settings) : [],
    });
    copyText(text, "已複製結果摘要");
}

// ── 傷害效益 ──
const efficiencyRows = computed(() => (hasAnyUsage.value ? calculateEfficiency(settings) : []));
const OGHAM_SORT_COLUMNS = [
    { key: "levelDelta", alch: "levelAlch", label: "再加 1 級" },
    { key: "maxDelta", alch: "maxAlch", label: "一條滿級" },
] as const;
const oghamSortKey = ref<"levelDelta" | "maxDelta" | null>(null);
const oghamEfficiencyRows = computed(() => {
    const rows = calculateOghamEfficiency(settings);
    const key = oghamSortKey.value;
    return key ? rows.sort((a, b) => b[key] - a[key]) : rows;
});

const RESULT_DETAILS: Record<string, string> = {
    alchDamage: "角色資訊上的鍊金術傷害，加上臨時加成（寵物、辦桌、活動）。秘法部分用四屬性平均計算。",
    masteryZone:
        "精通區 = (1 + (精通效率 10% + 細工) ÷ 2) × 鋼瓶（四屬性 +30% 鋼瓶 ×1.30）；細工說明每級 0.5%（土 0.2%），實際生效一半。火／水、鋼瓶獨立乘算已實測（2026-10-25）。秘法的平均部分不吃精通區。",
    crit: "暴擊 = 本次傷害 + 最大傷害 × (150% + 暴擊傷害加成)，這裡一律以最大傷害計算，所以暴擊時 = 最大傷害 × (250% + 加成)。期望值 = 沒暴擊 + (暴擊 − 沒暴擊) × 暴擊率。",
    talentExtra: "才能技能：(1 + 武器額外) × (1 + 通用額外 + 才能額外)，武器額外 = 主手 + 副手，獨立乘算（2026-10-25 實測，和物理公式一致）。",
    arcaneExtra: "秘法技能：才能部分先 × (1 + 才能額外) × 黑暗聚能，整體再 × (1 + 武器額外) × (1 + 通用額外 + 秘法額外)。秘法部分沒有平均加成。",
    independent: "戰鬥服務 1%（VIP 已包含）、威光 5%、感應藥水 3%、其他獨立加成，各自獨立相乘。",
    totalOutput: "總輸出 = Σ（每個技能單次傷害期望值 × 使用次數），在「技能使用次數」分頁設定。",
};
</script>

<template>
    <div class="alchemy-calc">
        <CalcDisclaimer />
        <h1 class="page-title">
            <span class="text-gradient">鍊金術傷害計算器</span>
            <span class="page-subtitle">鍊金術傷害 → 裝備 → 暴擊增傷 → 技能設定 → 技能傷害拆解</span>
        </h1>

        <div class="sim-layout">
            <!-- ════════ 左側 — 設定 ════════ -->
            <div class="form-panel">
                <PresetPanel :store="presetStore" />

                <div class="quick-actions">
                    <el-checkbox v-model="settings.oghamEnabled">符文版本（顯示歐甘分頁）</el-checkbox>
                    <el-button size="small" plain @click="resetAll">重置設定</el-button>
                    <ShareSettings calc-id="alchemy" :settings="settings" :create-defaults="createDefaultSettings" note="破防組合不會跟著分享，會沿用你目前「破防」分頁的選擇。" @import="importShared" />
                    <el-button size="small" plain @click="copySummary">複製結果摘要</el-button>
                </div>

                <el-tabs v-model="activeTab" type="border-card" class="setting-tabs">
                    <!-- 鍊金術傷害 -->
                    <el-tab-pane label="鍊金術傷害" name="attack">
                        <div class="tab-body">
                            <div class="field-section-label">鍊金術傷害</div>
                            <div v-for="el in ELEMENTS" :key="el" class="field-row">
                                <label class="field-label">{{ ELEMENT_LABELS[el] }}鍊金術傷害</label>
                                <el-input-number v-model="settings.alchDamage[el]" :min="0" :max="99999" :precision="0" size="small" class="field-select" />
                            </div>
                            <div class="field-hint">請填角色資訊上的數值；若已含寵物、辦桌、活動等臨時加成，請勾選下方「面板已計入」。</div>
                            <div class="field-section-label">臨時鍊金術傷害（四屬性同時加）</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.tempAlch.included">面板已計入以下加成</el-checkbox>
                            </div>
                            <div class="field-hint">沒勾：以下加成另外加上。勾選：面板已含以下加成與活動 Buff 的鍊金術傷害，不重複計算；這些加成不吃藥水等係數，會先從面板扣掉再加回，所以仍要照實填。</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.tempAlch.hamster" aria-label="寵物加成 倉鼠" />
                                <span class="switch-label">寵物加成：倉鼠（+{{ HAMSTER_ALCH_DAMAGE }}）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">辦桌</label>
                                <el-input-number v-model="settings.tempAlch.banquet" :min="0" :max="9999" :precision="0" size="small" class="field-select" aria-label="辦桌 鍊金術傷害" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">屬性能量加成（每屬性）</label>
                                <el-input-number v-model="settings.energyBonus" :min="0" :max="999" :precision="0" size="small" class="field-select" aria-label="屬性能量加成（每屬性）" />
                            </div>
                            <div class="field-hint">能力值未到上限時，屬性能量累積到一定程度會提升四屬性（面板請填提升後的數值）。化學狂歡、召喚噩夢消耗能量後才計算傷害，會自動扣掉這個值；能力值已到上限填 0（2026-10-29 實測）。</div>

                            <div class="field-section-label">鍊金術傷害 buff</div>
                            <div class="field-hint">開了以下 buff 時，上方面板請填「沒開這些 buff」的數值，避免重複計算。最終 = ((面板 − 常數) × 係數 + 常數) × (1 + 活潑板% × 係數) × (1 + 狀態支援% × 係數) × (1 + 力量團聚% × 係數)；係數 = 鍊金術傷害增加藥水 1.2 × 屬性共鳴 1.03（沒有的項目當 1）。</div>
                            <AttackBuffFields
                                v-model:potion="settings.attackBuff.potion"
                                v-model:status-support="settings.attackBuff.statusSupport"
                                v-model:strength-gather="settings.attackBuff.strengthGather"
                                v-model:hymn-percent="settings.attackBuff.battlefieldPercent"
                                potion-label="鍊金術傷害增加藥水（係數 ×1.2）"
                                hymn-label="活潑板 鍊金術傷害"
                                :fatal-pierce-active="settings.finalIncreaseDamage.fatalPierceActive"
                            />
                            <div class="field-row">
                                <el-checkbox v-model="settings.resonance" aria-label="屬性共鳴" />
                                <span class="switch-label">屬性共鳴（係數 × 1.03）</span>
                                <InfoTip>和藥水相乘、buff% 也吃；常數不乘；</InfoTip>
                            </div>
                            <div class="field-section-label">常數攻擊力</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackBuff.arcanePassive" aria-label="禁忌煉金士 同步10" />
                                <span class="switch-label">禁忌煉金士 同步10</span>
                                <InfoTip>4 屬性鍊金術傷害 +200</InfoTip>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackBuff.grandmaster" aria-label="一代宗師戰鬥鍊金術師" />
                                <span class="switch-label">一代宗師戰鬥鍊金術師</span>
                                <InfoTip>火 +20、水 +15、風 +30、土 +30</InfoTip>
                            </div>
                            <div class="field-hint">精靈武器 4 屬 +30 跟著「暴擊與額外傷害」分頁的精靈武器勾選。</div>

                            <div class="field-section-label">精通區</div>
                            <div class="field-hint">精通區 = (1 + (精通效率 10% + 細工) ÷ 2) × 鋼瓶，細工實際生效為說明的一半。</div>
                            <div class="field-row">
                                <label class="field-label">鋼瓶分類</label>
                                <el-select v-model="settings.cylinderPercent" size="small" class="field-select-wide" aria-label="鋼瓶分類">
                                    <el-option v-for="o in CYLINDER_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                                </el-select>
                            </div>
                            <div class="field-hint">鋼瓶獨立乘算，只有水炮、火焰噴射、高壓火爆（說明有「使用對應屬性的鋼瓶時增加 30%」）吃；四屬性 +30% 與一般鋼瓶已實測，其他未實測。</div>
                            <div class="field-section-label">活動 Buff</div>
                            <div class="field-hint">每次活動的項目和數值不同，自行新增；有多個選項時可都加進來，用勾選切換比較。同一種能力的多筆相加，不要又算在其他欄位裡。</div>
                            <EventBuffList v-model="settings.eventBuffs" :stats="ALCHEMY_EVENT_BUFF_STATS" />
                        </div>
                    </el-tab-pane>

                    <!-- 裝備 -->
                    <el-tab-pane label="裝備" name="reforge">
                        <div class="tab-body">
                            <div class="field-section-label">武器</div>
                            <div class="field-row">
                                <label class="field-label">主手 額外傷害 %</label>
                                <el-select :model-value="weaponSelect('weaponMain')" size="small" class="field-select-sm" aria-label="主手 額外傷害 %" @update:model-value="(v: number | 'custom') => onWeaponSelect('weaponMain', v)">
                                    <el-option v-for="n in WEAPON_EXTRA_OPTIONS" :key="n" :value="n" :label="`${n}%`" />
                                    <el-option value="custom" label="自訂" />
                                </el-select>
                                <el-input-number v-if="weaponCustom.weaponMain" v-model="settings.extra.weaponMain" :min="0" :max="300" :step="0.1" :precision="1" size="small" class="field-select-sm" aria-label="主手 額外傷害 % 自訂" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">副手 額外傷害 %</label>
                                <el-select :model-value="weaponSelect('weaponOff')" size="small" class="field-select-sm" aria-label="副手 額外傷害 %" @update:model-value="(v: number | 'custom') => onWeaponSelect('weaponOff', v)">
                                    <el-option v-for="n in WEAPON_EXTRA_OPTIONS" :key="n" :value="n" :label="`${n}%`" />
                                    <el-option value="custom" label="自訂" />
                                </el-select>
                                <el-input-number v-if="weaponCustom.weaponOff" v-model="settings.extra.weaponOff" :min="0" :max="300" :step="0.1" :precision="1" size="small" class="field-select-sm" aria-label="副手 額外傷害 % 自訂" />
                            </div>
                            <div class="field-hint">武器額外 = 主手 + 副手（合計 {{ fmtRatio(settings.extra.weaponMain + settings.extra.weaponOff) }}%），獨立乘算。</div>
                            <div class="field-row">
                                <label class="field-label">銳利等級</label>
                                <el-input-number v-model="settings.pierceLevel" :min="0" :max="11" :precision="0" size="small" class="field-select-sm" aria-label="銳利等級" />
                            </div>

                            <div class="field-section-label">聚能</div>
                            <div class="field-row">
                                <label class="field-label">高壓火爆傷害</label>
                                <el-input-number v-model="settings.heatBusterWeaponPercent" :min="0" :max="1000" :precision="0" size="small" class="field-select-sm" aria-label="聚能 S50 高壓火爆傷害" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">黑暗聚能等級</label>
                                <el-input-number v-model="settings.darkCondensation" :min="0" :max="DARK_CONDENSATION_MAX_LEVEL" :precision="0" size="small" class="field-select-sm" aria-label="黑暗聚能等級" />
                                <span class="switch-label">鍊金術才能技能傷害增加 {{ fmtPct((settings.darkCondensation * DARK_CONDENSATION_PER_LEVEL) / 100) }}</span>
                            </div>
                            <div class="field-hint">黑暗聚能獨立乘算，不和才能額外相加；秘法技能只乘借用的才能部分（2026-10-27～30 實測）。</div>

                            <div class="field-section-label">稱號</div>
                            <div class="field-row">
                                <label class="field-label">第二稱號</label>
                                <el-select v-model="settings.secondaryTitle" size="small" class="field-select-wide" aria-label="第二稱號">
                                    <el-option v-for="o in SECONDARY_TITLE_OPTIONS" :key="o.id" :value="o.id" :label="o.label" />
                                </el-select>
                            </div>
                            <div class="field-hint">這裡只計算水炮最大傷害（加進水炮倍率）。稱號的四屬性鍊金術傷害已含在面板；額外傷害 +1% 請填在「暴擊與額外傷害」分頁通用額外的「稱號」。</div>

                            <div class="field-section-label">套裝效果</div>
                            <div class="field-hint">暮光／日月／戶外、要害貫通與連續攻擊的套裝效果在「暴擊與額外傷害」分頁。</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.sets.waterCannon" aria-label="水炮強化" />
                                <span class="switch-label">水炮強化（克萊希達套裝，水炮 +15%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.sets.flamer" aria-label="火焰噴射強化" />
                                <span class="switch-label">火焰噴射強化（克萊希達套裝，火焰噴射 +15%）</span>
                            </div>

                            <div class="field-section-label">連續技能傷害卡</div>
                            <ComboCardFields v-model="settings.comboCardSlots" :skills="COMBO_CARD_SKILLS">獨立乘算，只套用水炮（其他才能技能未實測，秘法技能不吃）。</ComboCardFields>

                            <div class="field-section-label">精通效率細工（加進精通區）</div>
                            <div v-for="el in ELEMENTS" :key="el" class="field-row">
                                <label class="field-label">精通{{ ELEMENT_LABELS[el] }}鍊金術 效率</label>
                                <el-input-number v-model="settings.masteryReforge[el]" :min="0" :max="MASTERY_REFORGE_MAX" :precision="0" size="small" class="field-select-sm" :aria-label="`精通${ELEMENT_LABELS[el]}鍊金術效率 等級`" />
                                <span class="switch-label">每級 +{{ fmtPct(MASTERY_REFORGE_STEP[el] * 2) }}</span>
                            </div>

                            <div class="field-section-label">技能細工（鑑定）等級</div>
                            <div class="equip-table-wrap">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>細工</th>
                                            <th>每級</th>
                                            <th>等級</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="f in REFORGE_FIELDS" :key="f.key">
                                            <td class="equip-slot-label">{{ f.label }}</td>
                                            <td>{{ f.perLevel }}</td>
                                            <td>
                                                <el-input-number v-model="settings.reforge[f.key]" :min="0" :max="f.max" :precision="0" size="small" class="equip-input" :aria-label="`${f.label} 等級`" />
                                                <span class="field-max">/ {{ f.max }}</span>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div class="field-hint">身上其他道具給的鑑定等級（例如水炮鑑定 +3）也要加進來。火焰噴射段數：{{ Math.floor(flamerHits(settings)) }}（捨去小數）；召喚噩夢借用時保留小數：{{ fmtRatio(flamerHits(settings)) }}</div>

                            <div class="field-section-label">瑪奇魔法陣等級（0 = 沒有）</div>
                            <div v-for="m in MAGIC_CIRCLE_FIELDS" :key="m.key" class="field-row">
                                <label class="field-label">{{ m.label }}</label>
                                <el-input-number v-model="settings.magicCircles[m.key]" :min="0" :max="MAGIC_CIRCLE_MAX_LEVEL" :precision="0" size="small" class="field-select-sm" :aria-label="`${m.label} 魔法陣等級`" />
                                <span class="switch-label">倍率 +{{ m.perLevel }}%／級</span>
                            </div>
                            <div class="field-hint">細工、符文才能詞條（在「歐甘」分頁）、魔法陣都直接加進技能倍率，秘法技能借用的才能部分也會跟著增加。</div>

                            <div class="field-section-label">穆利亞斯的遺物等級</div>
                            <div v-for="id in ARCANE_IDS" :key="id" class="field-row">
                                <label class="field-label">{{ ARCANE_LABELS[id] }}</label>
                                <el-input-number v-model="settings.relic[id]" :min="0" :max="RELIC_MAX_LEVEL" :precision="0" size="small" class="field-select-sm" :aria-label="`${ARCANE_LABELS[id]} 穆利亞斯的遺物等級`" />
                                <span class="switch-label">{{ RELIC_DESC[id](settings.relic[id]) }}</span>
                                <InfoTip label="實際計算方式">{{ RELIC_NOTES[id] }}</InfoTip>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 暴擊與額外傷害 -->
                    <el-tab-pane label="暴擊與額外傷害" name="critextra">
                        <div class="tab-body">
                            <CombatBonusFields
                                :settings="settings"
                                :totals="{
                                    critRate: calcResult.critRatePercent,
                                    critDamage: calcResult.critDamagePercent,
                                    general: calcResult.generalExtra * 100,
                                    talent: calculateTalentExtraPercent(settings),
                                    arcane: calculateArcaneExtraPercent(settings),
                                    final: calcResult.independent,
                                }"
                                :hymn="{ label: '活潑板', percent: settings.attackBuff.battlefieldPercent }"
                                abrasive-label="名匠的感應藥水"
                                sun-moon-note="日月只有日蝕的通用額外影響鍊金。"
                            >
                                <template #crit>
                                    <SpecialReformFields v-model:r="settings.criticalDamage.weaponSpecialReforgeTier" v-model:s="settings.weaponSpecialReformSStage" label="鋼瓶特殊改造" />
                                </template>
                                <template #general>
                                    <div class="field-hint">武器額外（主手＋副手）在「裝備」分頁。整體 = (1 + 武器額外) × (1 + 通用額外 + 才能額外／秘法額外)。</div>
                                    <div class="field-row">
                                        <el-checkbox v-model="settings.catalyst" aria-label="觸媒效應" />
                                        <span class="switch-label">觸媒效應（自動加進通用額外：{{ catalystPercent }}%）</span>
                                    </div>
                                    <div class="field-hint">觸媒效應（配方 4 火＋生命藥草＋曼德拉草）= 8% × (1 + 藥草 15% + 火效率) + 4 屬平均每 500 +1%（無條件捨去）。下面請填不含觸媒的值。</div>
                                </template>
                            </CombatBonusFields>
                        </div>
                    </el-tab-pane>

                    <!-- 技能設定 -->
                    <el-tab-pane label="技能設定" name="skill">
                        <div class="tab-body">
                            <div class="field-section-label">才能技能</div>
                            <div class="field-row">
                                <label class="field-label">召喚噩夢消耗能量</label>
                                <el-radio-group v-model="settings.nightmareEnergy" size="small">
                                    <el-radio-button v-for="(_, i) in NIGHTMARE_RATIOS" :key="i" :value="i">{{ i }} 個</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-row">
                                <label class="field-label">化學狂歡消耗能量</label>
                                <el-radio-group v-model="settings.chemicalEnergy" size="small">
                                    <el-radio-button v-for="n in [0, 1, 2, 3, 4]" :key="n" :value="n">{{ n }} 個</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-hint">化學狂歡後續爆炸每段 = (高壓火爆部分 + 平均 × 900% × {{ fmtPct(CHEMICAL_FOLLOW_UP_AVG_RATIO) }} × 遺物) × 元素組合，段數 = 能量 + 1，每次施放各段同值（2026-10-29 實測）。</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.elementWave" aria-label="元素波動" />
                                <span class="switch-label">元素波動（高壓火爆 +25%；化學狂歡不吃）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.rain" aria-label="造雨" />
                                <span class="switch-label">造雨（水炮 +20%，細工每級 +5%；地裂螺旋的水炮部分也吃）</span>
                            </div>
                            <div class="field-hint">施放觸媒效應會自動發動元素波動與造雨。聚能 S50、套裝效果在「裝備」分頁。</div>

                            <template v-for="id in ARCANE_IDS" :key="id">
                                <div class="field-section-label">元素組合：{{ ARCANE_LABELS[id] }}（{{ ELEMENT_LABELS[COMBO_META[id].element] }}，每個結晶 +{{ fmtPct(COMBO_META[id].perCrystal) }}）</div>
                                <div class="field-row">
                                    <label class="field-label">{{ ELEMENT_LABELS[COMBO_META[id].element] }}結晶數</label>
                                    <el-input-number v-model="settings.combo[id].crystals" :min="0" :max="COMBO_MAX_CRYSTALS" :precision="0" size="small" class="field-select-sm" :aria-label="`${ARCANE_LABELS[id]} 結晶數`" />
                                    <span class="switch-label">{{ COMBO_META[id].effect }}</span>
                                </div>
                                <div class="field-row">
                                    <el-checkbox v-model="settings.combo[id].elementHerb" :aria-label="COMBO_META[id].herb" />
                                    <span class="switch-label">{{ COMBO_META[id].herb }}（+10%）</span>
                                    <el-checkbox v-model="settings.combo[id].mandrake" aria-label="曼德拉草" />
                                    <span class="switch-label">曼德拉草（+5%）</span>
                                </div>
                            </template>
                            <div class="field-hint">元素組合 = 1 + 結晶效果 × (1 + 藥草 + 效率)，效率 = 10% + 精通效率細工（遊戲畫面只顯示結晶效果）。化學狂歡的第一次與後續爆炸都吃火效果。</div>
                        </div>
                    </el-tab-pane>

                    <!-- 歐甘（符文版本） -->
                    <el-tab-pane v-if="settings.oghamEnabled" label="歐甘" name="ogham">
                        <div class="tab-body">
                            <div class="field-section-label">符文組合</div>
                            <div class="field-row">
                                <label class="field-label">組合（只能一組）</label>
                                <el-select v-model="settings.oghamCombo.id" size="small" class="field-select" aria-label="符文組合" @change="fixOghamSlots()">
                                    <el-option v-for="o in OGHAM_COMBOS" :key="o.id" :value="o.id" :label="o.label" />
                                </el-select>
                                <el-select v-if="settings.oghamCombo.id !== 'none'" v-model="settings.oghamCombo.level" size="small" class="field-select-sm" aria-label="符文組合等級">
                                    <el-option v-for="lv in OGHAM_COMBO_LEVELS" :key="lv" :value="lv" :label="`${lv} 級`" />
                                </el-select>
                            </div>
                            <div v-if="settings.oghamCombo.id === 'condense'" class="field-row">
                                <label class="field-label">衝擊次數</label>
                                <el-input-number v-model="settings.oghamCombo.impacts" :min="1" :max="SPIRAL_CONDENSE_MAX_IMPACTS" :precision="0" size="small" class="field-select-sm" aria-label="凝聚 衝擊次數" />
                                <span class="switch-label">常態 5 次，地裂螺旋 ×{{ fmtRatio(spiralCondenseMultiplier(settings)) }}</span>
                            </div>
                            <div v-if="settings.oghamCombo.id === 'blaze'" class="field-hint">
                                後續爆炸合併成 1 段，倍率 {{ fmtPct(CHEMICAL_FOLLOW_UP_AVG_RATIO) }} + {{ fmtPct(chemicalBlazeBonus(settings)) }}，再 ×(消耗能量 + 1)。能量比例尚未實測；8 秒持續傷害沒有算進來。
                            </div>

                            <div class="field-section-label">歐甘欄位（特殊符文最多 {{ oghamSpecialLimit(settings.oghamCombo.id) }} 顆，目前 {{ oghamSpecialCount }} 顆）</div>
                            <div class="field-hint">組合需要 1 顆特殊、2 顆普通符文，所以有組合時特殊符文最多 3 顆。火、水、風、土屬性鍊金術傷害詞條（各自只加對應屬性，滿級 +10）已含在面板，不用選。</div>
                            <div v-for="(slot, si) in settings.oghamSlots" :key="si" class="ogham-slot">
                                <div class="field-row">
                                    <label class="field-label">歐甘 #{{ si + 1 }}</label>
                                    <el-select v-model="slot.type" size="small" class="field-select-sm" :aria-label="`歐甘 ${si + 1} 種類`" @change="fixOghamSlots(si)">
                                        <el-option value="none" label="未裝備" />
                                        <el-option value="normal" label="普通符文" />
                                        <el-option value="special" label="特殊符文" />
                                    </el-select>
                                </div>
                                <template v-if="slot.type !== 'none'">
                                    <div v-for="(opt, row) in slot.options" :key="row" class="field-row">
                                        <label class="field-label">詞條 {{ row + 1 }}</label>
                                        <el-select v-model="opt.id" size="small" class="field-select-wide" :aria-label="`歐甘 ${si + 1} 詞條 ${row + 1}`" @change="opt.level = oghamMaxLevel(opt.id)">
                                            <el-option value="none" label="無" />
                                            <el-option v-for="o in oghamChoices(slot, row)" :key="o.id" :value="o.id" :label="o.label" />
                                        </el-select>
                                        <el-select v-if="opt.id !== 'none'" v-model="opt.level" size="small" class="field-select-sm" :aria-label="`歐甘 ${si + 1} 詞條 ${row + 1} 等級`">
                                            <el-option v-for="lv in oghamMaxLevel(opt.id)" :key="lv" :value="lv" :label="`${lv} 級（+${oghamOptionValue(opt.id, lv)}%）`" />
                                        </el-select>
                                    </div>
                                </template>
                            </div>
                            <div class="field-hint">水炮、火焰噴射、高壓火爆的詞條直接加進技能倍率（秘法借用的才能部分也會增加）；秘法詞條加在每顆結晶的效果上，4 顆就是 4 倍、沒放結晶則無效（地裂螺旋已實測，化學狂歡、召喚噩夢類推）。</div>
                        </div>
                    </el-tab-pane>

                    <!-- 破防 -->
                    <el-tab-pane label="破防" name="armorbreak">
                        <div class="tab-body">
                            <div class="field-row">
                                <el-checkbox v-model="settings.armorBreak.enabled" aria-label="套用破防結果" />
                                <span class="switch-label">
                                    套用破防結果到傷害計算（魔法側：保護減傷 {{ fmtPct(calcResult.armor.single) }}、所受傷害 +{{ fmtRatio(settings.armorBreak.damageTakenPercent) }}%、暴擊時通用額外傷害 +{{ fmtRatio(settings.armorBreak.critExtraPercent) }}%）
                                </span>
                            </div>
                            <div class="field-hint">銳利等級：{{ alchemyPierceLevel(settings) }}（「裝備」分頁輸入值，開要害貫通再 +1），每級 −5 魔法保護（扣除怪物銳利抵抗後最多採計 9 級）。</div>
                            <div class="field-section-label">秘法技能借用的才能部分</div>
                            <el-radio-group v-model="settings.protectionMode" size="small">
                                <el-radio-button value="reference">參考（韓服計算器）</el-radio-button>
                                <el-radio-button value="twice">兩次保護減傷</el-radio-button>
                                <el-radio-button value="doublePierce">雙倍銳利</el-radio-button>
                            </el-radio-group>
                            <div class="field-hint">
                                參考：才能部分 × 銳利增益，整體再扣一次保護｜兩次保護減傷：才能部分先扣保護，整體再扣一次｜雙倍銳利：才能部分用銳利等級 ×2 扣一次保護（聖盾、魔法計算器）。尚未實測，木樁保護 0 時三者相同。
                            </div>
                            <div class="field-section-label">破防組合（另存下方面板目前的結果，供「裝備比較」搭配）</div>
                            <PresetGroup label="破防組合" :list="breakList" :current="settings.armorBreak" @apply="applyArmorBreak" />
                        </div>
                        <div class="pb-embed">
                            <ProtectionBreakPanel single side="magic" storage-key="prot-break:alchemy" :pierce="alchemyPierceLevel(settings)" @result="onArmorBreakResult" />
                        </div>
                    </el-tab-pane>

                    <!-- 技能使用次數 -->
                    <el-tab-pane label="技能使用次數" name="usage">
                        <div class="tab-body">
                            <div class="ogham-loadout">目前符文組：{{ oghamLoadoutText }}</div>
                            <div class="field-section-label">各技能使用次數（單次傷害為期望值）</div>
                            <UsageSamples :samples="USAGE_SAMPLES" :counts="settings.usage">實戰紀錄，當起點再依自己的打法修改。</UsageSamples>
                            <SkillUsageTable :skills="calcResult.skills" :counts="settings.usage" :max="99999" :precision="0" />
                            <div class="field-section-label">技能次數組合（另存目前次數，供「裝備比較」搭配）</div>
                            <PresetGroup label="技能次數組合" :list="usageList" :current="settings.usage" @apply="(data) => Object.assign(settings.usage, data)" />
                        </div>
                    </el-tab-pane>

                    <!-- 裝備比較 -->
                    <el-tab-pane label="裝備比較" name="compare">
                        <div class="tab-body">
                            <div class="field-section-label">最多 3 欄，每欄各自挑裝備存檔、技能次數組合、破防組合（未選＝目前設定）；銳利等級用各存檔自己的</div>
                            <SetupPicks :axes="axes" />
                            <SetupCompareTable :skills="SKILL_META" :columns="comparisonColumns" />
                        </div>
                    </el-tab-pane>

                    <!-- 傷害效益 -->
                    <el-tab-pane label="傷害效益" name="efficiency">
                        <div class="tab-body">
                            <div class="ogham-loadout">目前符文組：{{ oghamLoadoutText }}</div>
                            <div class="field-section-label">各項加 1 單位，相當多少「四屬性面板鍊金術傷害」，以及總輸出增幅（依目前設定與技能使用次數）</div>
                            <div v-if="!hasAnyUsage" class="field-hint">請先在「技能使用次數」分頁設定至少一個技能的使用次數。</div>
                            <EfficiencyTable v-else :rows="efficiencyRows" :settings="settings" :model="ALCHEMY_TRADEOFF" :runes="oghamEfficiencyRows.map((r) => ({ id: r.id, label: r.label, gain: r.maxDelta }))" equivalent-label="等同四屬性鍊金術傷害" />

                            <template v-if="oghamEfficiencyRows.length">
                                <div class="field-section-label">歐甘詞條效益（在目前設定再加上去，相當多少四屬性面板鍊金術傷害）</div>
                                <div class="equip-table-wrap">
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
                                            <tr v-for="r in oghamEfficiencyRows" :key="r.id">
                                                <td class="equip-slot-label ogham-row-label">{{ r.label }}{{ r.note && `（${r.note}）` }}</td>
                                                <td v-for="col in OGHAM_SORT_COLUMNS" :key="col.key">
                                                    {{ fmtRatio(r[col.alch]) }} <span class="switch-label">（{{ col.key === "maxDelta" ? `${r.maxLevel} 級，` : "" }}{{ fmtGain(r[col.key]) }}）</span>
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </template>

                            <div class="field-section-label">套裝比較（暮光／日月／戶外，哪套最高）</div>
                            <SetCompareChart :settings="settings" :model="ALCHEMY_TRADEOFF" />

                            <div class="field-section-label">A／B 取捨（兩個提升項目哪個好、什麼時候該換）</div>
                            <StatTradeoffChart :settings="settings" :model="ALCHEMY_TRADEOFF" />

                            <div class="field-section-label">聖水比較（現在身上的要用哪種能力；已扣掉目前填的聖水）</div>
                            <HolyWaterCompare :settings="settings" :model="ALCHEMY_TRADEOFF">
                                <div class="field-row">
                                    <label class="field-label">面板裡的聖水鍊金傷</label>
                                    <el-input-number v-model="settings.holyWaterAlchDamage" :min="0" :max="400" :precision="0" :value-on-clear="0" size="small" class="field-select" aria-label="面板裡的聖水鍊金傷" />
                                    <span class="switch-label">8 個部位相加；比較前會先從四屬性面板扣掉</span>
                                </div>
                            </HolyWaterCompare>

                            <div class="field-section-label">特殊改造 R／S 交會點（已扣掉目前的改造）</div>
                            <div class="field-row">
                                <label class="field-label">S 附帶鍊金術傷害</label>
                                <el-input-number v-model="settings.specialReformSAlchDamage" :min="0" :max="999" :precision="0" :value-on-clear="0" size="small" class="field-select" aria-label="S 附帶鍊金術傷害" />
                                <span class="switch-label">四屬性鋼瓶 S6 +26、S7 +33（美服 wiki）；其他階和單屬性鋼瓶請自行填</span>
                            </div>
                            <StatTradeoffChart :settings="settings" :model="ALCHEMY_TRADEOFF" reform />
                        </div>
                    </el-tab-pane>
                </el-tabs>
            </div>

            <!-- ════════ 右側 — 最終面板 ════════ -->
            <div class="dashboard-panel">
                <div class="result-card grade-inspiring">
                    <div class="result-card-header">
                        <span class="grade-name">最終面板</span>
                    </div>
                    <div class="result-group-label">
                        鍊金術傷害
                        <InfoTip>{{ RESULT_DETAILS.alchDamage }}</InfoTip>
                    </div>
                    <ResultRow v-for="el in ELEMENTS" :key="el" :label="`${ELEMENT_LABELS[el]}屬性`">{{ fmtInt(calcResult.alch[el]) }}</ResultRow>
                    <ResultRow label="4 屬性平均" main>{{ fmtInt(calcResult.alch.average) }}</ResultRow>
                    <div class="result-group-label">
                        精通區
                        <InfoTip>{{ RESULT_DETAILS.masteryZone }}</InfoTip>
                    </div>
                    <ResultRow v-for="el in ELEMENTS" :key="el" :label="ELEMENT_LABELS[el]">{{ fmtMultiplier(calcResult.masteryZone[el]) }}</ResultRow>
                    <div class="result-group-label">暴擊</div>
                    <ResultRow label="暴擊率">{{ fmtRatio(calcResult.critRatePercent) }}%</ResultRow>
                    <ResultRow label="暴擊傷害">{{ fmtRatio(calcResult.critDamagePercent) }}%</ResultRow>
                    <ResultRow label="暴擊期望值" :detail="RESULT_DETAILS.crit">{{ fmtMultiplier(calcResult.critMultiplier) }}</ResultRow>
                    <div class="result-group-label">增傷</div>
                    <ResultRow label="才能技能額外" :detail="RESULT_DETAILS.talentExtra">{{ fmtMultiplier(calcResult.talentExtra) }}</ResultRow>
                    <ResultRow label="秘法技能額外" :detail="RESULT_DETAILS.arcaneExtra">{{ fmtMultiplier(calcResult.arcaneExtra) }}</ResultRow>
                    <ResultRow label="獨立加成" :detail="RESULT_DETAILS.independent">{{ fmtMultiplier(calcResult.independent) }}</ResultRow>
                    <div class="result-group-label">總輸出（見「技能使用次數」分頁）</div>
                    <ResultRow label="總輸出" :detail="RESULT_DETAILS.totalOutput" main>{{ hasAnyUsage ? fmtInt(totalOutput) : "—" }}</ResultRow>
                </div>

                <div class="util-copyrights">公式來源：玩家實測（水炮、火焰噴射、高壓火爆、地裂螺旋、化學狂歡、召喚噩夢）＋韓服計算器對照，其餘照參考。大作（마그눔 오푸스）台服尚未實裝，暫不列出。</div>
            </div>
        </div>

        <!-- ════════ 技能傷害 ════════ -->
        <SkillDamageCards v-model:crit-mode="critDisplayMode" title="技能傷害（最大傷害）" :skills="cardSkills">
            <template #extra="{ id }">
                <div v-if="skillOghamTags[id].combo || skillOghamTags[id].lines.length" class="skill-ogham">
                    <el-tag v-if="skillOghamTags[id].combo" size="small" type="warning" disable-transitions effect="dark">{{ skillOghamTags[id].combo }}</el-tag>
                    <el-tag v-for="line in skillOghamTags[id].lines" :key="line" size="small" type="warning" disable-transitions effect="plain">{{ line }}</el-tag>
                </div>
                <el-radio-group v-if="id === 'flamer'" v-model="flamerSingle" size="small" aria-label="火焰噴射顯示方式">
                    <el-radio-button :value="false">整段</el-radio-button>
                    <el-radio-button :value="true">單下（÷ {{ Math.floor(flamerHits(settings)) }} 段）</el-radio-button>
                </el-radio-group>
            </template>
        </SkillDamageCards>
    </div>
</template>

<style scoped src="../components/calcLayout.css"></style>
<style scoped>
.alchemy-calc {
    min-height: 100vh;
    padding: 1.5rem;
    box-sizing: border-box;
}

/* ── 小表格 ── */
.ogham-slot {
    margin-bottom: 0.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--color-border-primary, #374151);
    border-radius: 8px;
}
.ogham-loadout {
    font-size: 0.8rem;
    color: var(--color-text-secondary, #d1d5db);
    border-left: 3px solid var(--color-border-primary, #374151);
    padding-left: 0.5rem;
    margin-bottom: 0.75rem;
}
.equip-table .ogham-row-label,
.equip-table .ogham-row-label ~ td {
    white-space: normal;
}
.sort-header {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
}
.skill-ogham {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
}
</style>
