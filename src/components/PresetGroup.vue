<script setup lang="ts" generic="T">
// 傷害計算機共用：把目前的技能次數或破防另存成一組，供「裝備比較」搭配
import { ref } from "vue";
import type { NamedPresetList } from "../composables/useNamedPresets";

/** label：這一組存的是什麼，例如「技能次數組合」；current：目前的值 */
const props = defineProps<{ label: string; list: NamedPresetList<T>; current: T }>();
const emit = defineEmits<{ apply: [data: T] }>();
const { presets, saveAsNew, remove, rename } = props.list;

const name = ref("");
function save() {
    saveAsNew(name.value, props.current);
    name.value = "";
}
</script>

<template>
    <div class="cf-row">
        <el-input v-model="name" placeholder="組合名稱（留空自動命名）" size="small" clearable maxlength="40" class="cf-select" :aria-label="`${label}名稱`" @keyup.enter="save" />
        <el-button size="small" type="primary" @click="save">另存為新組合</el-button>
    </div>
    <div v-if="!presets.length" class="cf-hint">尚無儲存組合。</div>
    <ul v-else class="pg-list">
        <li v-for="(p, idx) in presets" :key="p.timestamp" class="pg-item">
            <el-input :model-value="p.name" size="small" maxlength="40" class="pg-name" :aria-label="`${label}「${p.name}」改名`" @change="(v: string) => rename(idx, v.trim() || p.name)" />
            <el-button size="small" @click="emit('apply', p.data)">套用</el-button>
            <el-button size="small" type="danger" plain :aria-label="`刪除${label}「${p.name}」`" @click="remove(idx)">✕</el-button>
        </li>
    </ul>
</template>

<style scoped src="./calcFields.css"></style>
<style scoped>
.pg-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
}
.pg-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.35rem 0.6rem;
    background: rgba(0, 0, 0, 0.25);
    border-radius: 8px;
}
.pg-item .el-button {
    margin: 0;
}
.pg-name {
    flex: 1;
    min-width: 80px;
}
</style>
