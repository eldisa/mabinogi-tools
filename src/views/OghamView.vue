<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { InfoFilled } from "@element-plus/icons-vue";
import { oghamArcanas, type OghamComboEffect } from "../data/ogham";
import { simWords, simOptions, runeImg, runeOldName } from "../data/oghamSim";
import { oghamRecommends, recOptions, recLabel, type RecTiers } from "../data/oghamRecommend";
import { oghamBaseSkills } from "../data/oghamBaseSkill";
import { oghamReforgeEquiv } from "../data/oghamReforgeEquiv";
import OghamRuneLookup from "../components/OghamRuneLookup.vue";
import RuneLangSelect from "../components/RuneLangSelect.vue";
import { runeLangs, runeNamesOf } from "../composables/useRuneLang";
import { useAccountSync } from "../composables/useAccountSync";

const baseUrl = import.meta.env.BASE_URL;
const imgUrl = (p?: string | null) => (p ? baseUrl + p : "");

// 符文詞 → 官方符文圖示，資料沿用模擬器的 simWords
const wordId = new Map(simWords.map((w) => [w.name, w.id]));
const runeIcon = (name: string) => (wordId.has(name) ? imgUrl(runeImg(wordId.get(name)!)) : "");

const page = ref<"combo" | "rune">("combo");

// 支援歐甘詞條的傷害計算機
const calculators = [
    { title: "聖盾騎士", path: "/shield-knight" },
    { title: "魔法", path: "/magic-calculator" },
    { title: "煉金術", path: "/alchemy-calculator" },
    { title: "人偶", path: "/marionette-calculator" },
];

// 記住最後選擇的祕法（無法存取 localStorage 時退回第一個）
const ARCANA_KEY = "ogham-arcana";
const savedId = (() => {
    try {
        return Number(localStorage.getItem(ARCANA_KEY));
    } catch {
        return NaN;
    }
})();
const selectedId = ref(oghamArcanas.some((a) => a.id === savedId) ? savedId : oghamArcanas[0].id);
const arcana = computed(() => oghamArcanas.find((a) => a.id === selectedId.value) ?? oghamArcanas[0]);
function saveArcana() {
    try {
        localStorage.setItem(ARCANA_KEY, String(selectedId.value));
    } catch {
        /* 隱私模式等無法儲存時忽略 */
    }
}
// 只有一個值、無法合併，登入時以帳號上的為準
const accountSync = useAccountSync("ogham_arcana", selectedId, (_local, remote) => remote, saveArcana);
watch(selectedId, () => {
    onArcanaChange();
    saveArcana();
    accountSync.push();
});

// 目前選中的組合技（預設第一個有說明的）
const activeComboId = ref(arcana.value.combos[0]?.id ?? 0);
const activeCombo = computed(() => arcana.value.combos.find((c) => c.id === activeComboId.value) ?? arcana.value.combos[0]);

const availablePoints = computed(() => Object.keys(activeCombo.value?.points ?? {}).map(Number).sort((a, b) => a - b));
const activePoint = ref(9);
const currentText = computed(() => activeCombo.value?.points[String(activePoint.value)] ?? "");

// 顯示韓文原文（翻譯對照用）
const showKo = ref(false);
const currentTextKo = computed(() => activeCombo.value?.pointsKo[String(activePoint.value)] ?? "");

const NUM_RE = /\d+(?:\.\d+)?%?/g;

// 找出此組合各點數之間「會變動」的數字位置（多半是倍率）
const changingPositions = computed<Set<number> | null>(() => {
    const combo = activeCombo.value;
    if (!combo) return null;
    const seqs = availablePoints.value.map((p) => combo.points[String(p)]?.match(NUM_RE) ?? []);
    if (seqs.length < 2) return null;
    const len = seqs[0].length;
    if (!seqs.every((s) => s.length === len)) return null; // 結構不一致 → 退回
    const set = new Set<number>();
    for (let i = 0; i < len; i++) {
        if (new Set(seqs.map((s) => s[i])).size > 1) set.add(i);
    }
    return set;
});

// 將目前點數說明切成段落，標示會變動的數字（倍率）
const currentSegments = computed(() => {
    const changing = changingPositions.value;
    const lines: { text: string; hi: boolean }[][] = [];
    let numIdx = 0;
    for (const line of currentText.value.split("\n")) {
        const segs: { text: string; hi: boolean }[] = [];
        let last = 0;
        let m: RegExpExecArray | null;
        NUM_RE.lastIndex = 0;
        while ((m = NUM_RE.exec(line)) !== null) {
            if (m.index > last) segs.push({ text: line.slice(last, m.index), hi: false });
            const hi = changing ? changing.has(numIdx) : m[0].endsWith("%");
            segs.push({ text: m[0], hi });
            last = m.index + m[0].length;
            numIdx++;
        }
        if (last < line.length) segs.push({ text: line.slice(last), hi: false });
        lines.push(segs);
    }
    return lines;
});

const onArcanaChange = () => {
    const a = arcana.value;
    activeComboId.value = a.combos[0]?.id ?? 0;
    const pts = availablePoints.value;
    if (!pts.includes(activePoint.value)) activePoint.value = pts[pts.length - 1] ?? 9;
};

// 與符文查詢的「職業需求」共用祕法選擇
const arcanaName = computed({
    get: () => arcana.value.name,
    set: (name: string) => {
        const a = oghamArcanas.find((x) => x.name === name);
        if (!a || a.id === selectedId.value) return;
        selectedId.value = a.id;
    },
});

// 滿級效果換算成同效果細工/月餅詞條的等級，例：重擊 50% ÷ 10%/級 = 5 級
const reforgeEquiv = (row: OghamComboEffect) =>
    (oghamReforgeEquiv[row.option] ?? []).map((e) => ({
        ...e,
        level: Math.round((parseFloat(row.base) / e.step) * 10) / 10,
    }));

// 推薦詞條（依目前組合技）：橘色＝特殊符文、灰色＝普通符文，各自分層排序
const recommend = computed(() => oghamRecommends[arcana.value.name]?.[activeCombo.value?.skillName ?? ""]);
const rankIn = (tiers: RecTiers | undefined, option: string) => {
    const i = tiers?.findIndex((t) => t.some((item) => recOptions(item).includes(option))) ?? -1;
    return i < 0 ? undefined : i + 1;
};
const recRanks = (row: OghamComboEffect) => ({
    special: rankIn(recommend.value?.special, row.option),
    normal: rankIn(recommend.value?.normal, row.option),
});
const effectRows = computed(() => {
    const best = (row: OghamComboEffect) => Math.min(recRanks(row).special ?? 99, recRanks(row).normal ?? 99);
    return arcana.value.effectTable
        .map((row, i) => ({ row, i, b: best(row) }))
        .sort((a, b) => a.b - b.b || a.i - b.i)
        .map((x) => x.row);
});
if (import.meta.env.DEV) {
    // 灰色符文可出任何才能詞條，所以詞條名稱對照模擬器的完整詞條池
    const allOptions = new Map(simOptions.map((o) => [o.name, o]));
    for (const [name, combos] of Object.entries(oghamRecommends)) {
        const a = oghamArcanas.find((x) => x.name === name);
        if (!a) console.warn(`[oghamRecommend] 找不到祕法：${name}`);
        for (const [skill, rec] of Object.entries(combos)) {
            if (a && !a.combos.some((c) => c.skillName === skill)) console.warn(`[oghamRecommend] 找不到組合技：${name} / ${skill}`);
            for (const [kind, tiers] of [["special", rec.special], ["normal", rec.normal]] as const)
                for (const opt of tiers?.flat().flatMap(recOptions) ?? []) {
                    const o = allOptions.get(opt);
                    if (!o) console.warn(`[oghamRecommend] 找不到詞條：${name} / ${skill} / ${opt}`);
                    else if (kind === "normal" && o.kind === "arcana")
                        console.warn(`[oghamRecommend] 灰色符文不會出祕法詞條：${name} / ${skill} / ${opt}`);
                }
        }
    }
}

const categoryColor =(cat: OghamComboEffect["category"]): string =>
    cat === "祕法" ? "text-red-400" : cat === "主要才能" ? "text-blue-400" : "text-green-400";
</script>

<template>
    <div class="min-h-screen bg-gray-900 text-gray-100 py-6 px-4 sm:px-6 bg-texture-dark">
        <div class="max-w-4xl mx-auto">
            <header class="mb-6 text-center pt-8 pb-2">
                <h1 class="text-4xl sm:text-5xl font-bold text-gradient mb-2 tracking-wide font-serif drop-shadow-lg">
                    歐甘符文（Ogham）
                </h1>
                <p class="text-base text-gray-400 mt-3">查詢各祕法的符文組合技與詞條效果</p>
            </header>

            <div role="note" class="mb-6 rounded-lg border border-amber-500/60 bg-gray-800 p-4 text-sm leading-relaxed text-gray-200">
                <p class="mb-1 font-semibold text-amber-400">免責聲明</p>
                <p>本站為玩家自製工具，與遊戲官方無關，詞條資料與推薦僅供參考。詞條的實際效益與實戰情況有關，請依自己的裝備與打法判斷。</p>
                <p class="mt-1">
                    部分職業可以使用本站的傷害計算機作為參考：<template v-for="(c, i) in calculators" :key="c.path"
                        ><template v-if="i">、</template><RouterLink :to="c.path" class="text-accent underline">{{ c.title }}</RouterLink></template
                    >
                </p>
            </div>

            <el-radio-group v-model="page" size="large" class="mb-4 flex justify-center">
                <el-radio-button value="combo">組合技</el-radio-button>
                <el-radio-button value="rune">符文查詢</el-radio-button>
            </el-radio-group>

            <RuneLangSelect class="mb-4 justify-center" />

            <OghamRuneLookup v-if="page === 'rune'" v-model:arcana="arcanaName" />

            <el-card v-else class="bg-gray-800 border-2 border-accent/30 shadow-lg rounded-xl p-4 sm:p-6">
                <!-- 祕法選擇 -->
                <el-select v-model="selectedId" size="large" style="width: 240px">
                    <el-option v-for="a in oghamArcanas" :key="a.id" :label="a.name" :value="a.id">
                        <span class="flex items-center gap-2">
                            <img v-if="a.icon" :src="imgUrl(a.icon)" alt="" class="h-5 w-5 object-contain" />
                            {{ a.name }}
                        </span>
                    </el-option>
                </el-select>
                <el-checkbox v-model="showKo" class="!ml-4">
                    <span class="text-sm text-gray-300">顯示韓文原文</span>
                    <span class="text-xs text-gray-500 ml-1">（對照用）</span>
                </el-checkbox>

                <!-- 組合技按鈕 -->
                <div class="mt-4 flex flex-wrap gap-2">
                    <button
                        v-for="c in arcana.combos"
                        :key="c.id"
                        class="combo-btn"
                        :class="{ 'combo-btn--active': activeComboId === c.id }"
                        @click="activeComboId = c.id"
                    >
                        <img v-if="c.skillIcon" :src="imgUrl(c.skillIcon)" alt="" class="h-6 w-6 object-contain" />
                        {{ c.skillName }}
                        <span v-if="c.krOnly" class="text-xs text-gray-500">（台服未開放）</span>
                    </button>
                </div>

                <!-- 符文格 -->
                <div v-if="activeCombo?.words.length" class="mt-4 flex flex-wrap gap-2">
                    <div v-for="(w, i) in activeCombo.words" :key="i" class="word-tile">
                        <img v-if="runeIcon(w)" :src="runeIcon(w)" alt="" class="h-10 w-10" />
                        <span class="text-xs text-gray-500">#{{ wordId.get(w) }}</span>
                        <span v-for="n in runeNamesOf(w)" :key="n">{{ n }}</span>
                        <span v-if="runeLangs.includes('tw') && runeOldName[w]" class="text-xs text-gray-500">舊：{{ runeOldName[w] }}</span>
                    </div>
                </div>

                <!-- 示意圖 -->
                <details v-if="activeCombo?.inGameImg" class="mt-5">
                    <summary class="cursor-pointer font-semibold text-gray-300 hover:text-accent">組合技能使用畫面</summary>
                    <!-- key：換圖時重建元素，避免大檔 webp 載入前仍顯示舊圖 -->
                    <img :key="activeCombo.inGameImg" :src="imgUrl(activeCombo.inGameImg)" alt="組合技能" class="combo-img mt-2" loading="lazy" />
                </details>

                <!-- 原本技能效果（未套用組合，供對照） -->
                <details v-if="activeCombo && oghamBaseSkills[activeCombo.skillName]" class="mt-3">
                    <summary class="cursor-pointer font-semibold text-gray-300 hover:text-accent">
                        {{ activeCombo.skillName }} 原本的技能效果
                        <span class="text-xs font-normal text-gray-500">（滿等 15 級，未套用組合）</span>
                    </summary>
                    <div class="mt-2 p-4 rounded-lg bg-gray-900/50 border border-gray-700">
                        <p class="text-sm text-gray-300 leading-relaxed whitespace-pre-line">{{ oghamBaseSkills[activeCombo.skillName] }}</p>
                    </div>
                </details>

                <!-- 點數效果按鈕 -->
                <div v-if="availablePoints.length" class="mt-5 flex flex-wrap gap-2">
                    <button
                        v-for="p in availablePoints"
                        :key="p"
                        class="point-btn"
                        :class="{ 'point-btn--active': activePoint === p }"
                        @click="activePoint = p"
                    >
                        {{ p }} 點效果
                    </button>
                </div>

                <!-- 效果說明 -->
                <div class="mt-4 grid gap-3" :class="showKo && currentTextKo ? 'sm:grid-cols-2' : 'grid-cols-1'">
                    <div class="p-4 rounded-lg bg-gray-900/50 border border-gray-700">
                        <p
                            v-for="(segs, i) in currentSegments"
                            :key="i"
                            class="text-sm text-gray-300 leading-relaxed min-h-[0.5rem]"
                            :class="i === 0 ? 'font-bold text-accent mb-1' : ''"
                        >
                            <template v-for="seg in segs">
                                <span :class="seg.hi && i !== 0 ? 'text-accent font-bold' : ''">{{ seg.text }}</span>
                            </template>
                        </p>
                        <p v-if="!currentText" class="text-sm text-gray-500">此組合的效果說明資料待補</p>
                        <p v-else-if="activeCombo?.krOnly" class="mt-2 text-xs text-gray-500">* 台服尚未開放，說明翻譯自韓服</p>
                    </div>
                    <div
                        v-if="showKo && currentTextKo"
                        class="p-4 rounded-lg bg-gray-900/30 border border-dashed border-gray-600"
                    >
                        <p class="text-xs text-gray-500 mb-1">韓文原文</p>
                        <p
                            v-for="(line, i) in currentTextKo.split('\n')"
                            :key="i"
                            class="text-sm text-gray-400 leading-relaxed min-h-[0.5rem]"
                        >
                            {{ line }}
                        </p>
                    </div>
                </div>

                <!-- 推薦詞條（依目前組合技） -->
                <div v-if="recommend" class="mt-6 p-4 rounded-lg bg-gray-900/50 border border-accent/30">
                    <h3 class="font-semibold text-accent mb-2">{{ activeCombo?.skillName }} 推薦詞條</h3>
                    <div class="grid gap-4 sm:grid-cols-2">
                        <div v-for="col in [
                            { key: 'special', title: '橘色（特殊）符文', tiers: recommend.special },
                            { key: 'normal', title: '灰色符文', tiers: recommend.normal },
                        ]" :key="col.key">
                            <p class="text-sm mb-1" :class="col.key === 'special' ? 'text-orange-400' : 'text-gray-400'">{{ col.title }}</p>
                            <ol v-if="col.tiers?.length" class="space-y-1 text-sm text-gray-200">
                                <li v-for="(tier, i) in col.tiers" :key="i" class="flex gap-2">
                                    <span class="text-accent font-semibold w-6 flex-shrink-0">#{{ i + 1 }}</span>
                                    <span>{{ tier.map(recLabel).join(" ≒ ") }}</span>
                                </li>
                            </ol>
                            <p v-else class="text-sm text-gray-500">尚無推薦</p>
                        </div>
                    </div>
                    <p v-if="recommend.note" class="mt-2 text-xs text-amber-300/80">{{ recommend.note }}</p>
                    <p class="mt-2 text-xs text-gray-500">
                        * 整理自其他人蒐集之資料（{{ recommend.source ?? "玩家整理" }}），見仁見智，僅供參考，且可能會隨著改版而改變優劣
                    </p>
                    <p class="text-xs text-gray-500">* 同一層（≒）為優先度差不多或擇一</p>
                </div>

                <!-- 詞條效果總表 -->
                <h2 class="section-title text-xl font-bold text-accent mt-8 mb-2">
                    {{ arcana.name }} 相關符文詞條效果
                </h2>
                <p class="mb-3 flex items-center gap-1 text-xs text-gray-400">
                    <el-icon class="text-accent"><InfoFilled /></el-icon>
                    標示
                    <el-icon class="text-accent"><InfoFilled /></el-icon>
                    的「祕法」分類為特殊符文專用
                </p>
                <el-table
                    :data="effectRows"
                    border
                    class="rounded-lg overflow-hidden"
                    :header-cell-style="{ background: '#374151', color: '#d1d5db' }"
                    :row-style="{ background: '#1f2937', color: '#e5e7eb' }"
                >
                    <el-table-column label="分類" width="120" align="center">
                        <template #default="{ row }">
                            <span :class="categoryColor(row.category)" class="font-semibold">{{ row.category }}</span>
                            <el-icon v-if="row.special" class="text-accent ml-1 align-middle">
                                <InfoFilled />
                            </el-icon>
                        </template>
                    </el-table-column>

                    <el-table-column label="詞條" min-width="260">
                        <template #default="{ row }">
                            <div class="flex items-start gap-1.5 text-sm text-gray-200">
                                <img
                                    v-if="row.skillIcon"
                                    :src="imgUrl(row.skillIcon)"
                                    alt=""
                                    class="h-4 w-4 object-contain mt-0.5 flex-shrink-0"
                                />
                                <span>{{ row.option }}</span>
                                <span v-if="recRanks(row).special" class="rec-badge rec-badge--special">橘 #{{ recRanks(row).special }}</span>
                                <span v-if="recRanks(row).normal" class="rec-badge rec-badge--normal">灰 #{{ recRanks(row).normal }}</span>
                            </div>
                            <div v-if="row.note" class="flex items-start gap-1 text-xs text-gray-400 mt-0.5 pl-5">
                                <el-icon class="text-accent mt-0.5 flex-shrink-0"><InfoFilled /></el-icon>
                                <span>{{ row.note }}</span>
                            </div>
                            <div v-if="showKo" class="text-xs text-gray-500 mt-0.5 pl-5">{{ row.optionKo }}</div>
                        </template>
                    </el-table-column>

                    <el-table-column label="滿級的效果" width="110" align="right">
                        <template #default="{ row }">
                            <span class="font-semibold text-accent">{{ row.base }}</span>
                        </template>
                    </el-table-column>

                    <el-table-column label="對應的細工/月餅" min-width="190">
                        <template #default="{ row }">
                            <div v-for="e in reforgeEquiv(row)" :key="e.name" class="text-sm text-gray-300">
                                <span class="text-xs text-gray-500">[{{ e.src }}]</span>
                                {{ e.name }}
                                <span class="font-semibold text-accent whitespace-nowrap">{{ e.level }} 級</span>
                            </div>
                        </template>
                    </el-table-column>
                </el-table>

                <p class="mt-3 text-right text-xs text-gray-600">
                    * 台服已開放的組合與詞條為台服官方資料；未開放的組合翻譯自韓服，可能有出入，歡迎回報。
                </p>
            </el-card>
        </div>
    </div>
</template>

<style scoped>
.rec-badge {
    flex-shrink: 0;
    padding: 0 6px;
    border-radius: 4px;
    font-size: 0.7rem;
    line-height: 1.25rem;
    font-weight: 600;
}
.rec-badge--special {
    background: #9a3412;
    color: #fed7aa;
}
.rec-badge--normal {
    background: #4b5563;
    color: #e5e7eb;
}
.combo-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    height: 38px;
    font-size: 0.9rem;
    border-radius: 8px;
    border: 1.5px solid #374151;
    background: #1f2937;
    color: #d1d5db;
    cursor: pointer;
    transition: all 0.15s;
}
.combo-btn:hover {
    border-color: #6b7280;
}
.combo-btn--active {
    border-color: #f59e0b;
    background: #2d2207;
    color: #fbbf24;
    font-weight: 600;
}

.word-tile {
    min-width: 64px;
    min-height: 56px;
    padding: 6px 10px;
    border: 1px solid #4b5563;
    border-radius: 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    background: #111827;
    color: #fbbf24;
    font-size: 0.85rem;
    font-weight: 600;
}


.combo-img {
    max-width: 100%;
    width: 600px;
    display: block;
    margin: 0 auto;
    border-radius: 8px;
}

.point-btn {
    padding: 5px 12px;
    font-size: 0.85rem;
    border-radius: 6px;
    border: 1.5px solid #374151;
    background: #1f2937;
    color: #d1d5db;
    cursor: pointer;
    transition: all 0.15s;
}
.point-btn:hover {
    border-color: #6b7280;
}
.point-btn--active {
    border-color: #f59e0b;
    background: #2d2207;
    color: #fbbf24;
    font-weight: 600;
}
</style>
