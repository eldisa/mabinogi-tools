<script setup lang="ts">
import { reactive, ref, computed, watch, nextTick } from "vue";
import { ElMessageBox } from "element-plus";
import {
    WEAPON_PRESETS,
    ELEMENT_LABELS,
    GRANT_LABELS,
    VITAL_PIERCE_OPTIONS,
    OGHAM_FIELDS,
    OGHAM_MAX_LINES,
    OGHAM_COMBO_OPTIONS,
    OGHAM_COMBO_POINTS,
    SPECIAL_REFORM_OPTIONS,
    PRIMARY_TITLE_OPTIONS,
    SECONDARY_TITLE_OPTIONS,
    REFORGE_FIELDS,
    MAGIC_CIRCLE_OPTIONS,
    MAGIC_CIRCLE_LIMIT,
    MAGIC_CIRCLE_MAX_LEVEL,
    COMBO_CARD_SKILLS,
    COMBO_CARD_BONUS_OPTIONS,
    RELIC_MAX_LEVEL,
    DARK_ERG_MAX_LEVEL,
    OFF_HAND_OPTIONS,
    SKILL_META,
    createDefaultSettings,
    MAGIC_EVENT_BUFF_STATS,
    MAGIC_TRADEOFF,
    calculateMagicSunMoon,
    vitalPiercePercent,
    magicPierceLevel,
    mergeSettings,
    calculateMagic,
    calculateTotalOutput,
    calculatePresetOutput,
    calculateEfficiency,
    EFFICIENCY_TOGGLE_UNIT,
    GRANT_MAX_LEVEL,
    type CritMode,
    type Element,
    type MagicSettings,
    type MagicCircleKey,
} from "../data/magicCalculator";
import { arcaneAwakeningPercent, ARCANA_AWAKENING_MAX_LEVEL, calculateSunMoonCoverage, comboStrikeStats, EQUIP_SETS } from "../data/mabinogiCombat";
import { getSkillIcon } from "../utils/image";
import ProtectionBreakPanel from "../components/ProtectionBreakPanel.vue";
import { useAccountSync, mergeByTimestamp } from "../composables/useAccountSync";
import EventBuffList from "../components/EventBuffList.vue";
import ShareSettings from "../components/ShareSettings.vue";
import SetCompareChart from "../components/SetCompareChart.vue";
import StatTradeoffChart from "../components/StatTradeoffChart.vue";
import { NET_PIERCE_MAX } from "../utils/protectionCompare";

const settings = reactive<MagicSettings>(createDefaultSettings());
const ELEMENTS: Element[] = ["fire", "lightning", "ice"];

// 畫面偏好（分頁／暴擊顯示模式）：只存這台瀏覽器
const DISPLAY_PREFS_KEY = "magic_calc_display_v1";
const TAB_NAMES = ["attack", "equipment", "reforge", "critextra", "skill", "armorbreak", "usage", "compare", "efficiency"];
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
const displayPrefs = readJson<{ tab?: string; critMode?: string }>(DISPLAY_PREFS_KEY) ?? {};
const activeTab = ref(TAB_NAMES.includes(displayPrefs.tab ?? "") ? (displayPrefs.tab as string) : "attack");
const critDisplayMode = ref<CritMode>(CRIT_MODES.includes(displayPrefs.critMode as CritMode) ? (displayPrefs.critMode as CritMode) : "expected");
watch([activeTab, critDisplayMode], () => writeJson(DISPLAY_PREFS_KEY, { tab: activeTab.value, critMode: critDisplayMode.value }));

// ── 武器連動（讀檔時跳過，避免把剛還原的值蓋掉） ──
const isLoadingSettings = ref(false);
const weaponOptions = computed(() => WEAPON_PRESETS[settings.weaponType]);
const isSoulWeapon = computed(() => settings.weaponId.startsWith("soul_"));
const reformOptions = computed(() => SPECIAL_REFORM_OPTIONS.filter((o) => !o.soulOnly || isSoulWeapon.value));
watch(
    () => settings.weaponType,
    (type) => {
        if (!isLoadingSettings.value) settings.weaponId = WEAPON_PRESETS[type][0].id;
    },
);
watch(isSoulWeapon, (soul) => {
    if (!soul && (settings.specialReform === "S8" || settings.specialReform === "R8")) settings.specialReform = "none";
});

// ── 魔法陣（最多 3 個，等級 0 = 未選） ──
const selectedCircleCount = computed(() => MAGIC_CIRCLE_OPTIONS.filter((m) => settings.magicCircles[m.key] > 0).length);
function toggleCircle(key: MagicCircleKey, on: boolean) {
    if (on && selectedCircleCount.value >= MAGIC_CIRCLE_LIMIT) return;
    settings.magicCircles[key] = on ? MAGIC_CIRCLE_MAX_LEVEL : 0;
}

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
const calcResult = computed(() => calculateMagic(settings));
const cardSkills = computed(() => calculateMagic(settings, critDisplayMode.value).skills);
const totalOutput = computed(() => calculateTotalOutput(settings));
const hasAnyUsage = computed(() => SKILL_META.some((s) => settings.usage[s.id] > 0));
const usageRows = computed(() =>
    calcResult.value.skills.map((sk) => {
        const count = settings.usage[sk.id] ?? 0;
        const subtotal = sk.locked ? 0 : sk.damage * count;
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

// ═══════════════════════════════════════════════════════
//  儲存 / 讀取（本機）＋ 自動存檔
// ═══════════════════════════════════════════════════════
const PRESET_KEY = "magic_calc_presets_v2";
const AUTOSAVE_KEY = "magic_calc_autosave_v2";
interface MagicPreset {
    name: string;
    timestamp: number;
    data: MagicSettings;
}
const storedPresets = readJson<MagicPreset[]>(PRESET_KEY);
const presets = ref<MagicPreset[]>(Array.isArray(storedPresets) ? storedPresets : []);
const newPresetName = ref("");
const showPresetPanel = ref(false);
const loadedPresetTimestamp = ref<number | null>(null);
const loadedPreset = computed(() => presets.value.find((p) => p.timestamp === loadedPresetTimestamp.value) ?? null);
const saveLocalPresets = () => writeJson(PRESET_KEY, presets.value);
const accountSync = useAccountSync("magic_calc_presets", presets, mergeByTimestamp, saveLocalPresets);
function persistPresets() {
    saveLocalPresets();
    accountSync.push();
}

function applyLoadedSettings(data: unknown) {
    isLoadingSettings.value = true;
    Object.assign(settings, mergeSettings(data));
    if (latestArmorBreak) onArmorBreakResult(latestArmorBreak);
    nextTick(() => (isLoadingSettings.value = false));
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

// ── 裝備比較：最多 3 欄，各選一個存檔（未選 = 目前設定） ──
const comparisonSlots = reactive<{ idx: number | null }[]>([{ idx: null }, { idx: null }, { idx: null }]);
const comparisonResults = computed(() =>
    comparisonSlots.map((slot) => {
        const p = slot.idx === null ? null : presets.value[slot.idx];
        return { name: p ? p.name : "目前設定", ...calculatePresetOutput(p ? p.data : settings, settings) };
    }),
);
const bestOf = (values: number[]) => Math.max(...values);

// ── 傷害效益 ──
const efficiencyRows = computed(() => (activeTab.value === "efficiency" && hasAnyUsage.value ? calculateEfficiency(settings) : []));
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
const comboStats = computed(() => comboStrikeStats(settings.comboStrike.chanceSet, settings.equipSet === "outdoor"));
const sunMoonCoverage = computed(() => calculateSunMoonCoverage(settings.sunMoonTriggerSeconds));
const sunMoonBonus = computed(() => calculateMagicSunMoon(settings));

const RESULT_DETAILS: Record<string, string> = {
    magicAttack:
        "A 最終魔攻 = (基礎魔攻 × 係數 + 常數魔攻) × (1+活潑%×係數) × (1+狀態支援12%×係數) × (1+力量團聚15%×係數)。基礎魔攻 = 面板魔攻 − 常數魔攻（精武 100 級 +50、黑魔 +250），日月效果的月亮平均加成算在基礎魔攻，係數平時 1.0、喝魔法攻擊藥水 1.2。",
    crit: "C 暴擊：期望值 = 沒暴擊傷害 + (暴擊傷害 − 沒暴擊傷害) × 暴擊率（破防的暴擊時通用額外傷害只有暴擊時加，兩者不是單純倍數）。總輸出固定用期望值。",
    boltMastery: "F 精通箭系魔法 = 基礎 15% + 細工每級 1% + 精通魔法武器 150% + 特別的夢幻之蝶 15%（夢幻之蝶這 15% 不吃雷雨增幅）。只有火焰／雷矢吃。",
    elementMastery:
        "G 精通屬性魔法 = 基礎 15% + 細工每級 0.5% + 精通屬性魔法傷害套裝 15% + 大杖 35% + 精通火／雷／冰魔法大師 10%（秘法技能的基礎部分不吃）+ 蘿晚 3% + 伊弗烈特／雷鳴／格里潘 1~3%。",
    talentExtra:
        "H 才能額外 = 精靈武器第二列 10%×2 + 精靈武器實體化 25% + 人類藍月亮 5%。一般技能與 I 加算；龍焰／暴風雪／閃電鏈的技能部分獨立乘算；秘法基礎部分與潛伏點燃不吃。",
    generalExtra: "I 通用額外 = 特殊改造 S + 農場物 + 圖騰 + 稱號 + 星輝綻放 + 名匠料理 + 聖歌演奏 + 其他（蘿晚／芙莉蓮 +1% 自動計入）+ 聖詠唱的活潑 + 日蝕平均加成；破防的暴擊時通用額外傷害（銳利目光）只在暴擊時加入。",
    arcaneExtra: "J 秘法額外 = 不完美的空想王冠光環 3% + 片段每個 1%（最多 3 個）+ 四王硬幣 0.15%~3%，只有秘法技能吃，與 I 加算。",
    darkLink:
        "L 黑魔連結 = 魔杖 10%／法杖 15%，黑暗聚能最多 +7%。龍焰／暴風雪的技能部分套用兩次（只有第一次含黑暗聚能）；閃電鏈、秘法基礎部分、潛伏點燃不含黑暗聚能。",
    independent: "N 其他獨立加成：要害貫通 15%／18%、威光 5%、感應藥水 3%、戰鬥服務 1%、VIP 服務 1%…彼此獨立相乘。",
    totalOutput: "總輸出 = Σ（每個技能單次傷害期望值 × 使用次數），在「技能使用次數」分頁設定。",
};
</script>

<template>
    <div class="magic-calc">
        <h1 class="page-title">
            <span class="text-gradient">魔法傷害計算器</span>
            <span class="page-subtitle">攻擊力 → 武器裝備 → 精通細工 → 暴擊增傷 → 技能傷害拆解</span>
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
                    <el-button size="small" plain @click="resetAll">重置設定</el-button>
                    <ShareSettings calc-id="magic" :settings="settings" :create-defaults="createDefaultSettings" note="破防組合不會跟著分享，會沿用你目前「破防」分頁的選擇。" @import="importShared" />
                </div>

                <el-tabs v-model="activeTab" type="border-card" class="setting-tabs">
                    <!-- 攻擊力 -->
                    <el-tab-pane label="面板" name="attack">
                        <div class="tab-body">
                            <div class="field-section-label">魔攻</div>
                            <div class="field-row">
                                <label class="field-label">面板魔攻</label>
                                <el-input-number v-model="settings.panelMagicAttack" :min="0" :max="99999" :precision="0" size="small" class="field-select" />
                            </div>
                            <div class="field-hint">請填無狀態下（未喝藥水、無狀態支援／力量團聚）的面板魔法攻擊力，稱號等永久加成已含在面板內。</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.arcaneGlove" />
                                <span class="switch-label">秘術手套（魔攻 +100，與面板同區、吃魔攻係數）</span>
                            </div>
                            <div class="field-hint">面板沒有穿這副手套時才勾（例如要和迷迭香手套比較），已穿著就不用勾，否則會重複計算。</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.spiritWeapon100" />
                                <span class="switch-label">精靈武器等級 100（常數魔攻 +50）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.darkMagic" />
                                <span class="switch-label">黑魔（常數魔攻 +250）</span>
                            </div>
                            <div class="field-hint">常數魔攻已含在面板內：計算時先從面板扣掉，最後再加回（不吃魔攻係數）。</div>

                            <div class="field-row">
                                <label class="field-label">臨時魔攻</label>
                                <el-input-number v-model="settings.extraMagicAttack" :min="0" :max="9999" :precision="0" size="small" class="field-select" />
                            </div>
                            <div class="field-hint">寵物（倉鼠 40／貓咪 45）、瑪紐斯秘藥 30、慶典料理、機械包等面板沒有的魔攻，會吃魔攻係數。</div>

                            <div class="field-section-label">魔攻係數與 Buff</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.magAtkPotion" />
                                <span class="switch-label">魔法攻擊力增加藥水（×1.2）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">活潑板魔法攻擊 %</label>
                                <el-input-number v-model="settings.vivacePercent" :min="0" :max="100" :step="0.1" :precision="1" size="small" class="field-select" />
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.statusSupport" />
                                <span class="switch-label">[狀態支援]（+12%）{{ settings.independent.vitalPiercePercent ? "：要害貫通生效期間無效" : "" }}</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.strengthGather" />
                                <span class="switch-label">[力量團聚]（+15%）</span>
                            </div>
                            <div class="field-section-label">活動 Buff</div>
                            <div class="field-hint">每次活動的項目和數值不同，自行新增；有多個選項時可都加進來，用勾選切換比較。同一種能力的多筆相加，不要又算在其他欄位裡。</div>
                            <EventBuffList v-model="settings.eventBuffs" :stats="MAGIC_EVENT_BUFF_STATS" />
                        </div>
                    </el-tab-pane>

                    <!-- 武器與裝備 -->
                    <el-tab-pane label="武器與裝備" name="equipment">
                        <div class="tab-body">
                            <div class="field-row">
                                <el-checkbox v-model="settings.lightningLinkFix" />
                                <span class="switch-label">套用韓服 11/12 雷系修正</span>
                            </div>
                            <div class="field-hint">
                                修正前（台服現況，未勾選）：雷擊不吃黑暗聚能；閃電鏈的雷矢部分不吃黑魔同步加成與黑暗聚能。修正後（勾選）：兩者都吃。
                            </div>

                            <div class="field-section-label">武器</div>
                            <div class="field-row">
                                <label class="field-label">武器種類</label>
                                <el-radio-group v-model="settings.weaponType" size="small">
                                    <el-radio-button value="wand">魔杖（黑魔連結 10%）</el-radio-button>
                                    <el-radio-button value="staff">法杖（黑魔連結 15%）</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-row">
                                <label class="field-label">武器</label>
                                <el-select v-model="settings.weaponId" size="small" class="field-select">
                                    <el-option v-for="w in weaponOptions" :key="w.id" :value="w.id" :label="w.label" />
                                </el-select>
                            </div>
                            <div class="field-hint">貓短杖／靈魂短杖：組合魔法終傷 +35%｜大杖：精通火／雷／冰魔法各 +35%｜靈魂長杖：中級魔法 +35%、雷擊終傷 +10%。</div>
                            <div v-if="settings.weaponType === 'wand'" class="field-row">
                                <label class="field-label">副手</label>
                                <el-select v-model="settings.offHand" size="small" class="field-select-wide">
                                    <el-option v-for="o in OFF_HAND_OPTIONS" :key="o.id" :value="o.id" :label="o.label" />
                                </el-select>
                            </div>
                            <div class="field-hint">
                                K 階級額外 = 武器評價：魔杖 = 主手（貓 42%／靈魂 56%）+ 副手魔法書；法杖沒有副手，主手評價算兩次（大杖 84%／靈魂長杖 112%）。目前 +{{ fmtPct(calcResult.rankExtra) }}
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.erg50" />
                                <span class="switch-label">聚能 S50（魔杖：組合魔法 +10%｜法杖：雷擊／火球／冰刃 +10%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">黑暗聚能等級</label>
                                <el-input-number v-model="settings.darkErgLevel" :min="0" :max="DARK_ERG_MAX_LEVEL" :precision="0" size="small" class="field-select-sm" />
                                <el-button size="small" plain @click="settings.darkErgLevel = 0">min</el-button>
                                <el-button size="small" plain @click="settings.darkErgLevel = DARK_ERG_MAX_LEVEL">max</el-button>
                            </div>
                            <div class="field-hint">黑暗聚能併入黑魔連結（L）：7% × 等級 ÷ 50，目前 +{{ fmtRatio((7 * settings.darkErgLevel) / DARK_ERG_MAX_LEVEL) }}%。</div>
                            <div class="field-row">
                                <label class="field-label">特殊改造</label>
                                <el-select v-model="settings.specialReform" size="small" class="field-select">
                                    <el-option v-for="o in reformOptions" :key="o.id" :value="o.id" :label="o.label" />
                                </el-select>
                            </div>
                            <div class="field-hint">S8／R8 只有靈魂系武器可以強化。</div>

                            <div class="field-section-label">稱號</div>
                            <div class="field-row">
                                <label class="field-label">第一稱號</label>
                                <el-select v-model="settings.primaryTitle" size="small" class="field-select-wide">
                                    <el-option v-for="o in PRIMARY_TITLE_OPTIONS" :key="o.id" :value="o.id" :label="o.label" />
                                </el-select>
                            </div>
                            <div class="field-row">
                                <label class="field-label">第二稱號</label>
                                <el-select v-model="settings.secondaryTitle" size="small" class="field-select-wide">
                                    <el-option v-for="o in SECONDARY_TITLE_OPTIONS" :key="o.id" :value="o.id" :label="o.label" />
                                </el-select>
                            </div>

                            <div class="field-section-label">套裝效果</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.sets.fireEnhance" />
                                <span class="switch-label">火焰強化（火焰加成 +15%，精通區）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.sets.elementMastery" />
                                <span class="switch-label">精通屬性魔法傷害（精通火／雷／冰魔法各 +15%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.sets.rosemaryGlove" />
                                <span class="switch-label">迷迭香手套（精通冰魔法 +15%，可與上一項疊加）</span>
                            </div>

                            <div class="field-section-label">被動技能</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.magicWeaponMastery" />
                                <span class="switch-label">精通魔法武器（精通箭系魔法 +150%）</span>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 精通與細工 -->
                    <el-tab-pane label="精通與細工" name="reforge">
                        <div class="tab-body">
                            <div class="field-section-label">細工（鑑定）等級</div>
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

                            <div class="field-section-label">賦予（精通屬性魔法 +1%／級）</div>
                            <div v-for="el in ELEMENTS" :key="el" class="field-row">
                                <label class="field-label">{{ GRANT_LABELS[el] }}（精通{{ ELEMENT_LABELS[el] }}魔法）</label>
                                <el-input-number v-model="settings.grants[el]" :min="0" :max="GRANT_MAX_LEVEL" :precision="0" size="small" class="field-select-sm" />
                            </div>

                            <div class="field-section-label">符文（Ogham）詞條</div>
                            <div class="field-hint">填遊戲內顯示的 % 合計（同一詞條在不同符文上相加），最多 {{ OGHAM_MAX_LINES }} 個符文。秘法詞條只出現在特殊符文上。魔法攻擊力 +10 的詞條已含在面板魔攻，不另外填。</div>
                            <div class="equip-table-wrap">
                                <table class="equip-table">
                                    <thead>
                                        <tr>
                                            <th>詞條</th>
                                            <th>一條滿級</th>
                                            <th>% 合計</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="f in OGHAM_FIELDS" :key="f.key">
                                            <td class="equip-slot-label">{{ f.label }}</td>
                                            <td>傷害倍率 +{{ f.full }}%</td>
                                            <td>
                                                <el-input-number
                                                    v-model="settings.oghamPercent[f.key]"
                                                    :min="0"
                                                    :max="f.full * OGHAM_MAX_LINES"
                                                    :step="f.full / 20"
                                                    :precision="3"
                                                    size="small"
                                                    class="equip-input"
                                                    :aria-label="`${f.label} 符文詞條 % 合計`"
                                                />
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            <div class="field-section-label">符文組合</div>
                            <div class="field-row">
                                <label class="field-label">組合</label>
                                <el-select v-model="settings.oghamCombo.id" size="small" class="field-select" aria-label="符文組合">
                                    <el-option v-for="o in OGHAM_COMBO_OPTIONS" :key="o.id" :value="o.id" :label="o.label" />
                                </el-select>
                            </div>
                            <template v-if="settings.oghamCombo.id !== 'none'">
                                <div class="field-row">
                                    <label class="field-label">組合點數</label>
                                    <el-select v-model="settings.oghamCombo.points" size="small" class="field-select-sm" aria-label="符文組合點數">
                                        <el-option v-for="n in OGHAM_COMBO_POINTS" :key="n" :value="n" :label="`${n} 點`" />
                                    </el-select>
                                </div>
                                <template v-if="settings.oghamCombo.id === 'frost'">
                                    <div class="field-row">
                                        <label class="field-label">凝冰期間比例 %</label>
                                        <el-input-number v-model="settings.oghamCombo.frostUptimePercent" :min="0" :max="100" :precision="0" size="small" class="field-select-sm" />
                                    </div>
                                    <div class="field-hint">
                                        寒冰送葬：整段傷害 ×{{ 115 + 5 * (settings.oghamCombo.points - 6) }}% 一次打出，凝冰解除時再追加最終傷害 {{ 55 + 5 * (settings.oghamCombo.points - 6) }}%（技能使用次數照原本的每秒次數填）。
                                        凝冰 12 秒、冷卻 60 秒，預設 20%：龍焰、暗雷連結、箭系魔法、雷擊／冰刃／火球平均 ×(1 + 25% × 比例)。
                                    </div>
                                </template>
                                <template v-else>
                                    <div class="field-row">
                                        <el-checkbox v-model="settings.oghamCombo.dorka11" />
                                        <span class="switch-label">每次消耗 11 以上黑闇值（追加最終傷害 50%）</span>
                                    </div>
                                    <div class="field-hint">龍焰（火球部分與基礎部分）×{{ 116 + 3 * (settings.oghamCombo.points - 6) }}%。斜線上其他敵人的 50% 傷害不計（單體）。</div>
                                </template>
                            </template>
                            <div class="field-hint">潛伏點燃：激化台服尚未開放，未加入。</div>

                            <div class="field-section-label">秘法遺物等級</div>
                            <div class="field-row">
                                <label class="field-label">龍焰</label>
                                <el-select v-model="settings.relic.dragonfire" size="small" class="field-select-sm" aria-label="龍焰遺物等級">
                                    <el-option v-for="n in RELIC_MAX_LEVEL + 1" :key="n - 1" :value="n - 1" :label="`${n - 1} 級`" />
                                </el-select>
                                <span class="switch-label">(5000% + 符文詞條) ×(1+2%×級)，10 級 ×1.2</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">暗雷連結（閃電鏈）</label>
                                <el-select v-model="settings.relic.chainLightning" size="small" class="field-select-sm" aria-label="暗雷連結遺物等級">
                                    <el-option v-for="n in RELIC_MAX_LEVEL + 1" :key="n - 1" :value="n - 1" :label="`${n - 1} 級`" />
                                </el-select>
                                <span class="switch-label">(555% + 符文詞條) ×(1+3%×級)，10 級 ×1.3</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">寒冰送葬（秒）</label>
                                <el-input-number v-model="settings.relic.blizzardSeconds" :min="0" :max="99" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                                <span class="switch-label">延長持續時間，只做紀錄，不影響每秒傷害</span>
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
                            <div class="field-row">
                                <el-checkbox v-model="settings.crit.barrier" />
                                <span class="switch-label">結界（+1%）</span>
                            </div>
                            <div class="field-hint">暴擊率合計：{{ fmtRatio(calcResult.critRatePercent) }}%</div>

                            <div class="field-section-label">暴擊傷害（基礎 260%）</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.critDamage.spiritWeapon" />
                                <span class="switch-label">精靈武器（+15%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">套裝 %</label>
                                <el-input-number v-model="settings.critDamage.sets" :min="0" :max="100" :precision="0" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">娃娃背包 %</label>
                                <el-input-number v-model="settings.critDamage.dollBag" :min="0" :max="50" :precision="0" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">聖水 %</label>
                                <el-input-number v-model="settings.critDamage.holyWater" :min="0" :max="100" :precision="0" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">農場物 %</label>
                                <el-input-number v-model="settings.critDamage.farm" :min="0" :max="50" :precision="0" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">圖騰 %</label>
                                <el-input-number v-model="settings.critDamage.totem" :min="0" :max="50" :precision="0" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">其他 %</label>
                                <el-input-number v-model="settings.critDamage.other" :min="0" :max="200" :precision="0" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-hint">特殊改造 R7／R8 自動計入。暴擊傷害合計：{{ fmtRatio(calcResult.critDamagePercent) }}%</div>

                            <div class="field-section-label">H 才能額外</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.talentExtra.spiritCol1" />
                                <span class="switch-label">精靈武器第二列-1（+10%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.talentExtra.spiritCol2" />
                                <span class="switch-label">精靈武器第二列-2（+10%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.talentExtra.spiritMaterialize" />
                                <span class="switch-label">精靈武器實體化（+25%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.talentExtra.blueMoon" />
                                <span class="switch-label">人類藍月亮（+5%）</span>
                            </div>

                            <div class="field-section-label">I 通用額外 %（特殊改造 S、蘿晚／芙莉蓮稱號自動計入）</div>
                            <div class="field-row">
                                <label class="field-label">農場物</label>
                                <el-input-number v-model="settings.generalExtra.farm" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">圖騰</label>
                                <el-input-number v-model="settings.generalExtra.totem" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">稱號</label>
                                <el-input-number v-model="settings.generalExtra.title" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">星輝綻放</label>
                                <el-input-number v-model="settings.generalExtra.starBloom" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">聖歌演奏</label>
                                <el-input-number v-model="settings.generalExtra.hymn" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">名匠料理</label>
                                <el-input-number v-model="settings.generalExtra.masterCooking" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">其他</label>
                                <el-input-number v-model="settings.generalExtra.other" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>

                            <div class="field-row">
                                <el-checkbox v-model="settings.chantVivace" />
                                <span class="switch-label">聖詠唱的活潑（活潑板魔法攻擊的 10%，目前 +{{ fmtRatio(settings.vivacePercent * 0.1) }}%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">裝備套裝（擇一）</label>
                                <el-radio-group v-model="settings.equipSet" size="small" aria-label="裝備套裝">
                                    <el-radio-button v-for="o in EQUIP_SETS" :key="o.id" :value="o.id">{{ o.label }}</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div class="field-hint">暮光：通用額外 +5%；日月：依覆蓋率算平均；戶外：連續攻擊 200% → 230%、要害貫通 15% → 18%。</div>
                            <template v-if="settings.equipSet === 'sunMoon'">
                                <div class="field-row">
                                    <label class="field-label">平均幾秒攻擊一次</label>
                                    <el-input-number v-model="settings.sunMoonTriggerSeconds" :min="1" :max="60" :step="1" size="small" class="field-select-sm" aria-label="日月效果平均幾秒攻擊一次" />
                                    <span class="switch-label">秒（每秒最多觸發 1 次，所以最低 1 秒）</span>
                                </div>
                                <div class="field-hint">
                                    覆蓋率：太陽 {{ fmtPct(sunMoonCoverage.sun) }}、月亮 {{ fmtPct(sunMoonCoverage.moon) }}、日蝕 {{ fmtPct(sunMoonCoverage.eclipse) }}。
                                    平均加成：魔法攻擊 +{{ fmtRatio(sunMoonBonus.magicAttack) }}（已計入最終魔攻）、通用額外 +{{ fmtRatio(sunMoonBonus.extraDamagePercent) }}%。
                                    面板魔法攻擊力請填沒有月亮／日蝕時的數值。
                                </div>
                            </template>

                            <div class="field-section-label">J 秘法額外（只有秘法技能）</div>
                            <div class="field-row">
                                <label class="field-label">秘法覺醒等級</label>
                                <el-input-number v-model="settings.awakeningLevel" :min="0" :max="ARCANA_AWAKENING_MAX_LEVEL" :precision="0" size="small" class="field-select-sm" aria-label="秘法覺醒等級" />
                                <span class="switch-label">被動：秘法額外傷害 +{{ fmtRatio(arcaneAwakeningPercent(settings.awakeningLevel)) }}%</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.arcaneExtra.crown" />
                                <span class="switch-label">不完美的空想王冠光環（+3%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">片段（每個 +1%）</label>
                                <el-input-number v-model="settings.arcaneExtra.fragments" :min="0" :max="3" :precision="0" size="small" class="field-select-sm" />
                            </div>
                            <div class="field-row">
                                <label class="field-label">四王硬幣 %</label>
                                <el-input-number v-model="settings.arcaneExtra.coinPercent" :min="0" :max="3" :step="0.15" :precision="2" size="small" class="field-select-sm" />
                            </div>

                            <div class="field-section-label">N 其他獨立加成（各自獨立相乘）</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.comboStrike.active" aria-label="特性：連續攻擊" />
                                <span class="switch-label">特性：連續攻擊（{{ comboStats.chance }}% 追加 {{ comboStats.damage }}%，+{{ comboStats.percent }}%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.comboStrike.chanceSet" aria-label="套裝效果：連續攻擊發動機率 6%" />
                                <span class="switch-label">套裝效果：連續攻擊發動機率 5% → 6%</span>
                            </div>
                            <div class="field-hint">死亡烙印、幸運草標記、倒吊人、洞察之眼等「所受傷害增加」改在「破防」分頁設定。</div>
                            <div class="field-row">
                                <label class="field-label">要害貫通</label>
                                <el-radio-group v-model="settings.independent.vitalPiercePercent" size="small">
                                    <el-radio-button v-for="v in VITAL_PIERCE_OPTIONS" :key="v" :value="v">{{ v ? `${v}%` : "無" }}</el-radio-button>
                                </el-radio-group>
                                <span v-if="settings.independent.vitalPiercePercent" class="switch-label">目前採計 {{ vitalPiercePercent(settings) }}%，穿刺等級 +1（穿刺欄位不用再加）；無法與狀態支援並用</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.independent.glow" />
                                <span class="switch-label">威光（+5%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.independent.sensePotion" />
                                <span class="switch-label">感應藥水（+3%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.independent.combatService" />
                                <span class="switch-label">戰鬥服務（+1%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.independent.vipService" />
                                <span class="switch-label">VIP 服務（+1%）</span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">其他 %</label>
                                <el-input-number v-model="settings.independent.otherPercent" :min="0" :max="100" :step="0.5" :precision="1" size="small" class="field-select-sm" />
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 技能設定 -->
                    <el-tab-pane label="技能設定" name="skill">
                        <div class="tab-body">
                            <div class="field-section-label">魔法陣（最多 {{ MAGIC_CIRCLE_LIMIT }} 個，目前 {{ selectedCircleCount }} 個）</div>
                            <div v-for="m in MAGIC_CIRCLE_OPTIONS" :key="m.key" class="field-row">
                                <el-checkbox
                                    :model-value="settings.magicCircles[m.key] > 0"
                                    :disabled="settings.magicCircles[m.key] === 0 && selectedCircleCount >= MAGIC_CIRCLE_LIMIT"
                                    @change="toggleCircle(m.key, !!$event)"
                                />
                                <span class="switch-label circle-label">{{ m.label }}（{{ m.perLevel }}／級）</span>
                                <el-input-number
                                    v-if="settings.magicCircles[m.key] > 0"
                                    v-model="settings.magicCircles[m.key]"
                                    :min="1"
                                    :max="MAGIC_CIRCLE_MAX_LEVEL"
                                    :precision="0"
                                    size="small"
                                    class="field-select-sm"
                                    :aria-label="`${m.label} 魔法陣等級`"
                                />
                            </div>

                            <div class="field-section-label">連續技卡片（精通區，秘法技能與組合魔法不吃）</div>
                            <div class="field-row">
                                <label class="field-label">裝備在</label>
                                <el-radio-group v-model="settings.comboCard.skill" size="small">
                                    <el-radio-button v-for="o in COMBO_CARD_SKILLS" :key="o.id" :value="o.id">{{ o.label }}</el-radio-button>
                                </el-radio-group>
                            </div>
                            <div v-if="settings.comboCard.skill !== 'none'" class="field-row">
                                <label class="field-label">連擊位置</label>
                                <el-select v-model="settings.comboCard.bonusPercent" size="small" class="field-select">
                                    <el-option v-for="o in COMBO_CARD_BONUS_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                                </el-select>
                            </div>

                            <div class="field-section-label">目標／環境</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.chainDebuff" />
                                <span class="switch-label">目標身上有閃電鏈（火焰／雷矢 +10%，龍焰 +30%）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.rain" />
                                <span class="switch-label">雷雨（+20%，只影響雷矢部分：單獨雷矢、組合魔法的雷矢、閃電鏈的雷矢部分；5 蓄加成與特別的夢幻之蝶不吃）</span>
                            </div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.iceSpearRange20" />
                                <span class="switch-label">冰刃爆發範圍 20 級（寒冰送葬中心衰減 0.82% → 0.71%）</span>
                            </div>
                        </div>
                    </el-tab-pane>

                    <!-- 破防 -->
                    <el-tab-pane label="破防" name="armorbreak">
                        <div class="tab-body">
                            <div class="field-row">
                                <el-checkbox v-model="settings.armorBreak.enabled" />
                                <span class="switch-label">
                                    套用破防結果到傷害計算（魔法側：保護減傷 {{ fmtPct(calcResult.armor.single) }}、所受傷害 +{{ fmtRatio(settings.armorBreak.damageTakenPercent) }}%、暴擊時通用額外傷害 +{{ fmtRatio(settings.armorBreak.critExtraPercent) }}%）
                                </span>
                            </div>
                            <div class="field-row">
                                <label class="field-label">穿刺等級</label>
                                <el-input-number v-model="settings.pierceLevel" :min="0" :max="11" :precision="0" size="small" class="field-select-sm" />
                                <span class="switch-label">目前實際 {{ magicPierceLevel(settings) }}（要害貫通 +1）；每級 −5 魔法保護（扣除怪物穿刺抵抗後最多採計 {{ NET_PIERCE_MAX }} 級）</span>
                            </div>
                            <div class="field-hint">
                                所受傷害增加（死神烙印、幸運草標記、倒吊人、洞察之眼等）與暴擊時通用額外傷害（銳利目光）都由這裡提供。秘法技能的技能部分（龍焰的火球、閃電鏈的雷矢、寒冰送葬的冰刃）穿刺效果加倍。
                            </div>
                        </div>
                        <div class="pb-embed">
                            <ProtectionBreakPanel single side="magic" storage-key="prot-break:magic" :pierce="magicPierceLevel(settings)" @result="onArmorBreakResult" />
                        </div>
                    </el-tab-pane>

                    <!-- 技能使用次數 -->
                    <el-tab-pane label="技能使用次數" name="usage">
                        <div class="tab-body">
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
                                                <img width="20" height="20" :src="getSkillIcon(row.imageId)" alt="" class="skill-icon-inline" />
                                                {{ row.label }}
                                            </td>
                                            <td>{{ row.locked ? "—" : fmtInt(row.damage) }}</td>
                                            <td>
                                                <el-input-number
                                                    v-model="settings.usage[row.id]"
                                                    :min="0"
                                                    :max="99999"
                                                    :precision="0"
                                                    :controls="false"
                                                    :disabled="!!row.locked"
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
                            <div class="field-section-label">最多 3 欄，各選一個存檔比較（未選＝目前設定）；技能使用次數和破防目標一律用目前的，穿刺等級用各存檔自己的</div>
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
                                                :class="{ 'comparison-best': !r.skills[i].locked && r.skills[i].damage === bestOf(comparisonResults.map((x) => (x.skills[i].locked ? 0 : x.skills[i].damage))) }"
                                            >
                                                {{ r.skills[i].locked ? "—" : fmtInt(r.skills[i].damage) }}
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
                            <div class="field-section-label">各項加 1 單位，相當多少「面板魔攻」，以及總輸出增幅（依目前設定與技能使用次數）</div>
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
                                            <th>等同面板魔攻</th>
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
                                                <td>{{ fmtRatio(r.equivalentAttack) }}</td>
                                                <td>{{ fmtGain(r.delta) }}</td>
                                            </tr>
                                        </template>
                                    </tbody>
                                </table>
                            </div>
                            <div class="field-hint">等同面板魔攻 = 該項的總輸出增幅 ÷ 面板魔攻 +1 的增幅（取 +100 的平均）。單位為「{{ EFFICIENCY_TOGGLE_UNIT }}」的是目前沒開的項目，數值為整組切換後的淨值（可能為負），和每 1 級／1% 不能直接比。已開啟、已達上限或沒有影響的項目不列出。</div>

                            <div class="field-section-label">套裝比較（暮光／日月／戶外，哪套最高）</div>
                            <SetCompareChart :settings="settings" :model="MAGIC_TRADEOFF" />

                            <div class="field-section-label">A／B 取捨（兩個提升項目哪個好、什麼時候該換）</div>
                            <StatTradeoffChart :settings="settings" :model="MAGIC_TRADEOFF" />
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
                    <div class="result-row">
                        <span class="result-label">
                            A 最終魔攻
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.magicAttack }}
                            </el-popover>
                        </span>
                        <span class="result-value">{{ fmtInt(calcResult.magicAttack) }}</span>
                    </div>
                    <div class="result-group-label">C 暴擊</div>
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
                    <div class="result-group-label">精通</div>
                    <div class="result-row">
                        <span class="result-label">
                            F 精通箭系魔法
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.boltMastery }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">+{{ fmtPct(calcResult.boltMastery) }}</span>
                    </div>
                    <div v-for="el in ELEMENTS" :key="el" class="result-row">
                        <span class="result-label">
                            G 精通{{ ELEMENT_LABELS[el] }}魔法
                            <el-popover v-if="el === 'fire'" trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.elementMastery }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">+{{ fmtPct(calcResult.elementMastery[el]) }}</span>
                    </div>
                    <div class="result-group-label">增傷</div>
                    <div class="result-row">
                        <span class="result-label">
                            H 才能額外
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.talentExtra }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">+{{ fmtPct(calcResult.talentExtra) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            I 通用額外
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.generalExtra }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">+{{ fmtPct(calcResult.generalExtra) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            J 秘法額外
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.arcaneExtra }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">+{{ fmtPct(calcResult.arcaneExtra) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">K 階級額外（武器評價）</span>
                        <span class="result-value sub">+{{ fmtPct(calcResult.rankExtra) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            L 黑魔連結
                            <el-popover trigger="click" :width="280" popper-class="detail-popover">
                                <template #reference><el-icon class="info-icon" aria-label="說明"><InfoFilled /></el-icon></template>
                                {{ RESULT_DETAILS.darkLink }}
                            </el-popover>
                        </span>
                        <span class="result-value sub">+{{ fmtPct(calcResult.darkLink) }}</span>
                    </div>
                    <div class="result-row">
                        <span class="result-label">
                            N 其他獨立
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

                <div class="util-copyrights">公式來源：玩家實測整理（含 26/09/10 潛伏點燃）。</div>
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
            <div class="field-hint skill-section-hint">只影響這裡的卡片顯示；技能使用次數與總輸出固定用期望值計算。</div>
            <div class="skill-grid">
                <div v-for="skill in cardSkills" :key="skill.id" class="skill-card" :class="{ 'skill-card-locked': skill.locked }">
                    <div class="skill-card-header">
                        <span class="skill-name">
                            <img width="24" height="24" :src="getSkillIcon(skill.imageId)" alt="" />
                            {{ skill.label }}
                        </span>
                        <span class="skill-damage">{{ skill.locked ? "—" : fmtInt(skill.damage) }}</span>
                    </div>
                    <div v-if="skill.locked" class="locked-badge">🔒 {{ skill.locked }}</div>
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
.magic-calc {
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
.circle-label {
    width: 180px;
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
.skill-icon-inline {
    display: inline-block;
    vertical-align: middle;
    margin-right: 0.3rem;
    border-radius: 4px;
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
.skill-card-locked {
    opacity: 0.6;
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
