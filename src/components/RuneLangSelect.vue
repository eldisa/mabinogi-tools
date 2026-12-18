<script setup lang="ts">
import { RUNE_LANGS, runeLangs } from "../composables/useRuneLang";
</script>

<!-- 符文名稱顯示語言（符文頁與模擬器共用同一設定） -->
<template>
    <div class="flex flex-wrap items-center gap-x-4 text-sm text-gray-300">
        <span>符文名稱</span>
        <el-checkbox-group v-model="runeLangs" :min="1" aria-label="符文名稱顯示語言">
            <el-checkbox v-for="l in RUNE_LANGS" :key="l.key" :value="l.key" class="!mr-4 last:!mr-0">{{ l.label }}</el-checkbox>
        </el-checkbox-group>
    </div>
</template>
