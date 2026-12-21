<script setup lang="ts">
import { computed, ref } from "vue";
import { articles, sites, kindLabel, type ArticleKind } from "../data/articles";
import ArticleList from "../components/ArticleList.vue";

const kinds = Object.keys(kindLabel) as ArticleKind[];
const tags = [...new Set(articles.flatMap((a) => a.tags))];

const kind = ref<ArticleKind | "">("");
const tag = ref("");

const filtered = computed(() =>
    articles.filter((a) => (!kind.value || a.kind === kind.value) && (!tag.value || a.tags.includes(tag.value))),
);
</script>

<template>
    <div class="articles-container">
        <section class="hero">
            <h1 class="title">推薦網站／文章</h1>
            <p class="subtitle">其他玩家做的工具站、資料站，以及攻略、影片與改版資訊，內容以原作者為準</p>
        </section>

        <section class="section">
            <h2 class="section-title">推薦網站</h2>
            <ArticleList v-if="sites.length" :items="sites" />
            <p v-else class="empty">尚無推薦網站</p>
        </section>

        <section class="section">
            <h2 class="section-title">推薦文章</h2>

            <div v-if="articles.length" class="filters">
                <div class="chip-row" role="group" aria-label="類型">
                    <button type="button" :class="['chip', { active: !kind }]" :aria-pressed="!kind" @click="kind = ''">全部</button>
                    <button
                        v-for="k in kinds"
                        :key="k"
                        type="button"
                        :class="['chip', { active: kind === k }]"
                        :aria-pressed="kind === k"
                        @click="kind = k"
                    >{{ kindLabel[k] }}</button>
                </div>
                <div v-if="tags.length" class="chip-row" role="group" aria-label="標籤">
                    <button type="button" :class="['chip', { active: !tag }]" :aria-pressed="!tag" @click="tag = ''">全部標籤</button>
                    <button
                        v-for="t in tags"
                        :key="t"
                        type="button"
                        :class="['chip', { active: tag === t }]"
                        :aria-pressed="tag === t"
                        @click="tag = t"
                    >#{{ t }}</button>
                </div>
            </div>

            <ArticleList v-if="filtered.length" :items="filtered" />
            <p v-else class="empty">{{ articles.length ? "沒有符合條件的文章" : "尚無推薦文章" }}</p>
        </section>

        <p class="hint">有推薦的網站、文章或影片？歡迎透過 Discord 或
            <a href="https://github.com/eldisa/mabinogi-tools/issues" target="_blank" rel="noopener">GitHub Issues</a>
            告知。
        </p>
    </div>
</template>

<style scoped>
.articles-container {
    max-width: 800px;
    margin: 0 auto;
    padding: 2rem;
}

.hero {
    text-align: center;
    padding: 2rem 1rem 1.5rem;
}

.title {
    font-size: 2rem;
    font-weight: bold;
    color: #fbbf24;
    margin-bottom: 0.5rem;
}

.subtitle, .empty, .hint {
    color: #9ca3af;
}

.section + .section { margin-top: 2.5rem; }

.section-title {
    font-size: 1.2rem;
    font-weight: 600;
    color: #f9fafb;
    padding-bottom: 0.5rem;
    border-bottom: 2px solid #fbbf24;
    display: inline-block;
    margin-bottom: 1.25rem;
}

.filters {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 1.25rem;
}

.chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
}

.chip {
    padding: 0.2rem 0.7rem;
    border: 1px solid #374151;
    border-radius: 999px;
    background: #1f2937;
    color: #d1d5db;
    font-size: 0.8rem;
    cursor: pointer;
}

.chip.active {
    border-color: #fbbf24;
    color: #fbbf24;
}

.empty { padding: 0.5rem 0; }

.hint {
    font-size: 0.875rem;
    margin-top: 1.5rem;
}

.hint a { color: #fbbf24; text-decoration: none; }
.hint a:hover { text-decoration: underline; }

@media (max-width: 640px) {
    .articles-container { padding: 1rem; }
}
</style>
