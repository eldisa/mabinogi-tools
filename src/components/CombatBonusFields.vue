<script setup lang="ts">
// 傷害計算機共用：「暴擊與額外傷害」分頁的欄位。各職業獨有的欄位用 slot（crit／general／final）插入
import { computed } from "vue";
import { calculateSunMoonBonus, calculateSunMoonCoverage, CRITICAL_DAMAGE_SET_BONUS, CRITICAL_RATE_ITEM_BONUS, EQUIP_SETS } from "../data/mabinogiCombat";
import type { ArcaneExtraDamageState } from "../data/arcaneExtra";
import {
    ABRASIVE_PERCENT,
    COMBAT_BONUS_LIMITS as MAX,
    COMBAT_SERVICE_PERCENT,
    comboStrikeStats,
    DAKOTA_PERCENT,
    DOOM_ROBE_PERCENT,
    fatalPiercePercent,
    getEquipSet,
    TALENT_EXTRA_PERCENT as TALENT,
    TOTEM_CRIT_PERCENT,
    VITAL_PIERCE_ENHANCED_PERCENT,
    VITAL_PIERCE_PERCENT,
    withEquipSet,
    type CombatBonuses,
} from "../data/combatBonus";
import ArcaneExtraFields from "./ArcaneExtraFields.vue";

type Section = "crit" | "general" | "talent" | "arcane" | "final";
const props = withDefaults(
    defineProps<{
        /** 計算機的設定（reactive），欄位直接改在上面 */
        settings: CombatBonuses & { arcaneExtraDamage: ArcaneExtraDamageState };
        /** 各區合計，都含活動 Buff：前五項是 %，final 是倍率 */
        totals: { critRate: number; critDamage: number; general: number; talent: number; arcane: number; final: number };
        /** 聖詠演奏的來源與目前的 % */
        hymn: { label: string; percent: number };
        /** +3% 的名匠道具：研磨劑（物理）或感應藥水（魔法、鍊金） */
        abrasiveLabel: string;
        /** 區塊標題要改時才傳 */
        titles?: Partial<Record<Section, string>>;
        /** 威光的限制說明 */
        glowNote?: string;
        /** 聖水由別的分頁加總時傳入，只顯示不能填 */
        holyWaterTotal?: number;
        /** 沒拿精靈武器時，精靈武器的效果不能勾 */
        hasSpirit?: boolean;
        /** 日月效果影響的能力說明 */
        sunMoonNote: string;
    }>(),
    { titles: () => ({}), glowNote: "", holyWaterTotal: undefined, hasSpirit: true },
);

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const equipSet = computed({
    get: () => getEquipSet(props.settings.extraDamage),
    set: (v) => Object.assign(props.settings.extraDamage, withEquipSet(props.settings.extraDamage, v)),
});
const sunMoon = computed(() => ({ coverage: calculateSunMoonCoverage(props.settings.extraDamage.sunMoonTriggerSeconds), bonus: calculateSunMoonBonus(props.settings.extraDamage) }));
const combo = computed(() => comboStrikeStats(props.settings));

const CRIT_FIELDS = [
    { key: "dollBagPercent", label: "娃娃背包 %", step: 1 },
    { key: "farmModelPercent", label: "農場模型 %", step: 1 },
    { key: "titlePercent", label: "稱號 %", step: 1 },
    { key: "holyWaterPercent", label: "聖水合計 %", step: 1, note: "8 個部位相加，每個最多 4%" },
    { key: "brireheCoinPercent", label: "布里萊赫的硬幣 %", step: 1, note: "1～10%，沒有填 0" },
    { key: "otherPercent", label: "其他 %", step: 1 },
] as const;
const GENERAL_FIELDS = [
    { key: "titlePercent", label: "稱號 %", step: 0.1 },
    { key: "totemPercent", label: "圖騰 %", step: 0.1 },
    { key: "farmModelPercent", label: "農場模型 %", step: 1 },
    { key: "starBloomPercent", label: "星輝綻放 %", step: 0.5 },
    { key: "masterCookingPercent", label: "名匠料理 %", step: 0.5 },
    { key: "otherPercent", label: "其他 %", step: 0.1 },
] as const;
</script>

<template>
    <div class="cb-title">暴擊率</div>
    <div class="cb-row">
        <span class="cb-label">暴擊率基準值 %</span>
        <el-input-number v-model="settings.criticalRate.baseCriticalRatePercent" :min="0" :max="MAX.criticalRate.baseCriticalRatePercent" :step="0.5" :precision="1" :value-on-clear="0" size="small" class="cb-input" aria-label="暴擊率基準值 %" />
        <span>對目標的實際暴擊率</span>
    </div>
    <el-checkbox v-model="settings.criticalRate.itemBonusActive">浪漫農場卡莉亞赫的結界模型（暴擊率上限 +{{ CRITICAL_RATE_ITEM_BONUS }}%）</el-checkbox>
    <div class="cb-hint">暴擊率合計：{{ fmt(totals.critRate) }}%</div>

    <div class="cb-title">{{ titles.crit ?? "暴擊傷害" }}</div>
    <el-checkbox v-model="settings.criticalDamage.skillR1Active">暴擊技能 R1（+150%）</el-checkbox>
    <el-checkbox v-model="settings.criticalDamage.fullGradeActive">戰鬥系一代宗師全取得（評價滿，+10%）</el-checkbox>
    <el-checkbox v-model="settings.criticalDamage.spiritWeaponCritActive" :disabled="!hasSpirit">精靈武器（+15%）</el-checkbox>
    <el-checkbox :model-value="settings.criticalDamage.totemChoice === 'critical_damage'" @update:model-value="settings.criticalDamage.totemChoice = $event ? 'critical_damage' : 'none'">艾爾班訓練所圖騰（+{{ TOTEM_CRIT_PERCENT }}%）</el-checkbox>
    <el-checkbox v-model="settings.criticalDamage.assassinOutfitActive">刺客服裝效果發動中（+12%，20 秒）</el-checkbox>
    <slot name="crit" />
    <div class="cb-row">
        <span class="cb-label">暴擊傷害套裝</span>
        <el-select v-model="settings.criticalDamage.setTier" size="small" class="cb-select" aria-label="暴擊傷害套裝">
            <el-option v-for="(v, k) in CRITICAL_DAMAGE_SET_BONUS" :key="k" :value="k" :label="v ? `+${v}%${k === 'tier10' ? '（整套暮光）' : ''}` : '無'" />
        </el-select>
    </div>
    <template v-for="f in CRIT_FIELDS" :key="f.key">
        <div v-if="f.key === 'holyWaterPercent' && holyWaterTotal !== undefined" class="cb-row">
            <span class="cb-label">聖水合計 %</span>
            <span>+{{ fmt(holyWaterTotal) }}%（自動讀取裝備分頁）</span>
        </div>
        <div v-else class="cb-row">
            <span class="cb-label">{{ f.label }}</span>
            <el-input-number v-model="settings.criticalDamage[f.key]" :min="0" :max="MAX.criticalDamage[f.key]" :step="f.step" :value-on-clear="0" size="small" class="cb-input" :aria-label="`暴擊傷害 ${f.label}`" />
            <span v-if="'note' in f">{{ f.note }}</span>
        </div>
    </template>
    <div class="cb-hint">暴擊傷害合計：{{ fmt(totals.critDamage) }}%（含基礎 100%）</div>

    <div class="cb-title">{{ titles.general ?? "通用額外傷害" }}</div>
    <slot name="general" />
    <div v-for="f in GENERAL_FIELDS" :key="f.key" class="cb-row">
        <span class="cb-label">{{ f.label }}</span>
        <el-input-number v-model="settings.extraDamage[f.key]" :min="0" :max="MAX.extraDamage[f.key]" :step="f.step" :value-on-clear="0" size="small" class="cb-input" :aria-label="`通用額外傷害 ${f.label}`" />
    </div>
    <el-checkbox v-model="settings.extraDamage.hymnBattlefieldBonusActive">聖詠演奏（{{ hymn.label }} % 的 10% 加進通用額外，目前 +{{ fmt(hymn.percent * 0.1) }}%）</el-checkbox>
    <el-checkbox v-model="settings.extraDamage.doomRobeActive">末日長袍（台服未開放，+{{ DOOM_ROBE_PERCENT }}%）</el-checkbox>
    <div class="cb-row">
        <span class="cb-label">裝備套裝（擇一）</span>
        <el-radio-group v-model="equipSet" size="small" aria-label="裝備套裝">
            <el-radio-button v-for="o in EQUIP_SETS" :key="o.id" :value="o.id">{{ o.label }}</el-radio-button>
        </el-radio-group>
    </div>
    <div class="cb-hint">暮光：通用額外 +5%；日月：隨機發動，依覆蓋率算平均；戶外：連續攻擊 200% → 230%、要害貫通 {{ VITAL_PIERCE_PERCENT }}% → {{ VITAL_PIERCE_ENHANCED_PERCENT }}%。</div>
    <template v-if="equipSet === 'sunMoon'">
        <div class="cb-row">
            <span class="cb-label">平均幾秒攻擊一次</span>
            <el-input-number v-model="settings.extraDamage.sunMoonTriggerSeconds" :min="1" :max="MAX.extraDamage.sunMoonTriggerSeconds" :value-on-clear="1" size="small" class="cb-input" aria-label="日月效果平均幾秒攻擊一次" />
            <span>秒（每秒最多觸發 1 次，所以最低 1 秒）</span>
        </div>
        <div class="cb-hint">
            覆蓋率：太陽 {{ fmt(sunMoon.coverage.sun * 100) }}%、月亮 {{ fmt(sunMoon.coverage.moon * 100) }}%、日蝕 {{ fmt(sunMoon.coverage.eclipse * 100) }}%；平均通用額外 +{{ fmt(sunMoon.bonus.extraDamagePercent) }}%。{{ sunMoonNote }}
        </div>
    </template>
    <div class="cb-hint">通用額外合計：+{{ fmt(totals.general) }}%（不含武器額外）</div>

    <div class="cb-title">{{ titles.talent ?? "才能額外傷害（只算才能技能與秘法借用的才能部分）" }}</div>
    <el-checkbox v-model="settings.extraDamage.spiritWeaknessActive" :disabled="!hasSpirit">精靈武器 弱點分析（目標有出血／暈眩／防保減少時，+{{ TALENT.weakness }}%）</el-checkbox>
    <el-checkbox v-model="settings.extraDamage.spiritBerserkActive" :disabled="!hasSpirit">精靈武器 狂暴化（目標生命值 30% 以下時，+{{ TALENT.berserk }}%）</el-checkbox>
    <el-checkbox v-model="settings.extraDamage.spiritTransformActive">精靈武器 實體化（+{{ TALENT.transform }}%）</el-checkbox>
    <el-checkbox v-model="settings.extraDamage.spiritTransformEnhanceActive" :disabled="!settings.extraDamage.spiritTransformActive">實體化強化（再 +{{ TALENT.transformEnhance }}%，合計 +{{ TALENT.transform + TALENT.transformEnhance }}%）</el-checkbox>
    <el-checkbox v-model="settings.extraDamage.radicaActive">拉狄卡的氣息（人類藍月亮，+{{ TALENT.radica }}%）</el-checkbox>
    <div class="cb-row">
        <span class="cb-label">其他 %</span>
        <el-input-number v-model="settings.extraDamage.talentOtherPercent" :min="0" :max="MAX.extraDamage.talentOtherPercent" :step="0.1" :value-on-clear="0" size="small" class="cb-input" aria-label="其他 才能額外傷害 %" />
    </div>
    <div class="cb-hint">才能額外合計：+{{ fmt(totals.talent) }}%</div>

    <div class="cb-title">{{ titles.arcane ?? "秘法額外傷害（只影響秘法技能）" }}</div>
    <ArcaneExtraFields v-model="settings.arcaneExtraDamage" :total="totals.arcane" />

    <div class="cb-title">{{ titles.final ?? "最終增加傷害（各自獨立相乘）" }}</div>
    <el-checkbox v-model="settings.finalIncreaseDamage.combatServiceBuffActive">戰鬥服務（VIP 已包含，+{{ COMBAT_SERVICE_PERCENT }}%）</el-checkbox>
    <el-checkbox v-model="settings.finalIncreaseDamage.dakotaGlowActive">達可達的強力威光（+{{ DAKOTA_PERCENT }}%{{ glowNote }}）</el-checkbox>
    <el-checkbox v-model="settings.finalIncreaseDamage.masterAbrasiveActive">{{ abrasiveLabel }}（+{{ ABRASIVE_PERCENT }}%）</el-checkbox>
    <el-checkbox v-model="settings.finalIncreaseDamage.fatalPierceActive">要害貫通（+{{ fatalPiercePercent(settings) }}%，銳利（穿刺）等級自動 +1；無法與狀態支援並用）</el-checkbox>
    <el-checkbox v-model="settings.finalIncreaseDamage.fatalPierceEnhancedActive">套裝效果：要害貫通 {{ VITAL_PIERCE_PERCENT }}% → {{ VITAL_PIERCE_ENHANCED_PERCENT }}%</el-checkbox>
    <el-checkbox v-model="settings.finalIncreaseDamage.comboStrikeActive">特性：連續攻擊（被動，{{ combo.chance }}% 機率追加 {{ combo.damage }}% 傷害，期望值 +{{ fmt(combo.percent) }}%）</el-checkbox>
    <el-checkbox v-model="settings.finalIncreaseDamage.comboStrikeChanceSetActive">套裝效果：連續攻擊發動機率 5% → 6%</el-checkbox>
    <div class="cb-row">
        <span class="cb-label">其他 %</span>
        <el-input-number v-model="settings.finalIncreaseDamage.otherPercent" :min="0" :max="MAX.finalIncreaseDamage.otherPercent" :step="0.5" :value-on-clear="0" size="small" class="cb-input" aria-label="其他 最終增加傷害 %" />
    </div>
    <slot name="final" />
    <div class="cb-hint">最終增加傷害倍率：×{{ totals.final.toFixed(4) }}</div>
</template>

<style scoped>
.cb-title {
    width: 100%;
    margin: 0.5rem 0 0.1rem;
    padding-bottom: 0.2rem;
    border-bottom: 1px dashed var(--color-border-primary, #374151);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-accent-hover, #fcd34d);
}
.cb-title:first-child {
    margin-top: 0;
}
.cb-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.83rem;
    color: var(--color-text-secondary, #d1d5db);
}
.cb-label {
    width: 140px;
    flex-shrink: 0;
    line-height: 1.3;
}
.cb-input {
    width: 120px;
}
.cb-select {
    width: 180px;
    max-width: 100%;
}
.cb-hint {
    font-size: 0.72rem;
    color: var(--color-text-muted, #9ca3af);
}
.el-checkbox {
    height: auto;
    min-height: 24px;
    margin-right: 0;
    white-space: normal;
}
</style>
