<script setup lang="ts">
import { reactive, ref, computed, watch, nextTick } from "vue";
import {
    WEAPON_PRESETS,
    ELEMENT_LABELS,
    GRANT_LABELS,
    OGHAM_FIELDS,
    OGHAM_MAX_LINES,
    OGHAM_COMBO_OPTIONS,
    OGHAM_COMBO_POINTS,
    type SpecialReformId,
    PRIMARY_TITLE_OPTIONS,
    SECONDARY_TITLE_OPTIONS,
    REFORGE_FIELDS,
    MAGIC_CIRCLE_OPTIONS,
    MAGIC_CIRCLE_LIMIT,
    MAGIC_CIRCLE_MAX_LEVEL,
    COMBO_CARD_SKILLS,
    COMBO_CARD_LAYOUTS,
    WEAPON_FUSION_MAX_PERCENT,
    comboCardFusionAverage,
    RELIC_MAX_LEVEL,
    DARK_ERG_MAX_LEVEL,
    OFF_HAND_OPTIONS,
    SKILL_META,
    createDefaultSettings,
    MAGIC_EVENT_BUFF_STATS,
    MAGIC_TRADEOFF,
    calculateMagicSunMoon,
    magicPierceLevel,
    mergeSettings,
    calculateMagic,
    calculateTotalOutput,
    calculatePresetOutput,
    calculateEfficiency,
    GRANT_MAX_LEVEL,
    type Element,
    type MagicSettings,
    type MagicCircleKey,
    USAGE_SAMPLES,
} from "../data/magicCalculator";
import CalcDisclaimer from "../components/CalcDisclaimer.vue";
import ProtectionBreakPanel from "../components/ProtectionBreakPanel.vue";
import ComboCardFields from "../components/ComboCardFields.vue";
import { useArmorBreakResult } from "../composables/useArmorBreakResult";
import { readJson, useAutosave, useDisplayPrefs } from "../composables/useCalculatorStorage";
import { useCalculatorPresets, useSetupCompare } from "../composables/useNamedPresets";
import PresetPanel from "../components/PresetPanel.vue";
import CombatBonusFields from "../components/CombatBonusFields.vue";
import EventBuffList from "../components/EventBuffList.vue";
import { ARCANE_EXTRA_DETAIL } from "../data/arcaneExtra";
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
import { fmtInt, fmtMultiplier, fmtPct, fmtRatio } from "../utils/calcFormat";
import SetCompareChart from "../components/SetCompareChart.vue";
import StatTradeoffChart from "../components/StatTradeoffChart.vue";
import { NET_PIERCE_MAX } from "../utils/protectionCompare";

const settings = reactive<MagicSettings>(createDefaultSettings());
const ELEMENTS: Element[] = ["fire", "lightning", "ice"];

const TAB_NAMES = ["attack", "equipment", "reforge", "critextra", "skill", "armorbreak", "usage", "compare", "efficiency"];
const { activeTab, critDisplayMode } = useDisplayPrefs("magic_calc_display_v1", TAB_NAMES);

// ── 武器連動（讀檔時跳過，避免把剛還原的值蓋掉） ──
const isLoadingSettings = ref(false);
const weaponOptions = computed(() => WEAPON_PRESETS[settings.weaponType]);
const isSoulWeapon = computed(() => settings.weaponId.startsWith("soul_"));
// 存檔是 "R7"／"S8" 這種字串，轉成共用欄位的 R／S 階段
const reformStage = (kind: "R" | "S") =>
    computed<number>({
        get: () => (settings.specialReform.startsWith(kind) ? Number(settings.specialReform.slice(1)) : 0),
        set: (n) => {
            if (n) settings.specialReform = `${kind}${n}` as SpecialReformId;
            else if (settings.specialReform.startsWith(kind)) settings.specialReform = "none";
        },
    });
const reformR = reformStage("R");
const reformS = reformStage("S");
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

// ── 連續技卡片：組合魔法的平均加成 ──
const fusionComboSummary = computed(() => {
    const fusion = comboCardFusionAverage(settings.comboCardSlots);
    if (settings.weaponType !== "wand" || !(fusion.fireBolt || fusion.lightningBolt)) return "";
    return `組合魔法（火焰 +${fmtRatio(fusion.fireBolt)}%、雷矢 +${fmtRatio(fusion.lightningBolt)}%）`;
});

// ── 破防：面板發出魔法側結果，存進 settings（跟著存檔走），是否套用由 settings.armorBreak.enabled 決定 ──
const { onArmorBreakResult, applyArmorBreak, reapplyArmorBreak } = useArmorBreakResult(settings);

// ── 計算 ──
const calcResult = computed(() => calculateMagic(settings));
const cardSkills = computed(() => calculateMagic(settings, critDisplayMode.value).skills);
const totalOutput = computed(() => calculateTotalOutput(settings));
const hasAnyUsage = computed(() => SKILL_META.some((s) => settings.usage[s.id] > 0));


// ═══════════════════════════════════════════════════════
//  儲存 / 讀取（本機）＋ 自動存檔
// ═══════════════════════════════════════════════════════
const AUTOSAVE_KEY = "magic_calc_autosave_v2";

function applyLoadedSettings(data: unknown) {
    isLoadingSettings.value = true;
    Object.assign(settings, mergeSettings(data));
    reapplyArmorBreak();
    nextTick(() => (isLoadingSettings.value = false));
}
const presetStore = useCalculatorPresets<MagicSettings>("magic_calc_presets_v2", "magic_calc_presets", settings, applyLoadedSettings);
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
const { usageList, breakList, axes, setups } = useSetupCompare("magic", presets, () => ({ settings, usage: settings.usage, armorBreak: settings.armorBreak }));
const comparisonColumns = computed(() =>
    setups.value.map((x) => {
        const { skills, total } = calculatePresetOutput(x.settings, x);
        return { name: x.name, damages: skills.map((x) => (x.locked ? null : x.damage)), total: total || null };
    }),
);

/** 貼到 Discord 的結果摘要 */
function copySummary() {
    const c = calcResult.value;
    const text = buildResultSummary({
        title: "魔法傷害計算器",
        stats: [
            `最終魔攻：${fmtInt(c.magicAttack)}　暴擊率：${fmtRatio(c.critRatePercent)}%　暴擊傷害：${fmtRatio(c.critDamagePercent)}%`,
            `通用額外：+${fmtPct(c.generalExtra)}　才能額外：+${fmtPct(c.talentExtra)}　秘法額外：+${fmtPct(c.arcaneExtra)}　獨立加成：${fmtMultiplier(c.independent)}`,
            `總輸出：${hasAnyUsage.value ? fmtInt(totalOutput.value) : "未填技能使用次數"}`,
        ],
        skills: c.skills.map((x) => {
            const count = x.locked ? 0 : (settings.usage[x.id] ?? 0);
            return { label: x.label, count, subtotal: x.damage * count };
        }),
        efficiency: hasAnyUsage.value ? calculateEfficiency(settings) : [],
    });
    copyText(text, "已複製結果摘要");
}

// ── 傷害效益 ──
const efficiencyRows = computed(() => (activeTab.value === "efficiency" && hasAnyUsage.value ? calculateEfficiency(settings) : []));
const sunMoonBonus = computed(() => calculateMagicSunMoon(settings));

const RESULT_DETAILS: Record<string, string> = {
    magicAttack:
        "A 最終魔攻 = (基礎魔攻 × 係數 + 常數魔攻) × (1+活潑%×係數) × (1+狀態支援12%×係數) × (1+力量團聚15%×係數)。基礎魔攻 = 面板魔攻 − 常數魔攻（精武 100 級 +50、黑魔 +250），日月效果的月亮平均加成算在基礎魔攻，係數平時 1.0、喝魔法攻擊藥水 1.2。",
    crit: "C 暴擊：期望值 = 沒暴擊傷害 + (暴擊傷害 − 沒暴擊傷害) × 暴擊率（破防的暴擊時通用額外傷害只有暴擊時加，兩者不是單純倍數）。總輸出固定用期望值。",
    boltMastery: "F 精通箭系魔法 = 基礎 15% + 細工每級 1% + 精通魔法武器 150% + 特別的夢幻之蝶 15%（夢幻之蝶這 15% 不吃雷雨增幅）。只有火焰／雷矢吃。",
    elementMastery:
        "G 精通屬性魔法 = 基礎 15% + 細工每級 0.5% + 精通屬性魔法傷害套裝 15% + 大杖 35% + 精通火／雷／冰魔法大師 10%（秘法技能的基礎部分不吃）+ 蘿晚 3% + 伊弗烈特／雷鳴／格里潘 1~3%。",
    talentExtra:
        "H 才能額外 = 精靈武器弱點分析 10% + 狂暴化 10% + 實體化 10%（強化再 +15%）+ 拉狄卡的氣息（人類藍月亮）5% + 其他。一般技能與 I 加算；龍焰／暴風雪／閃電鏈的技能部分獨立乘算；秘法基礎部分與潛伏點燃不吃。",
    generalExtra: "I 通用額外 = 特殊改造 S + 農場物 + 圖騰 + 稱號 + 星輝綻放 + 名匠料理 + 其他（蘿晚／芙莉蓮 +1% 自動計入）+ 聖詠演奏（活潑板的 10%）+ 日蝕平均加成；破防的暴擊時通用額外傷害（銳利目光）只在暴擊時加入。",
    arcaneExtra: `J ${ARCANE_EXTRA_DETAIL}`,
    darkLink:
        "L 黑魔連結 = 魔杖 10%／法杖 15%，黑暗聚能最多 +7%。龍焰／暴風雪的技能部分套用兩次（只有第一次含黑暗聚能）；閃電鏈、秘法基礎部分、潛伏點燃不含黑暗聚能。",
    independent: "N 其他獨立加成：要害貫通 15%／18%、威光 5%、感應藥水 3%、戰鬥服務 1%（VIP 已包含）…彼此獨立相乘。",
    totalOutput: "總輸出 = Σ（每個技能單次傷害期望值 × 使用次數），在「技能使用次數」分頁設定。",
};
</script>

<template>
    <div class="magic-calc">
        <CalcDisclaimer />
        <h1 class="page-title">
            <span class="text-gradient">魔法傷害計算器</span>
            <span class="page-subtitle">攻擊力 → 武器裝備 → 精通細工 → 暴擊增傷 → 技能傷害拆解</span>
        </h1>

        <div class="sim-layout">
            <!-- ════════ 左側 — 設定 ════════ -->
            <div class="form-panel">
                <PresetPanel :store="presetStore" />

                <div class="quick-actions">
                    <el-button size="small" plain @click="resetAll">重置設定</el-button>
                    <ShareSettings calc-id="magic" :settings="settings" :create-defaults="createDefaultSettings" note="破防組合不會跟著分享，會沿用你目前「破防」分頁的選擇。" @import="importShared" />
                    <el-button size="small" plain @click="copySummary">複製結果摘要</el-button>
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

                            <div class="field-section-label">臨時魔攻</div>
                            <div class="field-row">
                                <el-checkbox v-model="settings.extraMagicAttackIncluded">面板已計入以下加成</el-checkbox>
                            </div>
                            <div class="field-hint">沒勾：臨時魔攻會加進面板魔攻，一起吃魔攻係數。勾選：面板魔攻已含臨時魔攻與活動 Buff 的魔攻，不重複計算。</div>
                            <div class="field-row">
                                <label class="field-label">臨時魔攻</label>
                                <el-input-number v-model="settings.extraMagicAttack" :min="0" :max="9999" :precision="0" :disabled="settings.extraMagicAttackIncluded" size="small" class="field-select" aria-label="臨時魔攻" />
                            </div>
                            <div class="field-hint">寵物（倉鼠 40／貓咪 45）、瑪紐斯秘藥 30、慶典料理、機械包等的魔攻合計。</div>

                            <div class="field-section-label">魔攻係數與 Buff</div>
                            <AttackBuffFields
                                v-model:potion="settings.magAtkPotion"
                                v-model:status-support="settings.statusSupport"
                                v-model:strength-gather="settings.strengthGather"
                                v-model:hymn-percent="settings.vivacePercent"
                                potion-label="魔法攻擊力增加藥水（×1.2）"
                                hymn-label="活潑板 魔法攻擊"
                                :fatal-pierce-active="settings.finalIncreaseDamage.fatalPierceActive"
                            />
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
                            <div v-if="settings.weaponType === 'wand'" class="field-row">
                                <label class="field-label">箭系組合魔法傷害 %</label>
                                <el-input-number v-model="settings.weaponFusionPercent" :min="0" :max="WEAPON_FUSION_MAX_PERCENT" :value-on-clear="0" size="small" class="field-select-sm" aria-label="武器詞條：箭系組合魔法傷害 %" />
                                <span class="switch-label">武器上的詞條，獨立相乘；貓短杖／靈魂短杖的終傷 +35% 已自動計入，不用再填</span>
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
                            <SpecialReformFields v-model:r="reformR" v-model:s="reformS" :min-stage="7" :max-stage="isSoulWeapon ? 8 : 7">第 8 階只有靈魂系武器可以強化。</SpecialReformFields>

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
                            <CombatBonusFields
                                :settings="settings"
                                :totals="{
                                    critRate: calcResult.critRatePercent,
                                    critDamage: calcResult.critDamagePercent,
                                    general: calcResult.generalExtra * 100,
                                    talent: calcResult.talentExtra * 100,
                                    arcane: calcResult.arcaneExtra * 100,
                                    final: calcResult.independent,
                                }"
                                :titles="{ crit: 'C 暴擊傷害', talent: 'H 才能額外傷害', general: 'I 通用額外傷害', arcane: 'J 秘法額外傷害（只影響秘法技能）', final: 'N 最終增加傷害（各自獨立相乘）' }"
                                :hymn="{ label: '活潑板', percent: settings.vivacePercent }"
                                abrasive-label="名匠的感應藥水"
                                :sun-moon-note="`平均魔法攻擊 +${fmtRatio(sunMoonBonus.magicAttack)}（已計入最終魔攻），面板魔法攻擊力請填沒有月亮／日蝕時的數值。`"
                            >
                                <template #crit>
                                    <div class="field-hint">特殊改造 R7／R8 自動計入。</div>
                                </template>
                                <template #general>
                                    <div class="field-hint">特殊改造 S、蘿晚／芙莉蓮稱號自動計入。</div>
                                </template>
                                <template #final>
                                    <div class="field-hint">死亡烙印、幸運草標記、倒吊人、洞察之眼等「所受傷害增加」改在「破防」分頁設定。</div>
                                </template>
                            </CombatBonusFields>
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

                            <div class="field-section-label">連續技卡片（精通區，秘法技能不吃）</div>
                            <ComboCardFields v-model="settings.comboCardSlots" :skills="COMBO_CARD_SKILLS" :layouts="COMBO_CARD_LAYOUTS" :extra-summary="fusionComboSummary">
                                組合魔法每發先算雷矢、再算火焰，各吃自己的格子：雷火雷火雷火 3 發一輪、雷火雷火火火 4 發一輪（都已實測）。
                            </ComboCardFields>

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
                            <div class="field-section-label">破防組合（另存下方面板目前的結果，供「裝備比較」搭配）</div>
                            <PresetGroup label="破防組合" :list="breakList" :current="settings.armorBreak" @apply="applyArmorBreak" />
                        </div>
                        <div class="pb-embed">
                            <ProtectionBreakPanel single side="magic" storage-key="prot-break:magic" :pierce="magicPierceLevel(settings)" @result="onArmorBreakResult" />
                        </div>
                    </el-tab-pane>

                    <!-- 技能使用次數 -->
                    <el-tab-pane label="技能使用次數" name="usage">
                        <div class="tab-body">
                            <div class="field-section-label">各技能使用次數（單次傷害為期望值）</div>
                            <UsageSamples :samples="USAGE_SAMPLES" :counts="settings.usage">實戰紀錄，當起點再依自己的打法修改。雷擊以施放次數計（一次 = 5 段合計），暗雷連結以攻擊次數計。</UsageSamples>
                            <SkillUsageTable :skills="calcResult.skills" :counts="settings.usage" :max="99999" :precision="0" />
                            <div class="field-section-label">技能次數組合（另存目前次數，供「裝備比較」搭配）</div>
                            <PresetGroup label="技能次數組合" :list="usageList" :current="settings.usage" @apply="(data) => Object.assign(settings.usage, data)" />
                        </div>
                    </el-tab-pane>

                    <!-- 裝備比較 -->
                    <el-tab-pane label="裝備比較" name="compare">
                        <div class="tab-body">
                            <div class="field-section-label">最多 3 欄，每欄各自挑裝備存檔、技能次數組合、破防組合（未選＝目前設定）；穿刺等級用各存檔自己的</div>
                            <SetupPicks :axes="axes" />
                            <SetupCompareTable :skills="SKILL_META" :columns="comparisonColumns" />
                        </div>
                    </el-tab-pane>

                    <!-- 傷害效益 -->
                    <el-tab-pane label="傷害效益" name="efficiency">
                        <div class="tab-body">
                            <div class="field-section-label">各項加 1 單位，相當多少「面板魔攻」，以及總輸出增幅（依目前設定與技能使用次數）</div>
                            <div v-if="!hasAnyUsage" class="field-hint">請先在「技能使用次數」分頁設定至少一個技能的使用次數。</div>
                            <EfficiencyTable v-else :rows="efficiencyRows" :settings="settings" :model="MAGIC_TRADEOFF" equivalent-label="等同面板魔攻" />

                            <div class="field-section-label">套裝比較（暮光／日月／戶外，哪套最高）</div>
                            <SetCompareChart :settings="settings" :model="MAGIC_TRADEOFF" />

                            <div class="field-section-label">A／B 取捨（兩個提升項目哪個好、什麼時候該換）</div>
                            <StatTradeoffChart :settings="settings" :model="MAGIC_TRADEOFF" />

                            <div class="field-section-label">聖水比較（現在身上的要用哪種能力；已扣掉目前填的聖水）</div>
                            <HolyWaterCompare :settings="settings" :model="MAGIC_TRADEOFF">
                                <div class="field-row">
                                    <label class="field-label">面板裡的聖水魔攻</label>
                                    <el-input-number v-model="settings.holyWaterMagicAttack" :min="0" :max="240" :precision="0" :value-on-clear="0" size="small" class="field-select" aria-label="面板裡的聖水魔攻" />
                                    <span class="switch-label">8 個部位相加；比較前會先從面板魔攻扣掉</span>
                                </div>
                            </HolyWaterCompare>

                            <div class="field-section-label">特殊改造 R／S 交會點（已扣掉目前的改造）</div>
                            <StatTradeoffChart :settings="settings" :model="MAGIC_TRADEOFF" reform />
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
                    <ResultRow label="A 最終魔攻" :detail="RESULT_DETAILS.magicAttack" main>{{ fmtInt(calcResult.magicAttack) }}</ResultRow>
                    <div class="result-group-label">C 暴擊</div>
                    <ResultRow label="暴擊率">{{ fmtRatio(calcResult.critRatePercent) }}%</ResultRow>
                    <ResultRow label="暴擊傷害">{{ fmtRatio(calcResult.critDamagePercent) }}%</ResultRow>
                    <ResultRow label="暴擊期望值" :detail="RESULT_DETAILS.crit">{{ fmtMultiplier(calcResult.critMultiplier) }}</ResultRow>
                    <div class="result-group-label">精通</div>
                    <ResultRow label="F 精通箭系魔法" :detail="RESULT_DETAILS.boltMastery">+{{ fmtPct(calcResult.boltMastery) }}</ResultRow>
                    <ResultRow v-for="el in ELEMENTS" :key="el" :label="`G 精通${ELEMENT_LABELS[el]}魔法`" :detail="el === 'fire' ? RESULT_DETAILS.elementMastery : undefined">+{{ fmtPct(calcResult.elementMastery[el]) }}</ResultRow>
                    <div class="result-group-label">增傷</div>
                    <ResultRow label="H 才能額外" :detail="RESULT_DETAILS.talentExtra">+{{ fmtPct(calcResult.talentExtra) }}</ResultRow>
                    <ResultRow label="I 通用額外" :detail="RESULT_DETAILS.generalExtra">+{{ fmtPct(calcResult.generalExtra) }}</ResultRow>
                    <ResultRow label="J 秘法額外" :detail="RESULT_DETAILS.arcaneExtra">+{{ fmtPct(calcResult.arcaneExtra) }}</ResultRow>
                    <ResultRow label="K 階級額外（武器評價）">+{{ fmtPct(calcResult.rankExtra) }}</ResultRow>
                    <ResultRow label="L 黑魔連結" :detail="RESULT_DETAILS.darkLink">+{{ fmtPct(calcResult.darkLink) }}</ResultRow>
                    <ResultRow label="N 其他獨立" :detail="RESULT_DETAILS.independent">{{ fmtMultiplier(calcResult.independent) }}</ResultRow>
                    <div class="result-group-label">總輸出（見「技能使用次數」分頁）</div>
                    <ResultRow label="總輸出" :detail="RESULT_DETAILS.totalOutput" main>{{ hasAnyUsage ? fmtInt(totalOutput) : "—" }}</ResultRow>
                </div>

                <div class="util-copyrights">公式來源：玩家實測整理（含 26/09/10 潛伏點燃）。</div>
            </div>
        </div>

        <!-- ════════ 技能傷害 ════════ -->
        <SkillDamageCards v-model:crit-mode="critDisplayMode" title="技能傷害" :skills="cardSkills" />
    </div>
</template>

<style scoped src="../components/calcLayout.css"></style>
<style scoped>
.magic-calc {
    min-height: 100vh;
    padding: 1.5rem;
    box-sizing: border-box;
}
.circle-label {
    width: 180px;
}
</style>
