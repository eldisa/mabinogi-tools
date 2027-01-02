<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";

type Message = { text: string; to?: string };

const MESSAGES: Message[] = [
    { text: "符文詞條不知道洗什麼？快點進歐甘符文看看", to: "/ogham" },
    { text: "不知道詞條有多好洗？快點進歐甘符文模擬器證明你的歐洲皇室血統", to: "/ogham-simulator" },
    { text: "徵求各祕法一分鐘技能使用次數，幫計算機做樣板！", to: "/changelog" },
];
const BIRTHDAY_MESSAGE: Message = { text: "🎂 憨比生日快樂 🎉" };
const BIRTHDAY_CHANCE = 0.3; // 每次載入時，生日文案加入輪播的機率
const NEW_YEAR_MESSAGES: Message[] = [{ text: "🎆 新年快樂 🎉" }];
const REPEAT_COUNT = 4; // 確保單組寬度在桌面寬螢幕下仍大於可視窗口，避免捲動到後段出現空白
const NEW_YEAR_REPEAT_COUNT = 20; // 新年文案較短，需重複更多次才能填滿寬螢幕
const SECONDS_PER_CHAR = 0.25; // 依字數計算動畫時長，文案變長時捲動速度不變

const visible = ref(true);

// 使用者當地時間 1/1 整天顯示新年快樂；定時檢查，讓跨日時開著的頁面也會自動切換
const checkNewYear = () => {
    const now = new Date();
    return now.getMonth() === 0 && now.getDate() === 1;
};
const isNewYear = ref(checkNewYear());
const timer = setInterval(() => (isNewYear.value = checkNewYear()), 1000);
onUnmounted(() => clearInterval(timer));

const regularMessages = Math.random() < BIRTHDAY_CHANCE ? [...MESSAGES, BIRTHDAY_MESSAGE] : MESSAGES;
const messages = computed(() => (isNewYear.value ? NEW_YEAR_MESSAGES : regularMessages));
const items = computed(() =>
    Array.from({ length: isNewYear.value ? NEW_YEAR_REPEAT_COUNT : REPEAT_COUNT }, () => messages.value).flat(),
);
const scrollDuration = computed(() => `${items.value.map((m) => m.text).join("").length * SECONDS_PER_CHAR}s`);

const dismiss = () => {
    visible.value = false;
};
</script>

<template>
    <div v-if="visible" class="marquee-banner" role="status" aria-live="polite">
        <div class="banner-badge">{{ isNewYear ? "🎊 新年" : "✨ 推薦" }}</div>

        <div class="marquee-viewport">
            <div class="marquee-track" :style="{ animationDuration: scrollDuration }">
                <div class="marquee-group">
                    <component
                        :is="message.to ? RouterLink : 'span'"
                        v-for="(message, i) in items"
                        :key="i"
                        :to="message.to"
                        class="marquee-item"
                        :tabindex="message.to ? (i < messages.length ? 0 : -1) : undefined"
                        :aria-hidden="i >= messages.length || undefined"
                        >{{ message.text }}</component
                    >
                </div>

                <div class="marquee-group" aria-hidden="true">
                    <component
                        :is="message.to ? RouterLink : 'span'"
                        v-for="(message, i) in items"
                        :key="i"
                        :to="message.to"
                        class="marquee-item"
                        :tabindex="message.to ? -1 : undefined"
                        >{{ message.text }}</component
                    >
                </div>
            </div>
        </div>

        <button class="marquee-close" type="button" aria-label="關閉公告" @click="dismiss">✕</button>
    </div>
</template>

<style scoped>
.marquee-banner {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    height: 42px;
    margin-bottom: 1.5rem;
    padding: 6px 16px;
    overflow: hidden;
    border: 1px solid var(--color-border-accent, rgba(251, 191, 36, 0.3));
    border-radius: var(--radius-full, 9999px);
    background: var(--color-bg-secondary, #1f2937);
    box-shadow: var(--shadow-lg, 0 4px 20px rgba(0, 0, 0, 0.3));
    color: var(--color-accent-primary, #fbbf24);
}

.banner-badge {
    flex-shrink: 0;
    margin-right: 10px;
    padding-right: 12px;
    border-right: 1px solid rgba(251, 191, 36, 0.2);
    font-size: 0.8rem;
    font-weight: 600;
    white-space: nowrap;
}

.marquee-viewport {
    position: relative;
    display: flex;
    flex: 1;
    overflow: hidden;
    mask-image: linear-gradient(to right, transparent 0%, black 5%, black 95%, transparent 100%);
    -webkit-mask-image: linear-gradient(to right, transparent 0%, black 5%, black 95%, transparent 100%);
}

.marquee-track {
    display: flex;
    width: max-content;
    animation: marquee-scroll linear infinite;
}

.marquee-banner:hover .marquee-track,
.marquee-banner:focus-within .marquee-track {
    animation-play-state: paused;
}

.marquee-group {
    display: flex;
    flex-shrink: 0;
    align-items: center;
}

.marquee-item {
    padding: 0 24px;
    font-size: 0.875rem;
    font-weight: 500;
    letter-spacing: 0.02em;
    white-space: nowrap;
    color: inherit;
    text-decoration: none;
}

a.marquee-item:hover,
a.marquee-item:focus-visible {
    text-decoration: underline;
}

.marquee-close {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-left: 8px;
    padding: 4px;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--color-text-muted, #9ca3af);
    font-size: 0.85rem;
    cursor: pointer;
    transition:
        color 0.2s,
        background-color 0.2s;
}

.marquee-close:hover {
    background-color: rgba(255, 255, 255, 0.1);
    color: var(--color-text-primary, #f9fafb);
}

@keyframes marquee-scroll {
    from {
        transform: translateX(0);
    }
    to {
        transform: translateX(-50%);
    }
}
</style>
