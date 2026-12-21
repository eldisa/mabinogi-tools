<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { articles, sites } from "../data/articles";
import ArticleList from "./ArticleList.vue";

// 依目前路由列出 tools 有填這頁的網站與文章，沒有就不顯示
const route = useRoute();
const related = computed(() => [...sites, ...articles].filter((a) => a.tools?.includes(route.path)));
</script>

<template>
    <details v-if="related.length" class="related-articles">
        <summary>相關網站／文章（{{ related.length }}）</summary>
        <ArticleList :items="related" />
        <RouterLink to="/articles" class="more">查看全部推薦網站／文章 →</RouterLink>
    </details>
</template>

<style scoped>
.related-articles {
    max-width: 800px;
    margin: 2rem auto;
    padding: 0 1rem;
}

summary {
    cursor: pointer;
    color: #fbbf24;
    font-weight: 600;
    margin-bottom: 0.75rem;
}

.more {
    display: inline-block;
    margin-top: 0.75rem;
    color: #9ca3af;
    font-size: 0.875rem;
    text-decoration: none;
}

.more:hover { color: #fbbf24; }
</style>
