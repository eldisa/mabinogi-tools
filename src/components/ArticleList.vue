<script setup lang="ts">
import { kindLabel, regionLabel, type Article, type Site } from "../data/articles";

// 網站沒有類型、來源、日期，有填才顯示
defineProps<{ items: (Site & Partial<Article>)[] }>();
</script>

<template>
    <ul class="article-list">
        <li v-for="item in items" :key="item.url" class="article-item">
            <a :href="item.url" target="_blank" rel="noopener noreferrer" class="article-title">{{ item.title }}</a>
            <p v-if="item.note" class="article-note">{{ item.note }}</p>
            <div v-if="item.kind || item.region || item.source || item.date || item.tags?.length" class="article-meta">
                <span v-if="item.kind" class="badge">{{ kindLabel[item.kind] }}</span>
                <span v-if="item.region" class="badge">{{ regionLabel[item.region] }}</span>
                <span v-if="item.source">{{ item.source }}</span>
                <span v-if="item.date" class="date">{{ item.date }}</span>
                <span v-for="tag in item.tags" :key="tag" class="tag">#{{ tag }}</span>
            </div>
        </li>
    </ul>
</template>

<style scoped>
.article-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
}

.article-item {
    padding: 0.75rem 1rem;
    background: #1f2937;
    border: 1px solid #374151;
    border-radius: 8px;
}

.article-title {
    color: #fbbf24;
    font-weight: 600;
    text-decoration: none;
}

.article-title:hover { text-decoration: underline; }

.article-note {
    color: #d1d5db;
    font-size: 0.875rem;
    margin-top: 0.25rem;
}

.article-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.4rem;
    color: #9ca3af;
    font-size: 0.8rem;
}

.badge {
    padding: 0.1rem 0.45rem;
    border-radius: 4px;
    background: #374151;
    color: #e5e7eb;
    font-size: 0.75rem;
}

.date { font-variant-numeric: tabular-nums; }

.tag { color: #93c5fd; }
</style>
