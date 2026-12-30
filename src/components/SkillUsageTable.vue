<script setup lang="ts">
// 傷害計算機共用：技能使用次數表。次數上限、小數位等限制直接寫在元件上，會傳給次數輸入框
import { computed } from "vue";
import { fmtInt } from "../utils/calcFormat";
import { getSkillIcon } from "../utils/image";

defineOptions({ inheritAttrs: false });
const props = defineProps<{
    /** damage 是單次傷害期望值；locked = 目前不能用的技能，不計入 */
    skills: { id: string; label: string; imageId?: number; damage: number; locked?: unknown }[];
    /** 設定裡的使用次數（reactive），直接改在上面 */
    counts: Record<string, number>;
}>();

const rows = computed(() => {
    const list = props.skills.map((s) => ({ ...s, subtotal: s.locked ? 0 : s.damage * (props.counts[s.id] ?? 0) }));
    const total = list.reduce((sum, r) => sum + r.subtotal, 0);
    return list.map((r) => ({ ...r, share: total > 0 ? (r.subtotal / total) * 100 : 0 }));
});
</script>

<template>
    <div class="ct-wrap">
        <table class="ct">
            <thead>
                <tr>
                    <th scope="col">技能</th>
                    <th scope="col">單次傷害</th>
                    <th scope="col">使用次數</th>
                    <th scope="col">小計</th>
                    <th scope="col">占比</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="r in rows" :key="r.id">
                    <th scope="row">
                        <img v-if="r.imageId" width="20" height="20" :src="getSkillIcon(r.imageId)" alt="" class="ct-icon" />
                        {{ r.label }}
                    </th>
                    <td>{{ r.locked ? "—" : fmtInt(r.damage) }}</td>
                    <td>
                        <el-input-number
                            v-model="counts[r.id]"
                            :min="0"
                            :value-on-clear="0"
                            :controls="false"
                            :disabled="!!r.locked"
                            size="small"
                            class="ut-input"
                            :aria-label="`${r.label} 使用次數`"
                            v-bind="$attrs"
                        />
                    </td>
                    <td>{{ fmtInt(r.subtotal) }}</td>
                    <td>{{ r.share.toFixed(2) }}%</td>
                </tr>
            </tbody>
        </table>
    </div>
    <div class="ct-hint">總輸出 = Σ（單次傷害 × 使用次數），單次傷害為期望值。</div>
</template>

<style scoped src="./calcTable.css"></style>
<style scoped>
.ut-input {
    width: 70px;
    min-width: 70px;
}
/* 全站的 .el-input__wrapper 左右留白是 30px !important，窄欄位會看不到數字 */
.ct .ut-input :deep(.el-input__wrapper) {
    padding: 0 6px !important;
}
</style>
