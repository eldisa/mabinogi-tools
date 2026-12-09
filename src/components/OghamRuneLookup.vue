<script setup lang="ts">
import { ref, computed } from "vue";
import { oghamArcanas } from "../data/ogham";
import { simWords } from "../data/oghamSim";
import { runeCnName } from "../data/oghamRuneCn";

const baseUrl = import.meta.env.BASE_URL;
const imgUrl = (p?: string) => (p ? baseUrl + p : "");

const wordInfo = new Map(simWords.map((w) => [w.name, w]));
const isSpecial = (w: string) => wordInfo.get(w)?.hasArcana ?? false;
const runeLabel = (w: string) => (runeCnName[w] ? `${w}（${runeCnName[w]}）` : w);

// 所有組合攤平
const combos = oghamArcanas.flatMap((a) =>
    a.combos.map((c) => ({ key: `${a.id}-${c.id}`, arcana: a.name, arcanaIcon: a.icon, skill: c.skillName, skillIcon: c.skillIcon, words: c.words })),
);
type Combo = (typeof combos)[number];

// 出現過的符文：特殊在前，其餘依模擬器順序
const runes = simWords.map((w) => w.name).filter((w) => combos.some((c) => c.words.includes(w)));
const usage = (w: string) => combos.filter((c) => c.words.includes(w));

const mode = ref<"lookup" | "matrix" | "compare">("lookup");

// 1. 符文反查
const selectedRune = ref(runes[0]);
const lookupRows = computed(() => usage(selectedRune.value));

// 2. 共用矩陣
const matrixRows = runes.map((w) => {
    const used = usage(w);
    const counts: Record<string, number> = {};
    for (const c of used) counts[c.arcana] = (counts[c.arcana] ?? 0) + 1;
    return { word: w, counts, total: used.length, arcanaCount: Object.keys(counts).length };
});

// 3. 組合對比
const comboA = ref(combos[0].key);
const comboB = ref(combos[1].key);
const findCombo = (key: string) => combos.find((c) => c.key === key)!;
const shared = (a: Combo, b: Combo) => a.words.filter((w) => b.words.includes(w));
const compareRows = computed(() => {
    const a = findCombo(comboA.value);
    return combos
        .filter((c) => c.key !== a.key)
        .map((c) => ({ ...c, shared: shared(a, c) }))
        .filter((c) => c.shared.length)
        .sort((x, y) => y.shared.length - x.shared.length);
});
const pair = computed(() => {
    const a = findCombo(comboA.value);
    const b = findCombo(comboB.value);
    return { a, b, shared: shared(a, b) };
});

const headerStyle = { background: "#374151", color: "#d1d5db" };
const rowStyle = { background: "#1f2937", color: "#e5e7eb" };
</script>

<template>
    <el-card class="bg-gray-800 border-2 border-accent/30 shadow-lg rounded-xl p-4 sm:p-6">
        <el-radio-group v-model="mode">
            <el-radio-button value="lookup">符文反查</el-radio-button>
            <el-radio-button value="matrix">共用矩陣</el-radio-button>
            <el-radio-button value="compare">組合對比</el-radio-button>
        </el-radio-group>
        <p class="mt-2 text-xs text-gray-400">
            <span class="rune-chip rune-chip--special">特殊符文</span>
            <span class="rune-chip ml-1">普通符文</span>
            括號內為陸服名稱
        </p>

        <!-- 1. 符文反查 -->
        <template v-if="mode === 'lookup'">
            <div class="mt-4 flex flex-wrap gap-2">
                <button
                    v-for="w in runes"
                    :key="w"
                    class="rune-btn"
                    :class="{ 'rune-btn--special': isSpecial(w), 'rune-btn--active': selectedRune === w }"
                    :aria-pressed="selectedRune === w"
                    @click="selectedRune = w"
                >
                    <span class="text-lg leading-none">{{ wordInfo.get(w)?.icon }}</span>
                    <span>{{ w }}</span>
                    <span v-if="runeCnName[w]" class="text-xs text-gray-500">{{ runeCnName[w] }}</span>
                    <span class="text-xs text-gray-400">×{{ usage(w).length }}</span>
                </button>
            </div>
            <p class="mt-4 mb-2 text-sm text-gray-300">
                <span class="font-semibold text-accent">{{ runeLabel(selectedRune) }}</span>
                用於 {{ lookupRows.length }} 套組合、{{ new Set(lookupRows.map((c) => c.arcana)).size }} 個祕法
            </p>
            <el-table :data="lookupRows" border :header-cell-style="headerStyle" :row-style="rowStyle">
                <el-table-column label="祕法" width="140">
                    <template #default="{ row }">
                        <span class="flex items-center gap-1.5">
                            <img v-if="row.arcanaIcon" :src="imgUrl(row.arcanaIcon)" alt="" class="h-5 w-5 object-contain" />
                            {{ row.arcana }}
                        </span>
                    </template>
                </el-table-column>
                <el-table-column label="組合技" min-width="140">
                    <template #default="{ row }">
                        <span class="flex items-center gap-1.5">
                            <img v-if="row.skillIcon" :src="imgUrl(row.skillIcon)" alt="" class="h-5 w-5 object-contain" />
                            {{ row.skill }}
                        </span>
                    </template>
                </el-table-column>
                <el-table-column label="符文" min-width="260">
                    <template #default="{ row }">
                        <span
                            v-for="w in row.words"
                            :key="w"
                            class="rune-chip"
                            :class="{ 'rune-chip--special': isSpecial(w), 'rune-chip--hit': w === selectedRune }"
                        >{{ runeLabel(w) }}</span>
                    </template>
                </el-table-column>
            </el-table>
        </template>

        <!-- 2. 共用矩陣 -->
        <template v-else-if="mode === 'matrix'">
            <p class="mt-4 mb-2 text-xs text-gray-400">格內數字為該祕法有幾套組合使用此符文；空白表示沒有。</p>
            <el-table :data="matrixRows" border size="small" :header-cell-style="headerStyle" :row-style="rowStyle">
                <el-table-column label="符文" width="150" fixed>
                    <template #default="{ row }">
                        <span class="rune-chip" :class="{ 'rune-chip--special': isSpecial(row.word) }">{{ runeLabel(row.word) }}</span>
                    </template>
                </el-table-column>
                <el-table-column v-for="a in oghamArcanas" :key="a.id" :label="a.name" min-width="72" align="center">
                    <template #default="{ row }">
                        <span v-if="row.counts[a.name]" class="font-semibold text-accent">{{ row.counts[a.name] }}</span>
                    </template>
                </el-table-column>
                <el-table-column label="組合數" prop="total" width="70" align="center" sortable />
                <el-table-column label="祕法數" prop="arcanaCount" width="70" align="center" sortable />
            </el-table>
        </template>

        <!-- 3. 組合對比 -->
        <template v-else>
            <div class="mt-4 flex flex-wrap items-center gap-3">
                <el-select v-for="(m, i) in [comboA, comboB]" :key="i" :model-value="m" style="width: 240px" filterable
                    :aria-label="i ? '組合 B' : '組合 A'"
                    @update:model-value="(v: string) => (i ? (comboB = v) : (comboA = v))">
                    <template #prefix>{{ i ? "B" : "A" }}</template>
                    <el-option-group v-for="a in oghamArcanas" :key="a.id" :label="a.name">
                        <el-option v-for="c in combos.filter((x) => x.arcana === a.name)" :key="c.key"
                            :label="`${c.arcana}・${c.skill}`" :value="c.key" />
                    </el-option-group>
                </el-select>
            </div>
            <div class="mt-3 p-4 rounded-lg bg-gray-900/50 border border-gray-700 text-sm text-gray-300 space-y-2">
                <div v-for="(c, i) in [pair.a, pair.b]" :key="i">
                    <span class="text-gray-400 mr-2">{{ i ? "B" : "A" }}・{{ c.arcana }}・{{ c.skill }}</span>
                    <span v-for="w in c.words" :key="w" class="rune-chip"
                        :class="{ 'rune-chip--special': isSpecial(w), 'rune-chip--hit': pair.shared.includes(w) }">{{ runeLabel(w) }}</span>
                </div>
                <p>
                    可沿用 <span class="font-bold text-accent">{{ pair.shared.length }}</span> 枚、
                    需更換 <span class="font-bold text-accent">{{ 3 - pair.shared.length }}</span> 枚
                </p>
            </div>

            <h3 class="mt-6 mb-2 font-semibold text-gray-300">與 A 有共用符文的組合</h3>
            <el-table :data="compareRows" border :header-cell-style="headerStyle" :row-style="rowStyle">
                <el-table-column label="祕法" prop="arcana" width="120" />
                <el-table-column label="組合技" prop="skill" min-width="120" />
                <el-table-column label="共用符文" min-width="200">
                    <template #default="{ row }">
                        <span v-for="w in row.shared" :key="w" class="rune-chip" :class="{ 'rune-chip--special': isSpecial(w) }">{{ runeLabel(w) }}</span>
                    </template>
                </el-table-column>
                <el-table-column label="可沿用" width="80" align="center">
                    <template #default="{ row }"><span class="font-semibold text-accent">{{ row.shared.length }}</span></template>
                </el-table-column>
                <el-table-column label="需更換" width="80" align="center">
                    <template #default="{ row }">{{ 3 - row.shared.length }}</template>
                </el-table-column>
            </el-table>
        </template>
    </el-card>
</template>

<style scoped>
.rune-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border-radius: 6px;
    border: 1.5px solid #374151;
    background: #1f2937;
    color: #d1d5db;
    font-size: 0.85rem;
    cursor: pointer;
}
.rune-btn--special {
    border-color: #92400e;
}
.rune-btn--active {
    border-color: #f59e0b;
    background: #2d2207;
    color: #fbbf24;
    font-weight: 600;
}
.rune-chip {
    display: inline-block;
    margin: 2px 4px 2px 0;
    padding: 1px 8px;
    border-radius: 4px;
    background: #374151;
    color: #d1d5db;
    font-size: 0.8rem;
    white-space: nowrap;
}
.rune-chip--special {
    background: #713f12;
    color: #fde68a;
}
.rune-chip--hit {
    outline: 2px solid #f59e0b;
}
</style>
