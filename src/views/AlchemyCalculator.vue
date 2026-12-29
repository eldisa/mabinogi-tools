<script setup lang="ts">
import { reactive, ref, computed, watch } from "vue";
import { ElMessageBox } from "element-plus";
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
    EFFICIENCY_TOGGLE_UNIT,
    MAGIC_CIRCLE_FIELDS,
    MAGIC_CIRCLE_MAX_LEVEL,
    OGHAM_COMBOS,
    OGHAM_COMBO_LEVELS,
    chemicalBlazeBonus,
    SPIRAL_CONDENSE_MAX_IMPACTS,
    spiralCondenseMultiplier,
    COMBO_META,
    COMBO_MAX_CRYSTALS,
    RELIC_MAX_LEVEL,
    RELIC_DESC,
    HAMSTER_ALCH_DAMAGE,
    CYLINDER_REFORM_R_STAGES,
    CRITICAL_DAMAGE_SET_BONUS,
    cylinderReformRCrit,
    calculateTalentExtraPercent,
    calculateArcaneExtraPercent,
    NIGHTMARE_RATIOS,
    CHEMICAL_FOLLOW_UP_AVG_RATIO,
    SKILL_META,
    createDefaultSettings,
    ALCHEMY_EVENT_BUFF_STATS,
    ALCHEMY_TRADEOFF,
    calculateAlchemySetExtraPercent,
    alchemyVitalPiercePercent,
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
    type CritMode,
    type AlchemySettings,
    DARK_CONDENSATION_MAX_LEVEL,
    DARK_CONDENSATION_PER_LEVEL,
    WEAPON_EXTRA_OPTIONS,
    VITAL_PIERCE_PERCENT,
    VITAL_PIERCE_ENHANCED_PERCENT,
    calculatePresetOutput,
    calculateEfficiency,
} from "../data/alchemyCalculator";
import { arcaneAwakeningPercent, ARCANA_AWAKENING_MAX_LEVEL, comboStrikeStats, EQUIP_SETS } from "../data/mabinogiCombat";
import { getSkillIcon } from "../utils/image";
import ProtectionBreakPanel from "../components/ProtectionBreakPanel.vue";
import { useAccountSync, mergeByTimestamp } from "../composables/useAccountSync";
import EventBuffList from "../components/EventBuffList.vue";
import ShareSettings from "../components/ShareSettings.vue";
import SetCompareChart from "../components/SetCompareChart.vue";
import StatTradeoffChart from "../components/StatTradeoffChart.vue";

const settings = reactive<AlchemySettings>(createDefaultSettings());
const comboStats = computed(() => comboStrikeStats(settings.comboStrike.chanceSet, settings.equipSet === "outdoor"));
const ARCANE_IDS: ArcaneId[] = ["spiral", "chemical", "nightmare"];
const ARCANE_LABELS: Record<ArcaneId, string> = { spiral: "地裂螺旋", chemical: "化學狂歡", nightmare: "召喚噩夢" };
const RELIC_NOTES: Record<ArcaneId, string> = {
    spiral: "秘法部分 ×(1 + 2%／級)，10 級 ×1.2（說明 200% ÷ 10）",
    chemical: "秘法部分 ×(1 + 3%／級)，10 級 ×1.3（說明 300% ÷ 10），第一次與後續爆炸相同",
    nightmare: "4 能量額外傷害值倍率 +5%／級，10 級 480% → 530%",
};

// 畫面偏好（分頁／暴擊顯示模式）：只存這台瀏覽器
const DISPLAY_PREFS_KEY = "alchemy_calc_display_v1";
const TAB_NAMES = ["attack", "reforge", "critextra", "skill", "ogham", "armorbreak", "usage", "compare", "efficiency"];
const CRIT_MODES: CritMode[] = ["noCrit", "crit", "expected"];
function readJson<T>(key: string): T | null {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : null;
    } catch {
        return null;
    }
}
function writeJson(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* 瀏覽器禁用儲存時忽略 */
    }
}
const displayPrefs = readJson<{ tab?: string; critMode?: string; flamerSingle?: boolean }>(DISPLAY_PREFS_KEY) ?? {};
const activeTab = ref(TAB_NAMES.includes(displayPrefs.tab ?? "") ? (displayPrefs.tab as string) : "attack");
const critDisplayMode = ref<CritMode>(CRIT_MODES.includes(displayPrefs.critMode as CritMode) ? (displayPrefs.critMode as CritMode) : "expected");
// 火焰噴射卡片：顯示整段或單下（整段 ÷ 段數）
const flamerSingle = ref(displayPrefs.flamerSingle === true);
watch([activeTab, critDisplayMode, flamerSingle], () => writeJson(DISPLAY_PREFS_KEY, { tab: activeTab.value, critMode: critDisplayMode.value, flamerSingle: flamerSingle.value }));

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
const skillOghamTags = computed(() => {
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
type ArmorBreakResult = { protBeforePierce: number; pierceResist: number; damageTakenPercent: number; critDamagePercent: number };
// 讀取存檔會蓋掉 settings.armorBreak，留一份面板最新結果，讀檔後再套回去（面板畫面才是目前的破防組合）
let latestArmorBreak: ArmorBreakResult | null = null;
function onArmorBreakResult(r: ArmorBreakResult) {
    latestArmorBreak = r;
    Object.assign(settings.armorBreak, {
        protBeforePierce: r.protBeforePierce,
        pierceResist: r.pierceResist,
        damageTakenPercent: r.damageTakenPercent,
        critExtraPercent: r.critDamagePercent, // 面板欄位名沿用：其實是暴擊時通用額外傷害（銳利目光）
    });
}

// ── 計算 ──
const calcResult = computed(() => calculateAlchemy(settings));
const cardSkills = computed(() => calculateAlchemy(settings, critDisplayMode.value).skills);
const totalOutput = computed(() => calculateTotalOutput(settings));
const catalystPercent = computed(() => (calculateCatalyst(settings, calculateAlchDamage(settings).average) * 100).toFixed(1));
const hasAnyUsage = computed(() => SKILL_META.some((s) => settings.usage[s.id] > 0));
const usageRows = computed(() =>
    calcResult.value.skills.map((sk) => {
        const subtotal = sk.damage * (settings.usage[sk.id] ?? 0);
        return { ...sk, subtotal, share: totalOutput.value > 0 ? (subtotal / totalOutput.value) * 100 : 0 };
    }),
);
const expandedSkillIds = ref<string[]>([]);
function toggleExpanded(id: string) {
    const i = expandedSkillIds.value.indexOf(id);
    if (i >= 0) expandedSkillIds.value.splice(i, 1);
    else expandedSkillIds.value.push(id);
}

const fmtInt = (n: number): string => Math.round(n).toLocaleString("zh-Hant");
const fmtRatio = (n: number): string => String(Math.round(n * 100) / 100);
const fmtPct = (ratio: number): string => `${fmtRatio(ratio * 100)}%`;
const fmtMultiplier = (n: number): string => `×${n.toFixed(4)}`;
const cardDamage = (sk: { id: string; damage: number }) => (sk.id === "flamer" && flamerSingle.value ? sk.damage / Math.floor(flamerHits(settings)) : sk.damage);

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
const PRESET_KEY = "alchemy_calc_presets_v2";
const AUTOSAVE_KEY = "alchemy_calc_autosave_v2";
interface AlchemyPreset {
    name: string;
    timestamp: number;
    data: AlchemySettings;
}
const storedPresets = readJson<AlchemyPreset[]>(PRESET_KEY);
const presets = ref<AlchemyPreset[]>(Array.isArray(storedPresets) ? storedPresets : []);
const newPresetName = ref("");
const showPresetPanel = ref(false);
const loadedPresetTimestamp = ref<number | null>(null);
const loadedPreset = computed(() => presets.value.find((p) => p.timestamp === loadedPresetTimestamp.value) ?? null);
const saveLocalPresets = () => writeJson(PRESET_KEY, presets.value);
const accountSync = useAccountSync("alchemy_calc_presets", presets, mergeByTimestamp, saveLocalPresets);
function persistPresets() {
    saveLocalPresets();
    accountSync.push();
}

function applyLoadedSettings(data: unknown) {
    Object.assign(settings, mergeSettings(data));
    if (latestArmorBreak) onArmorBreakResult(latestArmorBreak);
}
function importShared(data: unknown) {
    applyLoadedSettings(data);
    loadedPresetTimestamp.value = null;
}
function saveAsNewPreset() {
    const timestamp = Date.now();
    presets.value.push({ name: newPresetName.value.trim() || `配置 ${presets.value.length + 1}`, timestamp, data: JSON.parse(JSON.stringify(settings)) });
    newPresetName.value = "";
    loadedPresetTimestamp.value = timestamp;
    persistPresets();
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
function loadPreset(idx: number) {
    const p = presets.value[idx];
    if (!p) return;
    applyLoadedSettings(p.data);
    loadedPresetTimestamp.value = p.timestamp;
}
function deletePreset(idx: number) {
    if (presets.value[idx]?.timestamp === loadedPresetTimestamp.value) loadedPresetTimestamp.value = null;
    presets.value.splice(idx, 1);
    persistPresets();
}
function renamePreset(idx: number, name: string) {
    const p = presets.value[idx];
    if (!p) return;
    p.name = name.trim() || p.name;
    persistPresets();
}
const fmtDate = (ts: number) => new Date(ts).toLocaleString("zh-TW", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
function resetAll() {
    applyLoadedSettings(createDefaultSettings());
    loadedPresetTimestamp.value = null;
}

const autosaved = readJson<unknown>(AUTOSAVE_KEY);
if (autosaved) applyLoadedSettings(autosaved);
let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
watch(
    settings,
    () => {
        clearTimeout(autosaveTimer);
        autosaveTimer = setTimeout(() => writeJson(AUTOSAVE_KEY, settings), 500);
    },
    { deep: true },
);

// ── 裝備比較：最多 3 欄，各選一個存檔（未選 = 目前設定），技能使用次數一律用目前分頁的次數 ──
const comparisonSlots = reactive<{ idx: number | null }[]>([{ idx: null }, { idx: null }, { idx: null }]);
const comparisonResults = computed(() =>
    comparisonSlots.map((slot) => {
        const p = slot.idx === null ? null : presets.value[slot.idx];
        return { name: p ? p.name : "目前設定", ...calculatePresetOutput(p ? p.data : settings, settings.usage) };
    }),
);
const bestOf = (values: number[]) => Math.max(...values);

// ── 傷害效益 ──
const efficiencyRows = computed(() => (hasAnyUsage.value ? calculateEfficiency(settings) : []));
const efficiencySortByGain = ref(false);
const efficiencyTopN = ref(0);
const efficiencyGroups = computed(() => {
    if (efficiencySortByGain.value) {
        const sorted = [...efficiencyRows.value].sort((a, b) => b.delta - a.delta);
        return [{ label: "依總輸出增幅排序", rows: efficiencyTopN.value ? sorted.slice(0, efficiencyTopN.value) : sorted }];
    }
    const groups: { label: string; rows: typeof efficiencyRows.value }[] = [];
    for (const r of efficiencyRows.value) {
        const g = groups.find((x) => x.label === r.group);
        if (g) g.rows.push(r);
        else groups.push({ label: r.group, rows: [r] });
    }
    return groups;
});

const fmtGain = (delta: number) => `${delta >= 0 ? "+" : ""}${(delta * 100).toFixed(3)}%`;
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
    independent: "戰鬥服務 1%（VIP 已包含）、感應藥水 3%、其他獨立加成，各自獨立相乘。",
    totalOutput: "總輸出 = Σ（每個技能單次傷害期望值 × 使用次數），在「技能使用次數」分頁設定。",
};
</script>

<template>
    <div class="alchemy-calc">
        <h1 class="page-title">
            <span class="text-gradient">鍊金術傷害計算器</span>
            <span class="page-subtitle">鍊金術傷害 → 裝備 → 暴擊增傷 → 技能設定 → 技能傷害拆解</span>
        </h1>

        <div class="sim-layout">
            <!-- ════════ 左側 — 設定 ════════ -->
            <div class="form-panel">
                <el-card class="preset-card">
                    <div
                        class="preset-head"
                        :class="{ open: showPresetPanel }"
                        role="button"
                        tabindex="0"
                        :aria-expanded="showPresetPanel"
                        @click="showPresetPanel = !showPresetPanel"
                        @keyup.enter="showPresetPanel = !showPresetPanel"
                    >
                        <span class="preset-head-title">💾 儲存 / 讀取</span>
                        <span class="preset-head-count">{{ presets.length }} 套</span>
                        <span v-if="loadedPreset" class="preset-loaded">目前讀取：{{ loadedPreset.name }}</span>
                        <span class="preset-head-chevron" :style="{ transform: showPresetPanel ? 'rotate(180deg)' : 'rotate(0deg)' }">▼</span>
                    </div>
                    <template v-if="showPresetPanel">
                        <div class="preset-save-row">
                            <el-input v-model="newPresetName" placeholder="配置名稱（留空自動命名）" size="small" clearable maxlength="40" @keyup.enter="savePreset" />
                            <el-button type="primary" size="small" @click="savePreset">儲存目前設定</el-button>
                        </div>
                        <div v-if="presets.length === 0" class="preset-empty">尚無儲存配置</div>
                        <div v-else class="preset-list">
                            <div v-for="(preset, idx) in presets" :key="preset.timestamp" class="preset-item" :class="{ 'preset-item-loaded': preset.timestamp === loadedPresetTimestamp }">
                                <el-input :model-value="preset.name" size="small" maxlength="40" class="preset-name-input" @change="(v: string) => renamePreset(idx, v)" />
                                <span class="preset-date">{{ fmtDate(preset.timestamp) }}</span>
                                <el-button size="small" plain @click="loadPreset(idx)">讀取</el-button>
                                <el-button size="small" type="danger" plain aria-label="刪除" @click="deletePreset(idx)">✕</el-button>
                            </div>
                        </div>
                    </template>
                </el-card>

                <div class="quick-actions">
                    <el-checkbox v-model="settings.oghamEnabled">符文版本（顯示歐甘分頁）</el-checkbox>
                    <el-button size="small" plain @click="resetAll">重置設定</el-button>
                    <ShareSettings calc-id="alchemy" :settings="settings" :create-defaults="createDefaultSettings" note="破防組合不會跟著分享，會沿用你目前「破防」分頁的選擇。" @import="importShared" />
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
                            <div class="field-hint">請填角色資訊上的數值（不含寵物、辦桌、活動等臨時加成）。</div>
                            <div class="field-section-label">臨時鍊金術傷害（四屬性同時加）</div>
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
                            <div class="field-row">
                                <label class="field-label" style="width: auto; white-space: nowrap">活潑板 鍊金術傷害增加 %</label>
                                <el-input-number v-model="settings.attackBuff.battlefieldPercent" :min="0" :max="100" :step="0.01" :precision="2" size="small" class="field-select-sm" aria-label="活潑板 鍊金術傷害增加 %" />
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackBuff.statusSupport" aria-label="狀態支援" />
                                <span class="switch-label">狀態支援（+12%）{{ settings.independent.vitalPierce ? "：要害貫通生效期間無效" : "" }}</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackBuff.strengthGather" aria-label="力量團聚" />
                                <span class="switch-label">力量團聚（+15%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackBuff.potion" aria-label="鍊金術傷害增加藥水" />
                                <span class="switch-label">鍊金術傷害增加藥水（係數 ×1.2）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.resonance" aria-label="屬性共鳴" />
                                <span class="switch-label">屬性共鳴（係數 × 1.03）</span>
                                <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                    <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                    和藥水相乘、buff% 也吃；常數不乘；
                                </el-popover>
                            </div>
                            <div class="field-section-label">常數攻擊力</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackBuff.arcanePassive" aria-label="禁忌煉金士 同步10" />
                                <span class="switch-label">禁忌煉金士 同步10</span>
                                <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                    <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                    4 屬性鍊金術傷害 +200
                                </el-popover>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.attackBuff.grandmaster" aria-label="一代宗師戰鬥鍊金術師" />
                                <span class="switch-label">一代宗師戰鬥鍊金術師</span>
                                <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                    <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                    火 +20、水 +15、風 +30、土 +30
                                </el-popover>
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

                            <div class="field-section-label">套裝效果</div>
                            <div class="field-row">
                                <label class="field-label">裝備套裝（擇一）</label>
                                <el-radio-group v-model="settings.equipSet" size="small" aria-label="裝備套裝">
                                    <el-radio-button v-for="o in EQUIP_SETS" :key="o.id" :value="o.id">{{ o.label }}</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div v-if="settings.equipSet === 'sunMoon'" class="field-row">
                                <label class="field-label">平均幾秒攻擊一次</label>
                                <el-input-number v-model="settings.sunMoonTriggerSeconds" :min="1" :max="60" :step="1" size="small" class="field-select-sm" aria-label="日月效果平均幾秒攻擊一次" />
                            </div>
                            <div class="field-hint">暮光：通用額外 +5%；日月：只有日蝕的通用額外 +5% 影響鍊金（目前平均 +{{ fmtRatio(settings.equipSet === "sunMoon" ? calculateAlchemySetExtraPercent(settings) : 0) }}%）；戶外：連續攻擊 200% → 230%、要害貫通 15% → 18%。</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.sets.waterCannon" aria-label="水炮強化" />
                                <span class="switch-label">水炮強化（克萊希達套裝，水炮 +15%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.sets.flamer" aria-label="火焰噴射強化" />
                                <span class="switch-label">火焰噴射強化（克萊希達套裝，火焰噴射 +15%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.sets.vitalPierce" aria-label="要害貫通強化" />
                                <span class="switch-label">要害貫通強化（要害貫通 {{ VITAL_PIERCE_PERCENT }}% → {{ VITAL_PIERCE_ENHANCED_PERCENT }}%）</span>
                            </div>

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
                                <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                    <template #reference><el-icon class="info-icon" aria-label="實際計算方式"><InfoFilled /></el-icon></template>
                                    {{ RELIC_NOTES[id] }}
                                </el-popover>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 暴擊與額外傷害 -->
                    <el-tab-pane label="暴擊與額外傷害" name="critextra">
                        <div class="tab-body">
                            <div class="field-section-label">暴擊率</div>
                            <div class="field-row">
                                <label class="field-label">面板暴擊率 %</label>
                                <el-input-number v-model="settings.crit.panelRatePercent" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>

                            <div class="field-section-label">暴擊傷害（基礎 250%）</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.critDamage.grade" aria-label="戰鬥系一代宗師全取得" />
                                <span class="switch-label">戰鬥系一代宗師全取得（+10%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.critDamage.spiritWeapon" aria-label="精靈武器" />
                                <span class="switch-label">精靈武器（+15%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">武器特殊改造 R</label>
                                <el-select v-model="settings.critDamage.reformR" size="small" class="field-select" aria-label="武器特殊改造 R">
                                    <el-option :value="0" label="無" />
                                    <el-option v-for="n in CYLINDER_REFORM_R_STAGES" :key="n" :value="n" :label="`R${n}（暴擊傷害 +${cylinderReformRCrit(n)}%）`" />
                                </el-select>
                            </div>
                            <div class="field-row">
                                <label class="field-label">暴擊傷害套裝</label>
                                <el-select v-model="settings.critDamage.setTier" size="small" class="field-select" aria-label="暴擊傷害套裝">
                                    <el-option value="none" label="無" />
                                    <el-option value="tier4" :label="`+${CRITICAL_DAMAGE_SET_BONUS.tier4}%`" />
                                    <el-option value="tier7" :label="`+${CRITICAL_DAMAGE_SET_BONUS.tier7}%`" />
                                    <el-option value="tier10" :label="`+${CRITICAL_DAMAGE_SET_BONUS.tier10}%（整套暮光）`" />
                                </el-select>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.critDamage.totem" aria-label="艾爾班訓練所圖騰" />
                                <span class="switch-label">艾爾班訓練所圖騰（+5%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">娃娃背包</label>
                                <el-input-number v-model="settings.critDamage.dollBag" :min="0" :max="5" :precision="0" size="small" class="field-select-sm" aria-label="娃娃背包 暴擊傷害 %" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">農場模型</label>
                                <el-input-number v-model="settings.critDamage.farm" :min="0" :max="17" :precision="0" size="small" class="field-select-sm" aria-label="農場模型 暴擊傷害 %" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">稱號</label>
                                <el-input-number v-model="settings.critDamage.title" :min="0" :max="3" :precision="0" size="small" class="field-select-sm" aria-label="稱號 暴擊傷害 %" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">布里萊赫的硬幣</label>
                                <el-input-number v-model="settings.critDamage.coin" :min="0" :max="10" :precision="0" size="small" class="field-select-sm" aria-label="布里萊赫的硬幣 暴擊傷害 %" />
                                <span class="switch-label">暴擊傷害 1～10%，沒有填 0</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">其他 %</label>
                                <el-input-number v-model="settings.critDamage.other" :min="0" :max="300" :precision="0" size="small" class="field-select-sm" aria-label="其他 暴擊傷害 %" />
                            </div>
                            <div class="field-hint">暴擊傷害合計：{{ fmtRatio(calcResult.critDamagePercent) }}%（基礎 250% 含暴擊 R1）</div>

                            <div class="field-section-label">額外傷害 %</div>
                            <div class="field-hint">武器額外（主手＋副手）在「裝備」分頁。</div>
                            <div class="field-row">
                                <label class="field-label">通用額外傷害</label>
                                <el-input-number v-model="settings.extra.general" :min="0" :max="300" :step="0.1" :precision="1" size="small" class="field-select-sm" aria-label="通用額外傷害 %" />
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.catalyst" aria-label="觸媒效應" />
                                <span class="switch-label">觸媒效應（自動加進通用額外：{{ catalystPercent }}%）</span>
                            </div>
                            <div class="field-hint">觸媒效應（配方 4 火＋生命藥草＋曼德拉草）= 8% × (1 + 藥草 15% + 火效率) + 4 屬平均每 500 +1%（無條件捨去）。通用額外請填不含觸媒的值。</div>

                            <div class="field-section-label">才能額外傷害（只算才能技能與秘法借用的才能部分）</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.talentSources.radica" aria-label="拉狄卡的氣息" />
                                <span class="switch-label">拉狄卡的氣息（僅人類，+5%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.spiritWeakness" aria-label="精靈武器 弱點分析" />
                                <span class="switch-label">精靈武器 弱點分析 5 級（目標有出血／暈眩／防保減少時，+10%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.talentSources.spiritBerserk" aria-label="精靈武器 狂暴化" />
                                <span class="switch-label">精靈武器 狂暴化 5 級（目標生命值 30% 以下時，+10%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.talentSources.spiritTransform" aria-label="精靈武器 實體化" />
                                <span class="switch-label">精靈武器 實體化（+10%）</span>
                                <el-checkbox v-model="settings.talentSources.spiritTransformEnhance" :disabled="!settings.talentSources.spiritTransform" aria-label="實體化增益效果強化" />
                                <span class="switch-label">增益效果強化 5 級（再 +15%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">其他 %</label>
                                <el-input-number v-model="settings.extra.talent" :min="0" :max="300" :step="0.1" :precision="1" size="small" class="field-select-sm" aria-label="其他 才能額外傷害 %" />
                            </div>
                            <div class="field-hint">才能額外合計：+{{ fmtRatio(calculateTalentExtraPercent(settings)) }}%，和通用額外相加。</div>

                            <div class="field-section-label">秘法額外傷害（只算秘法技能）</div>
                            <div class="field-row">
                                <label class="field-label">秘法覺醒等級</label>
                                <el-input-number v-model="settings.awakeningLevel" :min="0" :max="ARCANA_AWAKENING_MAX_LEVEL" :precision="0" size="small" class="field-select-sm" aria-label="秘法覺醒等級" />
                                <span class="switch-label">被動：秘法額外傷害 +{{ fmtRatio(arcaneAwakeningPercent(settings.awakeningLevel)) }}%</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">布里萊赫的硬幣</label>
                                <el-input-number v-model="settings.arcaneSources.coin" :min="0" :max="3" :step="0.15" :precision="2" size="small" class="field-select-sm" aria-label="布里萊赫的硬幣 秘法額外傷害 %" />
                                <span class="switch-label">0.15～3%，沒有填 0</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.arcaneSources.crown" aria-label="不完美的空想王冠" />
                                <span class="switch-label">不完美的空想王冠（+3%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">月餅賦予接尾捲</label>
                                <el-input-number v-model="settings.arcaneSources.mooncake" :min="0" :max="3" :precision="0" size="small" class="field-select-sm" aria-label="月餅賦予接尾捲 個數" />
                                <span class="switch-label">每個 +1%，最多 3 個</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">其他 %</label>
                                <el-input-number v-model="settings.extra.arcane" :min="0" :max="300" :step="0.1" :precision="1" size="small" class="field-select-sm" aria-label="其他 秘法額外傷害 %" />
                            </div>
                            <div class="field-hint">秘法額外合計：+{{ fmtRatio(calculateArcaneExtraPercent(settings)) }}%，和通用額外相加。整體 = (1 + 武器額外) × (1 + 通用額外 + 才能額外／秘法額外)。</div>

                            <div class="field-section-label">獨立加成（各自獨立相乘）</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.comboStrike.active" aria-label="特性：連續攻擊" />
                                <span class="switch-label">特性：連續攻擊（{{ comboStats.chance }}% 追加 {{ comboStats.damage }}%，+{{ comboStats.percent }}%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.comboStrike.chanceSet" aria-label="套裝效果：連續攻擊發動機率 6%" />
                                <span class="switch-label">套裝效果：連續攻擊發動機率 5% → 6%</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.independent.battleService" aria-label="戰鬥服務（VIP 已包含）" />
                                <span class="switch-label">戰鬥服務（VIP 已包含，+1%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.independent.sensePotion" aria-label="名匠的感應藥水" />
                                <span class="switch-label">名匠的感應藥水（+3%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.independent.vitalPierce" aria-label="要害貫通" />
                                <span class="switch-label">要害貫通（+{{ alchemyVitalPiercePercent(settings) }}%{{ alchemyVitalPiercePercent(settings) === VITAL_PIERCE_ENHANCED_PERCENT ? "，含套裝強化" : "" }}，銳利等級 +1；無法與狀態支援並用）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">其他 %</label>
                                <el-input-number v-model="settings.independent.otherPercent" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" aria-label="其他 獨立加成 %" />
                                <span class="switch-label">活動道具 1% 等</span>
                            </div>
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
                            <div class="field-hint">水炮、火焰噴射、高壓火爆的詞條直接加進技能倍率（秘法借用的才能部分也會增加）；秘法詞條加進元素組合的結晶效果。</div>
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
                                        <tr v-for="row in usageRows" :key="row.id">
                                            <td class="equip-slot-label">
                                                <img v-if="row.imageId" width="20" height="20" :src="getSkillIcon(row.imageId)" alt="" class="skill-icon-inline" />
                                                {{ row.label }}
                                            </td>
                                            <td>{{ fmtInt(row.damage) }}</td>
                                            <td>
                                                <el-input-number
                                                    v-model="settings.usage[row.id]"
                                                    :min="0"
                                                    :max="99999"
                                                    :precision="0"
                                                    :controls="false"
                                                    size="small"
                                                    class="equip-input"
                                                    :aria-label="`${row.label} 使用次數`"
                                                />
                                            </td>
                                            <td>{{ fmtInt(row.subtotal) }}</td>
                                            <td>{{ fmtRatio(row.share) }}%</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div class="field-hint">總輸出 ＝ Σ（單次傷害 × 使用次數）。</div>
                        </div>
                    </el-tab-pane>

                    <!-- 裝備比較 -->
                    <el-tab-pane label="裝備比較" name="compare">
                        <div class="tab-body">
                            <div class="field-section-label">最多 3 欄，各選一個存檔比較（未選＝目前設定）；技能使用次數一律用「技能使用次數」分頁目前的值</div>
                            <div v-if="presets.length === 0" class="field-hint">尚無儲存配置，請先在「儲存 / 讀取」保存至少一組設定。</div>
                            <div v-for="(slot, idx) in comparisonSlots" :key="idx" class="field-row">
                                <label class="field-label">配置 {{ idx + 1 }}</label>
                                <el-select v-model="slot.idx" size="small" class="field-select-wide" clearable placeholder="目前設定" :aria-label="`配置 ${idx + 1}`">
                                    <el-option v-for="(p, pIdx) in presets" :key="p.timestamp" :value="pIdx" :label="p.name" />
                                </el-select>
                            </div>
                            <div class="equip-table-wrap">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>技能（期望值）</th>
                                            <th v-for="(r, idx) in comparisonResults" :key="idx">{{ r.name }}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="(meta, i) in SKILL_META" :key="meta.id">
                                            <td class="equip-slot-label">
                                                <img width="20" height="20" :src="getSkillIcon(meta.imageId)" alt="" class="skill-icon-inline" />
                                                {{ meta.label }}
                                            </td>
                                            <td
                                                v-for="(r, idx) in comparisonResults"
                                                :key="idx"
                                                :class="{ 'comparison-best': r.skills[i].damage === bestOf(comparisonResults.map((x) => x.skills[i].damage)) }"
                                            >
                                                {{ fmtInt(r.skills[i].damage) }}
                                            </td>
                                        </tr>
                                        <tr>
                                            <td class="equip-slot-label">總輸出（依技能使用次數）</td>
                                            <td v-for="(r, idx) in comparisonResults" :key="idx" :class="{ 'comparison-best': hasAnyUsage && r.total === bestOf(comparisonResults.map((x) => x.total)) }">
                                                <strong>{{ hasAnyUsage ? fmtInt(r.total) : "—" }}</strong>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 傷害效益 -->
                    <el-tab-pane label="傷害效益" name="efficiency">
                        <div class="tab-body">
                            <div class="ogham-loadout">目前符文組：{{ oghamLoadoutText }}</div>
                            <div class="field-section-label">各項加 1 單位，相當多少「四屬性面板鍊金術傷害」，以及總輸出增幅（依目前設定與技能使用次數）</div>
                            <div v-if="!hasAnyUsage" class="field-hint">請先在「技能使用次數」分頁設定至少一個技能的使用次數。</div>
                            <div v-if="hasAnyUsage" class="field-row">
                                <el-checkbox v-model="efficiencySortByGain">依總輸出增幅由高到低排序</el-checkbox>
                                <el-select v-if="efficiencySortByGain" v-model="efficiencyTopN" size="small" class="field-select-sm" aria-label="顯示幾名">
                                    <el-option :value="0" label="全部" />
                                    <el-option :value="5" label="前 5 名" />
                                    <el-option :value="10" label="前 10 名" />
                                </el-select>
                            </div>
                            <div v-if="hasAnyUsage" class="equip-table-wrap">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>項目</th>
                                            <th>單位</th>
                                            <th>等同鍊金術傷害</th>
                                            <th>總輸出增幅</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <template v-for="g in efficiencyGroups" :key="g.label">
                                            <tr class="efficiency-group-row">
                                                <td colspan="4">{{ g.label }}</td>
                                            </tr>
                                            <tr v-for="r in g.rows" :key="r.id">
                                                <td class="equip-slot-label">{{ r.label }}</td>
                                                <td>{{ r.unit }}</td>
                                                <td>{{ fmtRatio(r.equivalentAlch) }}</td>
                                                <td>{{ fmtGain(r.delta) }}</td>
                                            </tr>
                                        </template>
                                    </tbody>
                                </table>
                            </div>
                            <div class="field-hint">等同鍊金術傷害 = 該項的總輸出增幅 ÷ 四屬性面板鍊金術傷害各 +1 的增幅（面板值會再乘藥水、buff 係數）。單位為「{{ EFFICIENCY_TOGGLE_UNIT }}」的是目前沒開的項目，數值為整組切換後的淨值（可能為負），和每 1 級／1% 不能直接比。已開啟、已達上限或沒有影響的項目不列出。</div>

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
                        <el-popover trigger="click" :width="280" popper-class="detail-popover">
                            <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                            {{ RESULT_DETAILS.alchDamage }}
                        </el-popover>
                    </div>
                    <div v-for="el in ELEMENTS" :key="el" class="result-row">
                        <span class="result-label">{{ ELEMENT_LABELS[el] }}屬性</span>
                        <span class="result-value sub">{{ fmtInt(calcResult.alch[el]) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">4 屬性平均</span>
                        <span class="result-value">{{ fmtInt(calcResult.alch.average) }}</span>
                    </div>
                    <div class="result-group-label">
                        精通區
                        <el-popover trigger="click" :width="280" popper-class="detail-popover">
                            <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                            {{ RESULT_DETAILS.masteryZone }}
                        </el-popover>
                    </div>
                    <div v-for="el in ELEMENTS" :key="el" class="result-row">
                        <span class="result-label">{{ ELEMENT_LABELS[el] }}</span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.masteryZone[el]) }}</span>
                    </div>
                    <div class="result-group-label">暴擊</div>
                    <div class="result-row">
                        <span class="result-label">暴擊率</span>
                        <span class="result-value sub">{{ fmtRatio(calcResult.critRatePercent) }}%</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">暴擊傷害</span>
                        <span class="result-value sub">{{ fmtRatio(calcResult.critDamagePercent) }}%</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            暴擊期望值
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.crit }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.critMultiplier) }}</span>
                    </div>
                    <div class="result-group-label">增傷</div>
                    <div class="result-row">
                        <span class="result-label">
                            才能技能額外
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.talentExtra }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.talentExtra) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            秘法技能額外
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.arcaneExtra }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.arcaneExtra) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            獨立加成
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.independent }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">{{ fmtMultiplier(calcResult.independent) }}</span>
                    </div>
                    <div class="result-group-label">總輸出（見「技能使用次數」分頁）</div>
                    <div class="result-row">
                        <span class="result-label">
                            總輸出
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.totalOutput }}
                            </el-popover>
                        </span>
                        <span class="result-value">{{ hasAnyUsage ? fmtInt(totalOutput) : "—" }}</span>
                    </div>
                </div>

                <div class="util-copyrights">公式來源：玩家實測（水炮、火焰噴射、高壓火爆、地裂螺旋、化學狂歡、召喚噩夢）＋韓服計算器對照，其餘照參考。大作（마그눔 오푸스）台服尚未實裝，暫不列出。</div>
            </div>
        </div>

        <!-- ════════ 技能傷害 ════════ -->
        <div class="skill-section">
            <div class="skill-section-header">
                <h2 class="skill-section-title">技能傷害（最大傷害）</h2>
                <el-radio-group v-model="critDisplayMode" size="small">
                    <el-radio-button value="noCrit">沒暴擊</el-radio-button>
                    <el-radio-button value="crit">暴擊</el-radio-button>
                    <el-radio-button value="expected">期望值</el-radio-button>
                </el-radio-group>
            </div>
            <div class="field-hint skill-section-hint">只影響這裡的卡片顯示；技能使用次數與總輸出固定用期望值計算。</div>
            <div class="skill-grid">
                <div v-for="skill in cardSkills" :key="skill.id" class="skill-card">
                    <div class="skill-card-header">
                        <span class="skill-name">
                            <img v-if="skill.imageId" width="24" height="24" :src="getSkillIcon(skill.imageId)" alt="" />
                            {{ skill.id === "flamer" ? (flamerSingle ? "火焰噴射（單下）" : "火焰噴射（整段）") : skill.label }}
                        </span>
                        <span class="skill-damage">{{ fmtInt(cardDamage(skill)) }}</span>
                    </div>
                    <div v-if="skillOghamTags[skill.id].combo || skillOghamTags[skill.id].lines.length" class="skill-ogham">
                        <el-tag v-if="skillOghamTags[skill.id].combo" size="small" type="warning" disable-transitions effect="dark">{{ skillOghamTags[skill.id].combo }}</el-tag>
                        <el-tag v-for="line in skillOghamTags[skill.id].lines" :key="line" size="small" type="warning" disable-transitions effect="plain">{{ line }}</el-tag>
                    </div>
                    <el-radio-group v-if="skill.id === 'flamer'" v-model="flamerSingle" size="small" aria-label="火焰噴射顯示方式">
                        <el-radio-button :value="false">整段</el-radio-button>
                        <el-radio-button :value="true">單下（÷ {{ Math.floor(flamerHits(settings)) }} 段）</el-radio-button>
                    </el-radio-group>
                    <div class="skill-formula">{{ skill.formula }}</div>

                    <div v-if="skill.parts.length > 1" class="skill-terms">
                        <div v-for="p in skill.parts" :key="p.label" class="term-row">
                            <span class="term-label">{{ p.label }}</span>
                            <span class="term-value">{{ fmtInt(p.damage) }}</span>
                        </div>
                    </div>

                    <button type="button" class="detail-toggle" :aria-expanded="expandedSkillIds.includes(skill.id)" @click="toggleExpanded(skill.id)">
                        {{ expandedSkillIds.includes(skill.id) ? "▼" : "▶" }} 乘區拆解
                    </button>
                    <template v-if="expandedSkillIds.includes(skill.id)">
                        <div v-for="p in skill.parts" :key="p.label" class="skill-terms">
                            <div v-if="skill.parts.length > 1" class="part-label">{{ p.label }}</div>
                            <div v-for="f in p.factors" :key="f.label" class="factor-row">
                                <span class="term-label">
                                    {{ f.label }}
                                    <span v-if="f.note" class="factor-note">{{ f.note }}</span>
                                </span>
                                <span class="term-value">{{ f.int ? fmtInt(f.value) : fmtMultiplier(f.value) }}</span>
                            </div>
                        </div>
                    </template>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.alchemy-calc {
    min-height: 100vh;
    padding: 1.5rem;
    box-sizing: border-box;
}
.page-title {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    font-size: 1.8rem;
}
.page-subtitle {
    font-size: 1rem;
    color: var(--color-text-muted, #6b7280);
    font-weight: 400;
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
    gap: 0.5rem;
}

/* ── 儲存 / 讀取 ── */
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
.setting-tabs :deep(.el-tabs__item) {
    padding: 0 10px;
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
.field-select-wide {
    width: 400px;
    max-width: 100%;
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
.field-hint {
    font-size: 0.72rem;
    color: var(--color-text-disabled, #6b7280);
    flex-basis: 100%;
}
.field-max {
    margin-left: 0.3rem;
    font-size: 0.72rem;
    color: var(--color-text-disabled, #6b7280);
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
.comparison-best {
    background: rgba(251, 191, 36, 0.12);
    color: var(--color-accent-hover, #fcd34d);
    font-weight: 700;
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
    display: flex;
    align-items: center;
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
.skill-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 1rem;
    margin-bottom: 1rem;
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
.skill-card-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    padding-bottom: 0.4rem;
    border-bottom: 1px solid var(--color-border-primary, #374151);
}
.skill-ogham {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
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
.skill-formula {
    font-size: 0.72rem;
    font-family: var(--font-family-mono, monospace);
    color: var(--color-text-disabled, #6b7280);
    word-break: break-all;
}
.skill-terms {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
}
.term-row,
.factor-row {
    display: flex;
    justify-content: space-between;
    gap: 0.4rem;
    font-size: 0.78rem;
    color: var(--color-text-muted, #9ca3af);
}
.factor-note {
    display: block;
    font-size: 0.68rem;
    color: var(--color-text-disabled, #6b7280);
}
.term-value {
    text-align: right;
    font-family: var(--font-family-mono, monospace);
    color: var(--color-text-secondary, #d1d5db);
    white-space: nowrap;
}
.part-label {
    margin-top: 0.3rem;
    font-size: 0.76rem;
    font-weight: 600;
    color: #7dd3fc;
}
.detail-toggle {
    align-self: flex-start;
    background: none;
    border: none;
    padding: 0.1rem 0;
    cursor: pointer;
    font-size: 0.8rem;
    color: var(--color-accent-hover, #fcd34d);
}
.detail-toggle:focus-visible {
    outline: 2px solid var(--color-accent-hover, #fcd34d);
    outline-offset: 2px;
}

/* 嵌入的破防面板：套用本頁的卡片／標題／表格樣式 */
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
