<script setup lang="ts">
// 傷害計算機共用：點一下顯示說明的 ⓘ 按鈕，說明文字放在 slot
import { InfoFilled } from "@element-plus/icons-vue";

withDefaults(defineProps<{ label?: string }>(), { label: "說明" });
</script>

<template>
    <el-popover trigger="click" :width="280" popper-class="detail-popover">
        <template #reference>
            <button type="button" class="info-tip" :aria-label="label"><el-icon><InfoFilled /></el-icon></button>
        </template>
        <slot />
    </el-popover>
</template>

<style scoped>
.info-tip {
    display: inline-flex;
    flex-shrink: 0;
    margin-left: 0.3rem;
    padding: 0;
    border: 0;
    background: none;
    font-size: 0.78rem;
    vertical-align: middle;
    color: var(--color-text-disabled, #6b7280);
    cursor: pointer;
}
.info-tip:hover {
    color: var(--color-accent-hover, #fcd34d);
}
.info-tip:focus-visible {
    outline: 2px solid var(--color-accent-hover, #fcd34d);
}
</style>

<style>
/* el-popover 的內容會 teleport 到 body，scoped 樣式碰不到，另外開一個全域區塊 */
.detail-popover {
    font-size: 0.78rem;
    line-height: 1.6;
}
</style>
