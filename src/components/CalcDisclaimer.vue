<script setup lang="ts">
// 計算機共用：頁面最上方的免責聲明。關閉後記住，所有計算機都不再顯示
import { ref } from "vue";
import { readJson, writeJson } from "../composables/useCalculatorStorage";

const KEY = "calc_disclaimer_dismissed_v1";
const visible = ref(readJson<boolean>(KEY) !== true);

function dismiss() {
    visible.value = false;
    writeJson(KEY, true);
}
</script>

<template>
    <el-alert v-if="visible" type="warning" :closable="false" show-icon class="calc-disclaimer" title="免責聲明">
        <p>本站為玩家自製工具，與遊戲官方無關。公式整理自玩家實測與公開資料，部分仍待驗證；計算結果僅供參考，實際數值請以遊戲內為準。</p>
        <!-- el-alert 內建的關閉鈕無法用鍵盤操作，改用一般按鈕 -->
        <el-button size="small" @click="dismiss">知道了，不再顯示</el-button>
    </el-alert>
</template>

<style scoped>
/* 預設的淺底橘字在深色版面上看不清楚，改用深色底 */
.calc-disclaimer.el-alert {
    max-width: 1280px;
    margin: 0 auto 1.5rem;
    background: #1f2937;
    border: 1px solid var(--el-color-warning);
}
.calc-disclaimer p {
    margin: 0 0 0.5rem;
    color: #e5e7eb;
}
</style>
