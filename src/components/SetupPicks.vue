<script setup lang="ts">
// 傷害計算機共用：裝備比較的挑選列。每欄各自挑裝備存檔、技能次數組合、破防組合；還沒存過組合的項目不顯示
import { computed } from "vue";
import type { PickAxis } from "../composables/useNamedPresets";

const props = defineProps<{ axes: PickAxis[] }>();
const shown = computed(() => props.axes.filter((a) => a.presets.value.length));
</script>

<template>
    <div v-if="!shown.length" class="cf-hint">還沒有存檔。先在「儲存 / 讀取」儲存一組配置，或在「技能使用次數」「破防」分頁另存組合，就能在這裡比較。</div>
    <template v-else>
        <div class="cf-row">
            <el-button v-for="a in shown" :key="a.label" size="small" plain class="sp-button" @click="a.picks.value.fill(a.picks.value[0])">{{ a.label }}統一</el-button>
        </div>
        <div class="cf-hint">「統一」會把配置 1 的選擇套用到其他欄，方便只改一個項目來比較差異。</div>
        <div v-for="(_, idx) in axes[0].picks.value" :key="idx" class="cf-row">
            <span class="sp-label">配置 {{ idx + 1 }}</span>
            <el-select v-for="a in shown" :key="a.label" v-model="a.picks.value[idx]" value-key="timestamp" size="small" class="sp-select" clearable :placeholder="`${a.label}：${a.empty}`" :aria-label="`配置 ${idx + 1} ${a.label}`">
                <el-option v-for="p in a.presets.value" :key="p.timestamp" :value="p" :label="p.name" />
            </el-select>
        </div>
    </template>
</template>

<style scoped src="./calcFields.css"></style>
<style scoped>
.sp-button {
    margin: 0;
}
.sp-label {
    width: 60px;
}
.sp-select {
    width: 180px;
    max-width: 100%;
}
</style>
