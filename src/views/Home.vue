<script setup lang="ts">
import { useRouter } from "vue-router";
import { announcements, todoItems } from "../data/changelog";
import MarqueeBanner from "../components/MarqueeBanner.vue";
import NavSearch from "../components/NavSearch.vue";
import { navGroups } from "../data/navigation";

const router = useRouter();

const latestAnnouncements = announcements.slice(0, 3);
// 進行中全列，再補最多 2 個接下來要做的
const currentTodos = [
    ...todoItems.filter((t) => t.status === "in_progress"),
    ...todoItems.filter((t) => t.status === "planned").slice(0, 2),
];

const typeLabel: Record<string, string> = { new: "新功能", fix: "修正", update: "更新" };
const typeClass: Record<string, string> = { new: "badge-new", fix: "badge-fix", update: "badge-update" };

const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((item) => !item.hideOnHome) }))
    .filter((g) => g.items.length);

const navigateTo = (path: string) => {
    router.push(path);
};
</script>

<template>
    <div class="home-container">
        <MarqueeBanner />

        <section class="hero">
            <h1 class="title">
                <span class="text-gradient">瑪奇小工具</span>
            </h1>
            <p class="subtitle">Mabinogi Tools</p>
            <p class="description">為瑪奇玩家打造的實用工具集合，幫助你更好地規劃裝備與資源</p>
        </section>

        <section class="home-search">
            <NavSearch />
        </section>

        <div class="home-news">
            <section class="announcements">
                <div class="announcements-header">
                    <h2 class="section-title">最新公告</h2>
                    <button class="view-all" @click="router.push('/changelog')">查看全部 →</button>
                </div>
                <ul class="announcement-list">
                    <li v-for="(item, i) in latestAnnouncements" :key="i" class="announcement-item">
                        <span class="ann-date">{{ item.date }}</span>
                        <span :class="['badge', typeClass[item.type]]">{{ typeLabel[item.type] }}</span>
                        <span class="ann-text">{{ item.text }}</span>
                    </li>
                </ul>
            </section>

            <section class="announcements">
                <div class="announcements-header">
                    <h2 class="section-title">近況</h2>
                    <button class="view-all" @click="router.push('/changelog')">完整規劃 →</button>
                </div>
                <ul class="announcement-list">
                    <li v-for="item in currentTodos" :key="item.title" class="announcement-item">
                        <span :class="['badge', item.status === 'in_progress' ? 'badge-doing' : 'badge-planned']">
                            {{ item.status === "in_progress" ? "進行中" : "接下來" }}
                        </span>
                        <RouterLink v-if="item.path" :to="item.path" class="ann-text ann-link">{{ item.title }}</RouterLink>
                        <span v-else class="ann-text">{{ item.title }}</span>
                    </li>
                </ul>
            </section>
        </div>

        <section v-for="group in groups" :key="group.label" class="features">
            <h2 class="section-title">{{ group.label }}</h2>
            <div class="feature-grid">
                <RouterLink
                    v-for="feature in group.items"
                    :key="feature.path"
                    :to="feature.path"
                    class="feature-card"
                >
                    <div class="feature-icon">
                        <el-icon :size="32">
                            <component :is="feature.icon" />
                        </el-icon>
                    </div>
                    <h3 class="feature-title">{{ feature.title }}</h3>
                    <p v-if="feature.note" class="feature-note">{{ feature.note }}</p>
                    <p class="feature-description">{{ feature.description }}</p>
                </RouterLink>
            </div>
        </section>

        <section class="info">
            <div class="info-card">
                <h3>關於本工具</h3>
                <p>
                    本工具所使用的資料皆來自玩家社群的觀察與實測，力求接近實際數值，但仍可能有誤差。
                    如有發現錯誤或建議，歡迎回報。
                </p>
                <div class="info-actions">
                    <el-button type="primary" plain @click="navigateTo('/about')">了解更多</el-button>
                    <el-button plain @click="navigateTo('/changelog')">更新紀錄</el-button>
                    <!-- 推薦網站／文章暫不上線 -->
                    <!-- <el-button plain @click="navigateTo('/articles')">推薦網站／文章</el-button> -->
                    <el-button plain @click="navigateTo('/sponsor')">💙 贊助支持</el-button>
                </div>
            </div>
        </section>
    </div>
</template>

<style scoped>
.home-container {
    max-width: 1200px;
    margin: 0 auto;
    padding: 2rem;
}

.hero {
    text-align: center;
    padding: 3rem 1rem;
}

.title {
    font-size: 3rem;
    font-weight: bold;
    margin-bottom: 0.5rem;
}

.text-gradient {
    background: linear-gradient(135deg, #fbbf24, #f59e0b);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
}

.subtitle {
    font-size: 1.25rem;
    color: var(--color-text-secondary, #9ca3af);
    margin-bottom: 1rem;
}

.description {
    font-size: 1.1rem;
    color: var(--color-text-secondary, #9ca3af);
    max-width: 600px;
    margin: 0 auto;
}

/* 公告區 */
.home-news {
    display: grid;
    grid-template-columns: 3fr 2fr;
    gap: 1.5rem;
    margin-top: 2rem;
}

@media (max-width: 768px) {
    .home-news { grid-template-columns: 1fr; }
}

.announcements-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 1rem;
}

.view-all {
    background: none;
    border: none;
    color: #fbbf24;
    font-size: 0.85rem;
    cursor: pointer;
    padding: 0;
}

.view-all:hover {
    text-decoration: underline;
}

.announcement-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.announcement-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.625rem 1rem;
    background: var(--color-surface, #1f2937);
    border: 1px solid var(--color-border, #374151);
    border-radius: 8px;
    font-size: 0.875rem;
}

.ann-date {
    color: #6b7280;
    font-size: 0.8rem;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
}

.badge {
    flex-shrink: 0;
    padding: 0.125rem 0.5rem;
    border-radius: 4px;
    font-size: 0.75rem;
    font-weight: 600;
}

.badge-new    { background: #14532d; color: #4ade80; }
.badge-fix    { background: #450a0a; color: #f87171; }
.badge-update { background: #422006; color: #fbbf24; }
.badge-doing   { background: #3b1f5e; color: #c4b5fd; }
.badge-planned { background: #1e3a5f; color: #93c5fd; }

.ann-link { color: #fbbf24; text-decoration: none; }
.ann-link:hover { text-decoration: underline; }

.ann-text {
    color: #e5e7eb;
}

.features {
    margin-top: 3rem;
}

.section-title {
    font-size: 1.5rem;
    color: var(--color-text-primary, #f9fafb);
    margin-bottom: 1.5rem;
    padding-bottom: 0.5rem;
    border-bottom: 2px solid var(--color-gold-400, #fbbf24);
    display: inline-block;
}

.feature-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 1.5rem;
}

.home-search {
    max-width: 480px;
    margin: 0 auto;
}

.feature-card {
    display: block;
    text-decoration: none;
    background: var(--color-surface, #1f2937);
    border: 1px solid var(--color-border, #374151);
    border-radius: 12px;
    padding: 1.5rem;
    cursor: pointer;
    transition: all 0.3s ease;
}

.feature-card:hover,
.feature-card:focus-visible {
    border-color: var(--color-gold-400, #fbbf24);
    transform: translateY(-4px);
    box-shadow: 0 8px 25px rgba(251, 191, 36, 0.15);
}

.feature-icon {
    color: var(--color-gold-400, #fbbf24);
    margin-bottom: 1rem;
}

.feature-title {
    font-size: 1.2rem;
    color: var(--color-text-primary, #f9fafb);
    margin-bottom: 0.5rem;
}

.feature-note {
    font-size: 0.75rem;
    color: #6b7280;
    margin-bottom: 0.25rem;
}

.feature-description {
    font-size: 0.9rem;
    color: var(--color-text-secondary, #9ca3af);
    line-height: 1.5;
}

.info {
    margin-top: 3rem;
}

.info-card {
    background: var(--color-surface, #1f2937);
    border: 1px solid var(--color-border, #374151);
    border-radius: 12px;
    padding: 2rem;
    text-align: center;
}

.info-card h3 {
    font-size: 1.25rem;
    color: var(--color-text-primary, #f9fafb);
    margin-bottom: 1rem;
}

.info-card p {
    color: var(--color-text-secondary, #9ca3af);
    margin-bottom: 1.5rem;
    max-width: 600px;
    margin-left: auto;
    margin-right: auto;
}

.info-actions {
    display: flex;
    gap: 0.75rem;
    justify-content: center;
}

@media (max-width: 768px) {
    .home-container {
        padding: 1rem;
    }

    .hero {
        padding: 2rem 0.5rem;
    }

    .title {
        font-size: 2rem;
    }

    .subtitle {
        font-size: 1rem;
    }

    .description {
        font-size: 1rem;
    }

    .feature-grid {
        grid-template-columns: 1fr;
    }
}
</style>
