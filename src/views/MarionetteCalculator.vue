<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { InfoFilled } from "@element-plus/icons-vue";
import {
    ACT_FIELDS,
    DAKOTA_PERCENT,
    EFFICIENCY_TOGGLE_UNIT,
    EVENT_BUFF_STATS,
    HANDLES,
    MAGIC_CIRCLE_MAX_LEVEL,
    MARIONETTE_TRADEOFF,
    OGHAM_COMBOS,
    OGHAM_COMBO_LEVELS,
    OGHAM_FIELDS,
    REFORGE_MAX_LEVEL,
    RELIC_FIELDS,
    RELIC_MAX_LEVEL,
    ROAR_BASE_PERCENT,
    ROAR_REFORGE_STEP,
    SKILL_IDS,
    STATUS_SUPPORT_PERCENT,
    STRENGTH_GATHER_PERCENT,
    TRACKING_HITS,
    USAGE_SAMPLES,
    WIRE_DEBUFF_PERCENT,
    averageInterludePuppets,
    calculateCritRate,
    calculateDirty,
    calculateEfficiency,
    calculateFinalIncrease,
    calculateMarionette,
    calculateOutput,
    createDefaultSettings,
    effectivePierce,
    handleOf,
    marionetteComboStrike,
    mergeSettings,
    raceSkillInfo,
    vitalPiercePercent,
    type EfficiencyRow,
    type MarionetteSettings,
    type SkillResult,
} from "../data/marionetteCalculator";
import { cylinderReformRCrit, CYLINDER_REFORM_R_STAGES, WEAPON_EXTRA_OPTIONS } from "../data/alchemyCalculator";
import {
    ARCANA_AWAKENING_EXTRA_PER_LEVEL,
    ARCANA_AWAKENING_MAX_LEVEL,
    CRITICAL_DAMAGE_SET_BONUS,
    CRITICAL_RATE_ITEM_BONUS,
    EQUIP_SETS,
    PET_BONUS_OPTIONS,
    TRANSFORMATION_OPTIONS,
    calculateSunMoonBonus,
} from "../data/mabinogiCombat";
import { CHARACTER_BUILDS, SPECIAL_REFORM_STAGE_COUNT, TRANSFORMATION_REFORGE_LEVEL_OPTIONS, specialReformSExtra } from "../data/shieldKnightCalculator";
import { ergGrades, ERG_MAX_LEVEL } from "../data/erg";
import { SHARP_LEVEL_MAX } from "../utils/protectionCompare";
import { getSkillIcon } from "../utils/image";
import EventBuffList from "../components/EventBuffList.vue";
import ShareSettings from "../components/ShareSettings.vue";
import SetCompareChart from "../components/SetCompareChart.vue";
import StatTradeoffChart from "../components/StatTradeoffChart.vue";
import ProtectionBreakPanel from "../components/ProtectionBreakPanel.vue";
import { useAccountSync } from "../composables/useAccountSync";

const AUTOSAVE_KEY = "marionette_calc_autosave_v1";
const PRESET_KEY = "marionette_calc_presets_v1";
interface Preset {
    name: string;
    data: unknown;
}

function readJson(key: string): unknown {
    try {
        return JSON.parse(localStorage.getItem(key) ?? "null");
    } catch {
        return null;
    }
}
function writeJson(key: string, value: unknown): boolean {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        return false;
    }
}

const settings = reactive<MarionetteSettings>(mergeSettings(readJson(AUTOSAVE_KEY)));
type ArmorBreakResult = { protBeforePierce: number; pierceResist: number; damageTakenPercent: number; critDamagePercent: number };
// 讀取存檔會蓋掉 armorBreak，留一份破防面板的最新結果，讀檔後再套回去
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
function load(data: unknown) {
    Object.assign(settings, mergeSettings(data));
    if (latestArmorBreak) onArmorBreakResult(latestArmorBreak);
}
watch(settings, () => writeJson(AUTOSAVE_KEY, settings), { deep: true });

const storedPresets = readJson(PRESET_KEY);
const presets = ref<Preset[]>(Array.isArray(storedPresets) ? storedPresets.filter((p) => typeof p?.name === "string" && p.data) : []);
const presetName = ref("");
function saveLocalPresets() {
    if (!writeJson(PRESET_KEY, presets.value)) ElMessage.error("瀏覽器無法儲存，請檢查儲存空間或隱私設定");
}
// 人偶存檔以名稱識別（同名會覆蓋），合併時同名以本機為準
const accountSync = useAccountSync(
    "marionette_calc_presets",
    presets,
    (local, remote) => [...remote.filter((r) => !local.some((l) => l.name === r.name)), ...local],
    saveLocalPresets,
);
function persistPresets() {
    saveLocalPresets();
    accountSync.push();
}
function savePreset() {
    const name = presetName.value.trim() || `配置 ${presets.value.length + 1}`;
    const data = JSON.parse(JSON.stringify(settings));
    const existing = presets.value.find((p) => p.name === name);
    if (existing) existing.data = data;
    else presets.value.push({ name, data });
    presetName.value = "";
    persistPresets();
}
function deletePreset(index: number) {
    compareNames.value = compareNames.value.filter((n) => n !== presets.value[index].name);
    presets.value.splice(index, 1);
    persistPresets();
}

const activeTab = ref("attack");
const showCrit = ref(true);
const expanded = reactive<Record<string, boolean>>({});

const handle = computed(() => handleOf(settings.handle));
const setText = computed(() => (handle.value.setAct7 ? `第七幕最終傷害 +${handle.value.setAct7}%` : `第二幕最終傷害 +${handle.value.setAct2}%`));
const transformation = computed(() => {
    const id = CHARACTER_BUILDS.find((b) => b.id === settings.characterBuildId)?.transformationId;
    return TRANSFORMATION_OPTIONS.find((t) => t.id === id) ?? TRANSFORMATION_OPTIONS[0];
});
const oghamCombo = computed(() => OGHAM_COMBOS.find((c) => c.id === settings.oghamCombo.id));
const OGHAM_COMBO_HINTS = {
    crescendo: "以疊滿 3 層計：(採計比例 + 每層 %) × 3。8 級疊滿已實測，其他等級依遊戲說明。",
    ensemble: "9 級已實測，5～8 級依遊戲說明。冷卻由 4 秒變 8 秒，比較輸出時請一併調整重拍的使用次數，可在「技能使用次數」套用樣本。",
    trap: "持續 3 秒、每秒 1 下，以 3 下全中計。台服尚未開放，依韓服說明計算，未實測。冷卻同樣是 10 秒，使用次數不用改。",
};
const race = computed(() => raceSkillInfo(settings));
const dirty = computed(() => calculateDirty(settings));
const comboStrike = computed(() => marionetteComboStrike(settings));
const sunMoon = computed(() => calculateSunMoonBonus({ sunMoonActive: settings.equipSet === "sunMoon", sunMoonTriggerSeconds: settings.sunMoonTriggerSeconds }));
// 特殊改造 R 與 S 只能擇一，切換種類時把另一種歸零
const reformKind = computed({
    get: () => (settings.crit.reformS > 0 ? "S" : settings.crit.reformR > 0 ? "R" : "none"),
    set: (kind: "none" | "R" | "S") => {
        const stage = settings.crit.reformS || settings.crit.reformR || 7;
        settings.crit.reformR = kind === "R" ? stage : 0;
        settings.crit.reformS = kind === "S" ? stage : 0;
    },
});
const result = computed(() => calculateMarionette(settings));
const damageOf = (hit: { noCrit: number; crit: number }) => (showCrit.value ? hit.crit : hit.noCrit);
const headline = (skill: SkillResult) => (skill.sum ? skill.hits.reduce((sum, h) => sum + damageOf(h), 0) : damageOf(skill.hits[0]));
const output = computed(() => calculateOutput(settings));
const PUPPET_COUNTS = [
    { key: "one", label: "1 具" },
    { key: "two", label: "2 具" },
    { key: "three", label: "3 具" },
] as const;
const matchesUsage = (counts: MarionetteSettings["usage"]) => SKILL_IDS.every((id) => settings.usage[id] === counts[id]);
/** 套用次數樣本：整組取代；自己填過的次數先確認 */
async function applyUsageSample(sample: (typeof USAGE_SAMPLES)[number]) {
    const untouched = [createDefaultSettings().usage, ...USAGE_SAMPLES.map((x) => x.counts)].some(matchesUsage);
    if (!untouched) {
        try {
            await ElMessageBox.confirm(`要用「${sample.label}」樣本取代目前的技能使用次數嗎？`, "套用樣本", { type: "warning", confirmButtonText: "取代", cancelButtonText: "取消" });
        } catch {
            return;
        }
    }
    Object.assign(settings.usage, sample.counts);
}
const usageComboMismatch = computed(() => USAGE_SAMPLES.find((x) => matchesUsage(x.counts) && x.comboId !== settings.oghamCombo.id));

// ── 裝備比較：目前設定 + 最多 3 個存檔，使用次數與目標（破防）一律用目前的 ──
const compareNames = ref<string[]>([]);
const compareColumns = computed(() => [
    { name: "目前設定", ...output.value },
    ...presets.value.filter((p) => compareNames.value.includes(p.name)).map((p) => ({ name: p.name, ...calculateOutput({ ...mergeSettings(p.data), armorBreak: settings.armorBreak, interludePuppets: settings.interludePuppets }, settings.usage) })),
]);
const bestTotal = computed(() => Math.max(...compareColumns.value.map((c) => c.total)));
const fmtGain = (ratio: number) => `${ratio >= 0 ? "+" : ""}${(ratio * 100).toFixed(2)}%`;

// ── 傷害效益（只在分頁開啟時計算） ──
const efficiencyRows = computed(() => (activeTab.value === "efficiency" ? calculateEfficiency(settings) : []));
const efficiencySortByGain = ref(false);
const efficiencyTopN = ref(0);
const efficiencyGroups = computed(() => {
    if (efficiencySortByGain.value) {
        const sorted = [...efficiencyRows.value].sort((a, b) => b.gain - a.gain);
        return [{ label: "依總輸出增幅排序", rows: efficiencyTopN.value ? sorted.slice(0, efficiencyTopN.value) : sorted }];
    }
    const map = new Map<string, EfficiencyRow[]>();
    for (const row of efficiencyRows.value) map.set(row.group, [...(map.get(row.group) ?? []), row]);
    return [...map].map(([label, rows]) => ({ label, rows }));
});

const groups = computed(() => [
    { label: "人偶術技能", skills: result.value.skills.filter((s) => !s.arcane) },
    { label: "秘法技能", skills: result.value.skills.filter((s) => s.arcane) },
]);
const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => Math.round(n).toLocaleString("zh-Hant");
</script>

<template>
    <div class="puppet-calc">
        <h1 class="page-title">
            <span class="text-gradient">人偶傷害計算器</span>
            <span class="page-subtitle">旋律人偶師：面板與裝備 → 人偶攻擊力 → 各技能最大傷害</span>
        </h1>

        <div class="layout">
            <div class="form-panel">
                <el-card class="box">
                    <div class="row">
                        <el-input v-model="presetName" placeholder="配置名稱（同名會覆蓋）" size="small" maxlength="40" class="grow" aria-label="配置名稱" @keyup.enter="savePreset" />
                        <el-button type="primary" size="small" @click="savePreset">儲存目前設定</el-button>
                        <el-button size="small" plain @click="load(null)">重置設定</el-button>
                    </div>
                    <div class="row preset">
                        <ShareSettings calc-id="marionette" :settings="settings" :create-defaults="createDefaultSettings" note="破防組合不會跟著分享，會沿用你目前「目標與破防」分頁的選擇。" @import="load" />
                    </div>
                    <div v-for="(p, i) in presets" :key="p.name" class="row preset">
                        <span class="grow">{{ p.name }}</span>
                        <el-button size="small" plain @click="load(p.data)">讀取</el-button>
                        <el-button size="small" type="danger" plain :aria-label="`刪除 ${p.name}`" @click="deletePreset(i)">✕</el-button>
                    </div>
                </el-card>

                <el-tabs v-model="activeTab" type="border-card" class="tabs">
                    <el-tab-pane label="角色與攻擊力" name="attack">
                        <h2 class="section">角色面板</h2>
                        <label class="row">
                            <span class="label">面板最大傷害</span>
                            <el-input-number v-model="settings.panelMaxDamage" :min="0" :max="99999" :precision="0" :value-on-clear="0" size="small" aria-label="面板最大傷害" />
                        </label>
                        <p class="hint">拿著手把、開啟旋律人偶師秘法時的角色最大傷害（不是人偶的）。請填沒有下列髒髒加成與攻擊係數時的數值。</p>
                        <el-checkbox v-model="settings.sync10">秘法同步 10</el-checkbox>
                        <p class="hint">戰場的序曲有一半套用到人偶，並觸發甦醒的生命（人偶攻擊力 +60、人偶打的招通用額外 +10%）；回聲人偶追加 500%。</p>

                        <h2 class="section">種族與變身</h2>
                        <label class="row">
                            <span class="label">種族與變身</span>
                            <el-select v-model="settings.characterBuildId" size="small" style="width: 240px" aria-label="種族與變身">
                                <el-option v-for="b in CHARACTER_BUILDS" :key="b.id" :value="b.id" :label="b.label" />
                            </el-select>
                        </label>
                        <el-checkbox v-model="settings.raceSkill" :disabled="!race.percent">種族特殊技能 {{ race.skillName }}（{{ race.description }}{{ race.percent ? "" : "，人偶術不適用" }}）</el-checkbox>

                        <h2 class="section">髒髒最大傷害</h2>
                        <el-checkbox v-model="settings.dirty.included">面板最大傷害已計入以下加成（不重複計算）</el-checkbox>
                        <el-checkbox-group v-model="settings.dirty.petIds" :disabled="settings.dirty.included" aria-label="寵物加成">
                            <el-checkbox v-for="p in PET_BONUS_OPTIONS" :key="p.id" :value="p.id">{{ p.label }}（+{{ p.bonus }}）</el-checkbox>
                        </el-checkbox-group>
                        <label class="row">
                            <span class="label">辦桌</span>
                            <el-input-number v-model="settings.dirty.banquet" :min="0" :max="999" :precision="0" :value-on-clear="0" :disabled="settings.dirty.included" size="small" aria-label="辦桌最大傷害" />
                        </label>
                        <label class="row">
                            <span class="label">聖水最大傷害合計</span>
                            <el-input-number v-model="settings.dirty.holyWater" :min="0" :max="240" :precision="0" :value-on-clear="0" :disabled="settings.dirty.included" size="small" aria-label="聖水最大傷害合計" />
                            <span class="hint">8 個部位相加，每個最多 30；人偶大傷的聖水填在「武器」分頁</span>
                        </label>
                        <div class="row">
                            <el-checkbox v-model="settings.dirty.transformation" :disabled="settings.dirty.included || transformation.id === 'none'">變身中：{{ transformation.label }}（固定 +{{ transformation.baseDamage }}）</el-checkbox>
                            <el-select v-if="settings.dirty.transformation && transformation.id !== 'none'" v-model="settings.dirty.transformationReforge" :disabled="settings.dirty.included" size="small" style="width: 150px" aria-label="變身細工等級">
                                <el-option v-for="o in TRANSFORMATION_REFORGE_LEVEL_OPTIONS" :key="o.value" :value="o.value" :label="o.label" />
                            </el-select>
                        </div>
                        <p class="hint">髒髒最大傷害合計：+{{ dirty.total }}{{ settings.dirty.included ? "（面板已計入，不另外加）" : "" }}</p>

                        <h2 class="section">活動 Buff</h2>
                        <p class="hint">每次活動的項目不同，自行新增；不要和面板或其他欄位重複填。</p>
                        <EventBuffList v-model="settings.eventBuffs" :stats="EVENT_BUFF_STATS" />

                        <h2 class="section">攻擊係數</h2>
                        <el-checkbox v-model="settings.buffs.potion">物理攻擊力增加藥水（×1.2，也會放大下列加成）</el-checkbox>
                        <el-checkbox v-model="settings.buffs.statusSupport">狀態支援（+{{ STATUS_SUPPORT_PERCENT }}%）{{ settings.final.vitalPierce ? "：要害貫通生效期間無效" : "" }}</el-checkbox>
                        <el-checkbox v-model="settings.buffs.strengthGather">力量團聚（+{{ STRENGTH_GATHER_PERCENT }}%）</el-checkbox>
                        <label class="row">
                            <span class="label">戰場的序曲 %</span>
                            <el-input-number v-model="settings.buffs.battlefieldPercent" :min="0" :max="200" :step="0.1" :precision="2" :value-on-clear="0" size="small" aria-label="戰場的序曲 %" />
                            <span class="hint">沒有填 0</span>
                        </label>
                        <div class="row">
                            <el-checkbox v-model="settings.buffs.roar">戰場上的狂吼（{{ ROAR_BASE_PERCENT }}% + 細工每級 {{ ROAR_REFORGE_STEP }}%）</el-checkbox>
                            <el-input-number v-if="settings.buffs.roar" v-model="settings.buffs.roarReforge" :min="0" :max="25" :precision="0" :value-on-clear="0" size="small" aria-label="樂器演奏細工等級" />
                            <span v-if="settings.buffs.roar" class="hint">樂器演奏細工等級</span>
                        </div>
                        <p class="hint">藥水、力量團聚、變身與種族技能依通用公式計算，對人偶尚未實測。</p>
                    </el-tab-pane>

                    <el-tab-pane label="武器" name="handle">
                        <h2 class="section">手把</h2>
                        <el-select v-model="settings.handle" size="small" class="wide" aria-label="手把">
                            <el-option v-for="h in HANDLES" :key="h.id" :value="h.id" :label="h.label" />
                        </el-select>
                        <label v-if="settings.handle === 'other'" class="row">
                            <span class="label">手把本身人偶大傷</span>
                            <el-input-number v-model="settings.handleDamage" :min="0" :max="999" :precision="0" :value-on-clear="0" size="small" aria-label="手把本身人偶大傷" />
                        </label>
                        <p v-if="handle.act2" class="hint">手把本身：第二幕最終傷害 +{{ handle.act2 }}%。</p>
                        <el-checkbox v-if="settings.handle !== 'other'" v-model="settings.handleSet">套裝效果（{{ setText }}）</el-checkbox>

                        <h2 class="section">聚能／黑暗聚能</h2>
                        <div class="row">
                            <el-select v-model="settings.erg.grade" size="small" style="width: 130px" aria-label="聚能階段">
                                <el-option v-for="g in ergGrades" :key="g.value" :value="g.value" :label="g.label" />
                            </el-select>
                            <el-input-number v-model="settings.erg.level" :min="0" :max="ERG_MAX_LEVEL" :precision="0" :value-on-clear="0" size="small" aria-label="聚能等級" />
                            <span class="hint">{{ settings.erg.grade === "dark" ? "黑暗聚能等級" : "聚能等級，0 = 沒有聚能" }}</span>
                        </div>
                        <p class="hint">有黑暗聚能請把階段改選「黑暗聚能」，等級填黑暗聚能的等級：人偶攻擊力同 S 級 50，第七幕倍率每級 +7%（壯麗終曲也會跟著提高）。</p>

                        <h2 class="section">人偶大傷</h2>
                        <label class="row">
                            <span class="label">賦予與聖水合計</span>
                            <el-input-number v-model="settings.puppetEnchant" :min="0" :max="9999" :precision="0" :value-on-clear="0" size="small" aria-label="人偶大傷 賦予與聖水合計" />
                        </label>
                        <div class="row">
                            <span class="label">
                                細工、歐甘等其他
                                <el-popover trigger="click" :width="280">
                                    <template #reference>
                                        <button type="button" class="info" aria-label="細工、歐甘等其他 說明"><el-icon><InfoFilled /></el-icon></button>
                                    </template>
                                    細工為身體的人偶大傷和手套的連結時增加人偶大傷
                                </el-popover>
                            </span>
                            <el-input-number v-model="settings.puppetOther" :min="0" :max="9999" :precision="0" :value-on-clear="0" size="small" aria-label="人偶大傷 其他合計" />
                        </div>
                        <template v-if="handle.spirit">
                            <label class="row">
                                <span class="label">精靈武器人偶攻擊力</span>
                                <el-input-number v-model="settings.spiritAttack" :min="0" :max="70" :precision="0" :value-on-clear="0" size="small" aria-label="精靈武器人偶攻擊力" />
                            </label>
                            <p class="hint">精靈養成 5 級 30 + 精靈控制 5 級「基本力量的 4%，上限 40」。面板不顯示，但會加進傷害。沒有精靈武器填 0。</p>
                        </template>
                        <p v-else class="hint">這把手把沒有精靈武器：不計人偶攻擊力 70、精靈打磨暴擊傷害、弱點分析與狂暴化。</p>
                    </el-tab-pane>

                    <el-tab-pane label="暴擊與額外傷害" name="extra">
                        <h2 class="section">暴擊率</h2>
                        <label class="row">
                            <span class="label">暴擊率基準值 %</span>
                            <el-input-number v-model="settings.critRatePercent" :min="0" :max="100" :value-on-clear="0" size="small" aria-label="暴擊率基準值 %" />
                            <span class="hint">對目標的實際暴擊率</span>
                        </label>
                        <el-checkbox v-model="settings.critRateItem">浪漫農場卡莉亞赫的結界模型（暴擊率上限 +{{ CRITICAL_RATE_ITEM_BONUS }}%）</el-checkbox>
                        <p class="hint">暴擊率合計 {{ round2(calculateCritRate(settings)) }}%，只影響總輸出、裝備比較與傷害效益。</p>

                        <h2 class="section">暴擊傷害</h2>
                        <el-checkbox v-model="settings.crit.skillR1">暴擊技能 R1（+150%）</el-checkbox>
                        <div class="row">
                            <span class="label">手把特殊改造</span>
                            <el-radio-group v-model="reformKind" size="small" aria-label="手把特殊改造種類">
                                <el-radio-button value="none">無</el-radio-button>
                                <el-radio-button value="R">R（暴擊傷害）</el-radio-button>
                                <el-radio-button value="S">S（追加傷害）</el-radio-button>
                            </el-radio-group>
                            <el-select v-if="reformKind === 'R'" v-model="settings.crit.reformR" size="small" style="width: 150px" aria-label="特殊改造 R 階段">
                                <el-option v-for="n in CYLINDER_REFORM_R_STAGES" :key="n" :value="n" :label="`R${n}（+${cylinderReformRCrit(n)}%）`" />
                            </el-select>
                            <el-select v-if="reformKind === 'S'" v-model="settings.crit.reformS" size="small" style="width: 150px" aria-label="特殊改造 S 階段">
                                <el-option v-for="n in SPECIAL_REFORM_STAGE_COUNT" :key="n" :value="n" :label="`S${n}（+${specialReformSExtra(n)}%）`" />
                            </el-select>
                        </div>
                        <p class="hint">R 與 S 只能擇一。S 的最大傷害已含在面板裡，這裡只算追加傷害（加進額外傷害）。</p>
                        <label class="row">
                            <span class="label">暴擊傷害套裝</span>
                            <el-select v-model="settings.crit.setTier" size="small" style="width: 180px" aria-label="暴擊傷害套裝">
                                <el-option v-for="(v, k) in CRITICAL_DAMAGE_SET_BONUS" :key="k" :value="k" :label="v ? `+${v}%` : '無'" />
                            </el-select>
                        </label>
                        <el-checkbox v-model="settings.crit.grade">戰鬥系一代宗師全取得（+10%）</el-checkbox>
                        <el-checkbox v-model="settings.crit.spirit" :disabled="!handle.spirit">精靈武器 精靈打磨（+15%）</el-checkbox>
                        <el-checkbox v-model="settings.crit.totem">艾爾班訓練所圖騰（+5%）</el-checkbox>
                        <label class="row">
                            <span class="label">娃娃背包 %</span>
                            <el-input-number v-model="settings.crit.dollBag" :min="0" :max="5" :value-on-clear="0" size="small" aria-label="娃娃背包 %" />
                        </label>
                        <label class="row">
                            <span class="label">農場模型 %</span>
                            <el-input-number v-model="settings.crit.farm" :min="0" :max="17" :value-on-clear="0" size="small" aria-label="農場模型 %" />
                        </label>
                        <label class="row">
                            <span class="label">稱號 %</span>
                            <el-input-number v-model="settings.crit.title" :min="0" :max="3" :value-on-clear="0" size="small" aria-label="稱號 %" />
                        </label>
                        <label class="row">
                            <span class="label">聖水暴擊傷害合計 %</span>
                            <el-input-number v-model="settings.crit.holyWater" :min="0" :max="32" :value-on-clear="0" size="small" aria-label="聖水暴擊傷害合計 %" />
                            <span class="hint">8 個部位相加，每個最多 4%</span>
                        </label>
                        <label class="row">
                            <span class="label">布里萊赫的硬幣 %</span>
                            <el-input-number v-model="settings.crit.coin" :min="0" :max="10" :value-on-clear="0" size="small" aria-label="布里萊赫的硬幣 %" />
                            <span class="hint">1～10%</span>
                        </label>
                        <el-checkbox v-model="settings.crit.assassin">刺客服裝效果發動中（+12%，20 秒）</el-checkbox>
                        <label class="row">
                            <span class="label">其他合計 %</span>
                            <el-input-number v-model="settings.crit.other" :min="0" :max="500" :value-on-clear="0" size="small" aria-label="其他暴擊傷害合計 %" />
                        </label>
                        <p class="hint">上面沒有列出的來源。之前把農場、稱號、硬幣等合計填在這裡的，不用再填上面的欄位。</p>
                        <label class="row">
                            <span class="label">人偶暴擊傷害增加 %</span>
                            <el-input-number v-model="settings.crit.puppet" :min="0" :max="500" :value-on-clear="0" size="small" aria-label="人偶暴擊傷害增加 %" />
                        </label>
                        <p class="hint">套裝效果，弦音編織不吃，其他技能都吃。合計：角色 {{ round2(result.crit.character) }}%、人偶 {{ round2(result.crit.puppet) }}%（含基礎 100%）。</p>

                        <h2 class="section">額外傷害</h2>
                        <label v-for="w in [{ key: 'weaponMain', label: '武器額外 主手 %' }, { key: 'weaponOff', label: '武器額外 副手 %' }] as const" :key="w.key" class="row">
                            <span class="label">{{ w.label }}</span>
                            <el-input-number v-model="settings.extra[w.key]" :min="0" :max="200" :value-on-clear="0" size="small" :aria-label="w.label" />
                            <el-button v-for="v in WEAPON_EXTRA_OPTIONS" :key="v" size="small" text @click.prevent="settings.extra[w.key] = v">{{ v }}</el-button>
                        </label>
                        <label class="row">
                            <span class="label">稱號 %</span>
                            <el-input-number v-model="settings.extra.title" :min="0" :max="1" :step="0.1" :value-on-clear="0" size="small" aria-label="額外傷害 稱號 %" />
                        </label>
                        <label class="row">
                            <span class="label">圖騰 %</span>
                            <el-input-number v-model="settings.extra.totem" :min="0" :max="1" :step="0.1" :value-on-clear="0" size="small" aria-label="額外傷害 圖騰 %" />
                        </label>
                        <label class="row">
                            <span class="label">農場模型 %</span>
                            <el-input-number v-model="settings.extra.farm" :min="0" :max="5" :value-on-clear="0" size="small" aria-label="額外傷害 農場模型 %" />
                        </label>
                        <div class="row">
                            <span class="label">裝備套裝（擇一）</span>
                            <el-radio-group v-model="settings.equipSet" size="small" aria-label="裝備套裝">
                                <el-radio-button v-for="e in EQUIP_SETS" :key="e.id" :value="e.id">{{ e.label }}</el-radio-button>
                            </el-radio-group>
                        </div>
                        <p class="hint">暮光：額外傷害 +5%；日月：隨機發動，以平均值計入總輸出；戶外：連續攻擊 200% → 230%、要害貫通 15% → 18%。</p>
                        <template v-if="settings.equipSet === 'sunMoon'">
                        <label class="row">
                            <span class="label">平均幾秒攻擊一次</span>
                            <el-input-number v-model="settings.sunMoonTriggerSeconds" :min="1" :max="60" :value-on-clear="1" size="small" aria-label="平均幾秒攻擊一次" />
                        </label>
                            <p class="hint">平均加成：最大傷害 +{{ round2(sunMoon.maxDamage) }}、額外傷害 +{{ round2(sunMoon.extraDamagePercent) }}%。技能最大傷害不含這項平均加成。</p>
                        </template>
                        <el-checkbox v-model="settings.extra.hymn">聖詠演奏（戰場的序曲 % 的 10% 加進額外傷害）</el-checkbox>
                        <label class="row">
                            <span class="label">其他合計 %</span>
                            <el-input-number v-model="settings.extra.general" :min="0" :max="200" :value-on-clear="0" size="small" aria-label="額外傷害 其他合計 %" />
                        </label>
                        <p class="hint">額外傷害合計 {{ round2(result.general) }}%（不含武器額外與甦醒的生命）。之前填的通用額外保留在「其他合計」，不用再填上面的欄位。</p>

                        <h2 class="section">秘法額外傷害（只影響秘法技能）</h2>
                        <el-checkbox v-model="settings.arcaneSources.crown">不完美的空想王冠光環（+3%）</el-checkbox>
                        <label class="row">
                            <span class="label">布里萊赫的硬幣 %</span>
                            <el-input-number v-model="settings.arcaneSources.coin" :min="0" :max="3" :step="0.15" :precision="2" :value-on-clear="0" size="small" aria-label="秘法額外 布里萊赫的硬幣 %" />
                            <span class="hint">0.15～3%</span>
                        </label>
                        <label class="row">
                            <span class="label">遺物接尾賦予數量</span>
                            <el-input-number v-model="settings.arcaneSources.relicSuffix" :min="0" :max="3" :precision="0" :value-on-clear="0" size="small" aria-label="遺物接尾賦予數量" />
                            <span class="hint">穆利亞斯的遺物，每個 +1%</span>
                        </label>
                        <label class="row">
                            <span class="label">秘法覺醒等級</span>
                            <el-input-number v-model="settings.awakeningLevel" :min="0" :max="ARCANA_AWAKENING_MAX_LEVEL" :precision="0" :value-on-clear="0" size="small" aria-label="秘法覺醒等級" />
                            <span class="hint">每級 +{{ ARCANA_AWAKENING_EXTRA_PER_LEVEL }}%</span>
                        </label>
                        <label class="row">
                            <span class="label">其他合計 %</span>
                            <el-input-number v-model="settings.extra.arcane" :min="0" :max="200" :value-on-clear="0" size="small" aria-label="秘法額外 其他合計 %" />
                        </label>
                        <p class="hint">秘法額外傷害合計 {{ round2(result.arcaneExtra) }}%。</p>

                        <h2 class="section">才能額外傷害（弦音編織不吃）</h2>
                        <el-checkbox v-model="settings.weakness" :disabled="!handle.spirit">弱點分析（+10%）</el-checkbox>
                        <el-checkbox v-model="settings.berserk" :disabled="!handle.spirit">狂暴化（+10%，目標生命值 30% 以下）</el-checkbox>
                        <label class="row">
                            <span class="label">精靈武器實體化 %</span>
                            <el-input-number v-model="settings.materializePercent" :min="0" :max="25" :value-on-clear="0" size="small" aria-label="精靈武器實體化 %" />
                        </label>
                        <p class="hint">基本 10%，沒開填 0。施放後再換手把，效果仍在。</p>
                        <label class="row">
                            <span class="label">其他才能額外 %</span>
                            <el-input-number v-model="settings.extra.talentOther" :min="0" :max="200" :value-on-clear="0" size="small" aria-label="其他才能額外 %" />
                        </label>

                        <h2 class="section">最終增加傷害（乘算）</h2>
                        <el-checkbox v-model="settings.vip">戰鬥服務 buff（VIP，+1%）</el-checkbox>
                        <el-checkbox v-model="settings.final.dakota">達可達的強力威光（+{{ DAKOTA_PERCENT }}%，只有弦音編織和間奏斬擊吃得到）</el-checkbox>
                        <el-checkbox v-model="settings.craftsman">名匠的研磨劑（+3%）</el-checkbox>
                        <el-checkbox v-model="settings.final.vitalPierce">要害貫通（+{{ vitalPiercePercent(settings) }}%，銳利等級 +1；無法與狀態支援並用）</el-checkbox>
                        <el-checkbox v-model="settings.final.comboStrike">特性：連續攻擊（被動，{{ comboStrike.chance }}% 機率追加 {{ comboStrike.damage }}% 傷害，期望值 +{{ round2(comboStrike.percent) }}%）</el-checkbox>
                        <el-checkbox v-if="settings.final.comboStrike" v-model="settings.final.comboStrikeChance">連續攻擊發動機率套裝效果（5% → 6%）</el-checkbox>
                        <p class="hint">最終增加傷害倍率 ×{{ calculateFinalIncrease(settings).toFixed(4) }}（不含威光）。連續攻擊只計入總輸出，不含在技能最大傷害裡。要害貫通、連續攻擊依通用公式計算，對人偶尚未實測。</p>
                        <el-checkbox v-model="settings.wireDebuff">目標有弦音編織減益（人偶打的招 +{{ WIRE_DEBUFF_PERCENT }}%）</el-checkbox>
                    </el-tab-pane>

                    <el-tab-pane label="技能加成" name="skill">
                        <h2 class="section">細工、回音石、魔法陣（等級）</h2>
                        <div class="table-wrap">
                            <table>
                                <thead>
                                    <tr><th scope="col">技能</th><th scope="col">細工合計</th><th scope="col">回音石</th><th scope="col">魔法陣</th></tr>
                                </thead>
                                <tbody>
                                    <tr v-for="f in ACT_FIELDS" :key="f.key">
                                        <th scope="row">{{ f.label.split("：")[0] }}<span class="hint">每級 {{ f.step }}%，魔法陣 {{ f.circle }}%</span></th>
                                        <td><el-input-number v-model="settings.acts[f.key].reforge" :min="0" :max="REFORGE_MAX_LEVEL" :precision="0" :value-on-clear="0" size="small" controls-position="right" :aria-label="`${f.label} 細工合計`" /></td>
                                        <td><el-input-number v-model="settings.acts[f.key].echo" :min="0" :max="f.echoMax" :precision="0" :value-on-clear="0" size="small" controls-position="right" :aria-label="`${f.label} 回音石`" /></td>
                                        <td><el-input-number v-model="settings.acts[f.key].circle" :min="0" :max="MAGIC_CIRCLE_MAX_LEVEL" :precision="0" :value-on-clear="0" size="small" controls-position="right" :aria-label="`${f.label} 魔法陣`" /></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <p class="hint">細工填各件相加的等級，和回音石取較高者。第二幕魔法陣只加第 1 段；第七幕只加首次被擊。</p>
                        <el-checkbox v-model="settings.act4Rank18">第四幕 3 段（1020%，未勾選為 1 級 840%）</el-checkbox>
                        <el-checkbox v-model="settings.act6Rank18">第六幕 3 段（215%，未勾選為 1 級 200%）</el-checkbox>

                        <h2 class="section">遺物（等級）</h2>
                        <label v-for="f in RELIC_FIELDS" :key="f.key" class="row">
                            <span class="label">{{ f.label }}</span>
                            <el-input-number v-model="settings.relic[f.key]" :min="0" :max="RELIC_MAX_LEVEL" :precision="0" :value-on-clear="0" size="small" :aria-label="`${f.label} 遺物等級`" />
                            <span class="hint">{{ f.note }}每級 +{{ f.step }}%</span>
                        </label>

                        <h2 class="section">歐甘詞條合計 %</h2>
                        <p class="hint">和遺物一樣直接加進倍率。弦音編織是推定，其餘已實測。</p>
                        <label v-for="f in OGHAM_FIELDS" :key="f.key" class="row">
                            <span class="label">{{ f.label }}</span>
                            <el-input-number v-model="settings.ogham[f.key]" :min="0" :max="99999" :value-on-clear="0" size="small" :aria-label="`${f.label} 歐甘詞條合計 %`" />
                        </label>
                        <h2 class="section">符文組合（只能擇一）</h2>
                        <div class="row">
                            <span class="label">符文組合</span>
                            <el-select v-model="settings.oghamCombo.id" size="small" style="width: 240px" aria-label="符文組合">
                                <el-option value="none" label="無" />
                                <el-option v-for="c in OGHAM_COMBOS" :key="c.id" :value="c.id" :label="c.label" />
                            </el-select>
                            <el-select v-if="oghamCombo" v-model="settings.oghamCombo.level" size="small" style="width: 170px" aria-label="符文組合等級">
                                <el-option v-for="n in OGHAM_COMBO_LEVELS" :key="n" :value="n" :label="`${n} 級（${oghamCombo.id === 'crescendo' ? `每層 +${oghamCombo.percent[n]}%` : `${oghamCombo.percent[n]}% × 3 下`}）`" />
                            </el-select>
                        </div>
                        <p v-if="oghamCombo" class="hint">{{ OGHAM_COMBO_HINTS[oghamCombo.id] }}</p>
                    </el-tab-pane>

                    <el-tab-pane label="目標與破防" name="target">
                        <label class="row">
                            <span class="label">身上的銳利等級</span>
                            <el-input-number v-model="settings.pierceLevel" :min="0" :max="SHARP_LEVEL_MAX" :precision="0" :value-on-clear="0" size="small" aria-label="銳利等級" />
                        </label>
                        <p class="hint">每級 −5 保護，扣除怪物銳利抵抗後最多採計 9 級。人偶打的招也吃；秘法技能採計的部分算兩次（實測）。{{ settings.final.vitalPierce ? "要害貫通的 +1 會自動加上，不用另外填。" : "" }}</p>
                        <el-checkbox v-model="settings.armorBreak.enabled">把下方的目標保護與破防套用到傷害</el-checkbox>
                        <p v-if="settings.armorBreak.enabled" class="hint">
                            保護減傷 {{ ((1 - result.armor.single) * 100).toFixed(2) }}%，秘法採計部分 {{ ((1 - result.armor.double) * 100).toFixed(2) }}%，所受傷害 +{{ settings.armorBreak.damageTakenPercent }}%，暴擊時通用額外 +{{ settings.armorBreak.critExtraPercent }}%。
                        </p>
                        <p class="hint">下方預設已勾選常見的破防狀態，單人測試時請取消。沒有扣目標的防禦（未實測）。所受傷害增加與銳利目光依通用公式計算，對人偶尚未實測。</p>
                        <div class="pb-embed">
                            <ProtectionBreakPanel single side="phys" storage-key="prot-break:marionette" :pierce="effectivePierce(settings)" @result="onArmorBreakResult" />
                        </div>
                    </el-tab-pane>

                    <el-tab-pane label="技能使用次數" name="usage">
                        <p class="hint">總輸出、裝備比較與傷害效益都依這裡計算：每招的期望傷害（最大傷害 × 暴擊率，含連續攻擊與日月的平均值）× 使用次數。暴擊率在「暴擊與額外傷害」分頁。</p>
                        <div class="row">
                            <span>套用實戰樣本</span>
                            <el-button v-for="x in USAGE_SAMPLES" :key="x.id" size="small" :type="matchesUsage(x.counts) ? 'primary' : 'default'" :aria-pressed="matchesUsage(x.counts)" @click="applyUsageSample(x)">{{ x.label }}</el-button>
                        </div>
                        <p v-if="usageComboMismatch" class="hint">這組次數是裝「{{ usageComboMismatch.label }}」打的，但目前選的符文組合不同，請到「技能加成」分頁確認。</p>
                        <div class="table-wrap">
                            <table>
                                <thead>
                                    <tr><th scope="col">技能</th><th scope="col">次數</th><th scope="col">期望傷害</th><th scope="col">佔比</th></tr>
                                </thead>
                                <tbody>
                                    <tr v-for="k in output.skills" :key="k.id">
                                        <th scope="row"><span class="name"><img :src="getSkillIcon(k.imageId)" width="24" height="24" alt="" />{{ k.label.split("：")[0] }}</span></th>
                                        <td><el-input-number v-model="settings.usage[k.id]" :min="0" :max="9999" :precision="0" :value-on-clear="0" size="small" controls-position="right" :aria-label="`${k.label} 使用次數`" /></td>
                                        <td class="num">{{ fmt(k.damage) }}</td>
                                        <td class="num">{{ output.total ? ((k.subtotal / output.total) * 100).toFixed(1) : "0.0" }}%</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <p class="hint">第二幕、壯麗終曲算全部打中同一目標的合計；第七幕只算首次被擊。次數填施放次數：律動步伐施放一次算 {{ TRACKING_HITS }} 下，間奏斬擊依下方的人偶數計算。</p>
                        <h2 class="section">間奏斬擊時的人偶數（比例 %）</h2>
                        <div class="row">
                            <label v-for="p in PUPPET_COUNTS" :key="p.key" class="row">
                                <span>{{ p.label }}</span>
                                <el-input-number v-model="settings.interludePuppets[p.key]" :min="0" :max="100" :value-on-clear="0" size="small" controls-position="right" :aria-label="`間奏斬擊時有 ${p.label}人偶的比例 %`" />
                            </label>
                        </div>
                        <p class="hint">場上每具人偶各打 1 下，目前平均每次施放 {{ round2(averageInterludePuppets(settings)) }} 下。合計不是 100% 時會按比例換算。以每具都打中同一目標計。</p>
                    </el-tab-pane>

                    <el-tab-pane label="裝備比較" name="compare">
                        <p v-if="!presets.length" class="hint">還沒有存檔。先在上方儲存一組配置，改完裝備後就能在這裡和目前設定比較。</p>
                        <template v-else>
                            <el-select v-model="compareNames" multiple :multiple-limit="3" placeholder="選擇要比較的存檔（最多 3 個）" size="small" class="wide" aria-label="要比較的存檔">
                                <el-option v-for="p in presets" :key="p.name" :value="p.name" :label="p.name" />
                            </el-select>
                            <p class="hint">百分比是和目前設定相比；使用次數和目標保護統一用目前的，暴擊率和銳利用各存檔自己的。</p>
                            <div class="table-wrap">
                                <table>
                                    <thead>
                                        <tr><th scope="col">項目</th><th v-for="c in compareColumns" :key="c.name" scope="col">{{ c.name }}</th></tr>
                                    </thead>
                                    <tbody>
                                        <tr>
                                            <th scope="row">總輸出</th>
                                            <td v-for="c in compareColumns" :key="c.name" class="num" :class="{ best: compareColumns.length > 1 && c.total === bestTotal }">
                                                {{ fmt(c.total) }}<span v-if="c !== compareColumns[0] && output.total" class="hint">{{ fmtGain(c.total / output.total - 1) }}</span>
                                            </td>
                                        </tr>
                                        <tr>
                                            <th scope="row">人偶攻擊力</th>
                                            <td v-for="c in compareColumns" :key="c.name" class="num">{{ fmt(c.result.attack.puppet) }}</td>
                                        </tr>
                                        <tr>
                                            <th scope="row">人偶暴擊傷害</th>
                                            <td v-for="c in compareColumns" :key="c.name" class="num">{{ round2(c.result.crit.puppet - 100) }}%</td>
                                        </tr>
                                        <tr v-for="(k, i) in output.skills" :key="k.id">
                                            <th scope="row">{{ k.label.split("：")[0] }}</th>
                                            <td v-for="c in compareColumns" :key="c.name" class="num">
                                                {{ fmt(c.skills[i].damage) }}<span v-if="c !== compareColumns[0] && k.damage" class="hint">{{ fmtGain(c.skills[i].damage / k.damage - 1) }}</span>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </template>
                    </el-tab-pane>

                    <el-tab-pane label="傷害效益" name="efficiency">
                        <h2 class="section">各項加 1 單位，等同多少面板最大傷害與總輸出增幅</h2>
                        <p v-if="!efficiencyRows.length" class="hint">請先填面板最大傷害，並在「技能使用次數」分頁填至少一個技能的次數。</p>
                        <template v-else>
                            <div class="row">
                                <el-checkbox v-model="efficiencySortByGain">依總輸出增幅由高到低排序</el-checkbox>
                                <el-select v-if="efficiencySortByGain" v-model="efficiencyTopN" size="small" style="width: 110px" aria-label="顯示幾名">
                                    <el-option :value="0" label="全部" />
                                    <el-option :value="5" label="前 5 名" />
                                    <el-option :value="10" label="前 10 名" />
                                </el-select>
                            </div>
                            <div class="table-wrap">
                                <table>
                                    <thead>
                                        <tr><th scope="col">屬性</th><th scope="col">單位</th><th scope="col">等同大傷</th><th scope="col">總輸出增幅</th></tr>
                                    </thead>
                                    <tbody v-for="g in efficiencyGroups" :key="g.label">
                                        <tr class="group-row"><th colspan="4" scope="rowgroup">{{ g.label }}</th></tr>
                                        <tr v-for="r in g.rows" :key="r.id">
                                            <th scope="row">
                                                {{ efficiencySortByGain && r.group.includes("（") ? `${r.group.split("（")[0]} ${r.label}` : r.label }}
                                                <el-popover v-if="r.note" trigger="click" :width="280">
                                                    <template #reference>
                                                        <button type="button" class="info" :aria-label="`${r.label} 說明`"><el-icon><InfoFilled /></el-icon></button>
                                                    </template>
                                                    {{ r.note }}
                                                </el-popover>
                                            </th>
                                            <td>{{ r.unit }}</td>
                                            <td class="num">{{ r.equivalent.toFixed(2) }}</td>
                                            <td class="num">{{ fmtGain(r.gain) }}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <p class="hint">
                                等同大傷 = 該項的總輸出增幅 ÷ 面板最大傷害 +1 的增幅。單位為「{{ EFFICIENCY_TOGGLE_UNIT }}」的是目前沒開的項目，數值為切換後的淨值（可能為負）。已開啟、已達上限或沒有影響的項目不列；符文組合不列。
                            </p>
                        </template>

                        <h2 class="section">套裝比較（暮光／日月／戶外，哪套最高）</h2>
                        <SetCompareChart :settings="settings" :model="MARIONETTE_TRADEOFF" class="chart" />

                        <h2 class="section">A／B 取捨（兩個提升項目哪個好、什麼時候該換）</h2>
                        <StatTradeoffChart :settings="settings" :model="MARIONETTE_TRADEOFF" class="chart" />
                    </el-tab-pane>
                </el-tabs>
            </div>

            <aside class="box summary" aria-label="最終面板">
                <h2 class="section">最終面板</h2>
                <dl>
                    <dt>角色大傷</dt><dd>{{ fmt(result.attack.character) }}</dd>
                    <dt>髒髒最大傷害</dt><dd>{{ settings.dirty.included ? "面板已計入" : `+${dirty.total}` }}</dd>
                    <dt>人偶專屬加成</dt><dd>{{ fmt(result.attack.exclusive) }}</dd>
                    <dt>人偶面板大傷</dt><dd>{{ fmt(result.attack.puppetPanel) }}</dd>
                    <dt>人偶攻擊力（含精靈武器）</dt><dd class="main">{{ fmt(result.attack.puppet) }}</dd>
                    <dt>角色暴擊傷害</dt><dd>{{ round2(result.crit.character - 100) }}%</dd>
                    <dt>人偶暴擊傷害</dt><dd>{{ round2(result.crit.puppet - 100) }}%</dd>
                    <dt>通用額外（人偶打的招）</dt><dd>{{ round2(result.puppetGeneral) }}%</dd>
                    <dt>秘法額外</dt><dd>{{ round2(result.arcaneExtra) }}%</dd>
                    <dt>才能額外</dt><dd>{{ result.talentExtra }}%</dd>
                    <dt>武器額外 × 最終增加</dt><dd>×{{ result.final.toFixed(4) }}</dd>
                    <dt>總輸出（依使用次數）</dt><dd>{{ fmt(output.total) }}</dd>
                    <dt>甦醒的生命</dt><dd>{{ result.attack.awakened ? "觸發" : "未觸發" }}</dd>
                </dl>
                <p class="hint">「人偶面板大傷」可以和遊戲內的人偶面板核對。</p>
                <p class="hint">公式來源：玩家實測（2026-12-27）與玩家封包筆記。</p>
            </aside>
        </div>

        <section class="results" aria-label="技能傷害">
            <div class="row results-head">
                <h2>技能最大傷害</h2>
                <el-radio-group v-model="showCrit" size="small" aria-label="暴擊顯示">
                    <el-radio-button :value="false">沒暴擊</el-radio-button>
                    <el-radio-button :value="true">暴擊</el-radio-button>
                </el-radio-group>
            </div>
            <p class="hint">
                只算最大傷害。{{ settings.armorBreak.enabled ? "已套用「目標與破防」的保護，沒有扣目標的防禦（未實測）。" : "目前當作沒有防禦、保護的目標；要計入保護請到「目標與破防」分頁勾選套用。" }}
            </p>
            <template v-for="g in groups" :key="g.label">
                <h3 class="section">{{ g.label }}</h3>
                <div class="grid">
                    <article v-for="skill in g.skills" :key="skill.id" class="box card">
                        <div class="card-head">
                            <span class="name"><img :src="getSkillIcon(skill.imageId)" width="24" height="24" alt="" />{{ skill.label }}</span>
                            <span class="damage">{{ fmt(headline(skill)) }}</span>
                        </div>
                        <template v-if="skill.hits.length > 1">
                            <div v-for="h in skill.hits" :key="h.label" class="line"><span>{{ h.label }}</span><span class="num">{{ fmt(damageOf(h)) }}</span></div>
                            <div class="hint">{{ skill.sum ? "上方為全部打中同一目標的合計" : "上方為首次被擊；霸體目標只吃首次被擊" }}</div>
                        </template>
                        <div v-if="skill.repeat && skill.repeat !== 1" class="hint">上方為單下傷害；施放一次{{ skill.id === "interlude" ? "平均" : "" }} {{ round2(skill.repeat) }} 下，合計 {{ fmt(headline(skill) * skill.repeat) }}</div>
                        <button type="button" class="toggle" :aria-expanded="!!expanded[skill.id]" @click="expanded[skill.id] = !expanded[skill.id]">{{ expanded[skill.id] ? "▼" : "▶" }} 乘區拆解</button>
                        <template v-if="expanded[skill.id]">
                            <div v-for="f in skill.factors" :key="f.label" class="line"><span>{{ f.label }}</span><span class="num">{{ f.text }}</span></div>
                        </template>
                    </article>
                </div>
            </template>
        </section>
    </div>
</template>

<style scoped>
.puppet-calc {
    max-width: 1280px;
    margin: 0 auto;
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
    font-weight: 400;
    color: var(--color-text-muted, #9ca3af);
}
.layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    gap: 1.5rem;
    align-items: start;
}
.form-panel {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
}
.box {
    background: var(--color-bg-secondary, #1f2937);
    border: 1px solid var(--color-border-primary, #374151);
    border-radius: 12px;
}
.tabs {
    border-radius: 12px;
    overflow: hidden;
}
.tabs :deep(.el-tab-pane) {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.55rem;
}
.tabs :deep(.el-checkbox) {
    height: auto;
    white-space: normal;
}
.section {
    width: 100%;
    margin: 0.5rem 0 0.1rem;
    padding-bottom: 0.2rem;
    border-bottom: 1px dashed var(--color-border-primary, #374151);
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-accent-hover, #fcd34d);
}
.row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.83rem;
    color: var(--color-text-secondary, #d1d5db);
}
.preset {
    margin-top: 0.5rem;
}
.grow {
    flex: 1;
    min-width: 120px;
}
.wide {
    width: 340px;
    max-width: 100%;
}
.label {
    width: 160px;
}
.hint {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 400;
    color: var(--color-text-muted, #9ca3af);
}
.info {
    display: inline-flex;
    padding: 0.1rem;
    border: 0;
    background: none;
    vertical-align: middle;
    color: var(--color-text-muted, #9ca3af);
    cursor: pointer;
}
.info:focus-visible {
    outline: 2px solid var(--color-accent-hover, #fcd34d);
}
.group-row th {
    padding-top: 0.7rem;
    color: var(--color-accent-hover, #fcd34d);
}
.chart {
    width: 100%;
}
.table-wrap {
    max-width: 100%;
    overflow-x: auto;
}
table {
    border-collapse: collapse;
    font-size: 0.8rem;
}
th,
td {
    padding: 0.3rem 0.5rem;
    border-bottom: 1px solid var(--color-border-primary, #374151);
    text-align: left;
    white-space: nowrap;
    color: var(--color-text-secondary, #d1d5db);
}
td.num {
    text-align: right;
}
td.best {
    font-weight: 700;
    color: var(--color-accent-hover, #fcd34d);
}
td .hint,
th .hint {
    display: block;
}
.row :deep(.el-input-number) {
    width: 130px;
}
td :deep(.el-input-number) {
    width: 90px;
}
td :deep(.el-input__wrapper) {
    padding: 0 28px 0 4px;
}
.tabs :deep(.el-tabs__item) {
    padding: 0 10px;
}
.summary {
    position: sticky;
    top: 1rem;
    padding: 1rem 1.25rem;
}
dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.4rem 0.5rem;
    margin: 0.75rem 0;
    font-size: 0.83rem;
}
dt {
    color: var(--color-text-muted, #9ca3af);
}
dd,
.num,
.damage {
    margin: 0;
    text-align: right;
    font-family: var(--font-family-mono, monospace);
    color: var(--color-text-primary, #f9fafb);
}
dd.main,
.damage {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--color-accent-hover, #fcd34d);
}
/* 嵌入的破防面板：套用本頁樣式（同其他計算器） */
.pb-embed {
    width: 100%;
}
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
.results {
    margin-top: 1.5rem;
}
.results-head {
    justify-content: space-between;
}
.results-head h2 {
    margin: 0;
    font-size: 1.2rem;
    color: var(--color-text-primary, #f9fafb);
}
.grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
    align-items: start;
    gap: 1rem;
    margin: 0.75rem 0 1rem;
}
.card {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 1rem;
}
.card-head,
.line {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
}
.name {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--color-text-primary, #f9fafb);
}
.line {
    font-size: 0.8rem;
    color: var(--color-text-muted, #9ca3af);
}
.toggle {
    align-self: flex-start;
    padding: 0.1rem 0;
    border: 0;
    background: none;
    font-size: 0.8rem;
    color: var(--color-accent-hover, #fcd34d);
    cursor: pointer;
}
.toggle:focus-visible {
    outline: 2px solid var(--color-accent-hover, #fcd34d);
    outline-offset: 2px;
}
@media (max-width: 900px) {
    .layout {
        grid-template-columns: minmax(0, 1fr);
    }
    .summary {
        position: static;
    }
    .puppet-calc {
        padding: 1rem;
    }
}
</style>
