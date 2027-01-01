<script setup lang="ts">
// 傷害計算機共用：一鍵套用技能使用次數樣本（整組取代，樣本沒列的技能歸零）
import { computed } from "vue";
import { ElMessageBox } from "element-plus";

type Sample = { id: string; label: string; counts: Partial<Record<string, number>> };
const props = defineProps<{
    samples: readonly Sample[];
    /** 設定裡的使用次數（reactive），直接改在上面 */
    counts: Record<string, number>;
}>();

const matches = (sample: Sample) => Object.keys(props.counts).every((id) => (props.counts[id] || 0) === (sample.counts[id] ?? 0));
const currentId = computed(() => props.samples.find(matches)?.id);

/** 自己填過的次數，取代前先確認；每招都一樣（全 0 或全 1）是預設值，不用問 */
async function apply(sample: Sample) {
    if (!currentId.value && new Set(Object.values(props.counts)).size > 1) {
        try {
            await ElMessageBox.confirm(`要用「${sample.label}」取代目前的技能使用次數嗎？`, "套用次數樣本", { type: "warning", confirmButtonText: "取代", cancelButtonText: "取消" });
        } catch {
            return;
        }
    }
    for (const id of Object.keys(props.counts)) props.counts[id] = sample.counts[id] ?? 0;
}
</script>

<template>
    <div class="cf-row" role="group" aria-label="套用次數樣本">
        <span>套用次數樣本</span>
        <div class="us-buttons">
            <el-button v-for="x in samples" :key="x.id" size="small" :type="currentId === x.id ? 'primary' : 'default'" :aria-pressed="currentId === x.id" @click="apply(x)">{{ x.label }}</el-button>
        </div>
    </div>
    <div class="cf-hint"><slot /></div>
</template>

<style scoped src="./calcFields.css"></style>
<style scoped>
.us-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
}
.us-buttons .el-button {
    margin: 0;
}
</style>
