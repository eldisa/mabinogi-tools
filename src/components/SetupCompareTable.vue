<script setup lang="ts">
// 傷害計算機共用：裝備比較表。每格附上和第一欄的差距，每列最高的標亮；要比哪些配置由各頁自己挑
import { computed } from "vue";
import { fmtGain, fmtInt } from "../utils/calcFormat";
import { getSkillIcon } from "../utils/image";

const props = defineProps<{
    skills: readonly { id: string; label: string; imageId?: number }[];
    /** damages 依 skills 的順序；null = 沒選配置、技能不能用或沒填使用次數 */
    columns: { name: string; damages: (number | null)[]; total: number | null }[];
    /** 只列數值、不比高低的列（例如攻擊力） */
    infoRows?: { label: string; values: string[] }[];
}>();

const rows = computed(() =>
    [
        ...props.skills.map((s, i) => ({ ...s, values: props.columns.map((c) => c.damages[i]) })),
        { id: "total", label: "總輸出（依技能使用次數）", imageId: undefined, values: props.columns.map((c) => c.total) },
    ].map((row) => {
        const valid = row.values.filter((v): v is number => v !== null);
        const max = Math.max(...valid);
        const differs = valid.some((v) => v !== max);
        const base = row.values[0];
        return {
            ...row,
            cells: row.values.map((v) => ({
                text: v === null ? "—" : fmtInt(v),
                best: differs && v === max,
                diff: v !== null && base && v !== base ? fmtGain(v / base - 1, 2) : "",
            })),
        };
    }),
);
</script>

<template>
    <div class="ct-wrap">
        <table class="ct">
            <thead>
                <tr>
                    <th scope="col">技能（期望值）</th>
                    <th v-for="(c, i) in columns" :key="i" scope="col">{{ c.name }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="r in infoRows" :key="r.label">
                    <th scope="row">{{ r.label }}</th>
                    <td v-for="(v, i) in r.values" :key="i">{{ v }}</td>
                </tr>
                <tr v-for="r in rows" :key="r.id">
                    <th scope="row">
                        <img v-if="r.imageId" width="20" height="20" :src="getSkillIcon(r.imageId)" alt="" class="ct-icon" />
                        {{ r.label }}
                    </th>
                    <td v-for="(c, i) in r.cells" :key="i" :class="{ 'ct-best': c.best }">
                        {{ c.text }}<span v-if="c.diff" class="ct-diff">{{ c.diff }}</span>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
    <div class="ct-hint">百分比是和第一欄相比。</div>
</template>

<style scoped src="./calcTable.css"></style>
