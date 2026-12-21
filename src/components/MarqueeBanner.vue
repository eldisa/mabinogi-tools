<script setup lang="ts">
import { ref } from "vue";

// 每次載入依序換下一組，組內訊息依序輪播
const MESSAGE_SETS = [
    [
        "🎂 好希望超哥哥可以教教我，如何低成本跳出魂武 📚",
        "魂武速成攻略：如何低成本跳出團隊？誠徵頂頂大佬超哥哥親自指導 🙏",
    ],
    ["臣妾陪你打副本做魂武，你卻先行退團。", "超哥哥，還記得當初的約定嗎？", "魂武已成，情緣已斷。"],
    [
        "魂武渣男教室：先裝忙、再冷淡、最後退團，一套流程教你低成本取得魂武。",
        "如何優雅地結束一段團隊關係？從逐漸疏遠到最後退團的實戰教學。",
        "從無話不談到無話可說：魂武製作後期的感情維繫指南。",
    ],
];
const SET_INDEX_KEY = "marqueeSetIndex";
const REPEAT_COUNT = 4; // 確保單組寬度在桌面寬螢幕下仍大於可視窗口，避免捲動到後段出現空白
const SECONDS_PER_CHAR = 0.25; // 依字數計算動畫時長，文案變長時捲動速度不變

const nextSetIndex = () => {
    try {
        const last = Number(localStorage.getItem(SET_INDEX_KEY));
        const index = Number.isInteger(last) && last >= 0 ? (last + 1) % MESSAGE_SETS.length : 0;
        localStorage.setItem(SET_INDEX_KEY, String(index));
        return index;
    } catch {
        return 0; // 無法存取 localStorage（例如隱私設定）時固定顯示第一組
    }
};

const visible = ref(true);
const messages = MESSAGE_SETS[nextSetIndex()];
const items = Array.from({ length: REPEAT_COUNT }, () => messages).flat();
const scrollDuration = `${items.join("").length * SECONDS_PER_CHAR}s`;

const dismiss = () => {
    visible.value = false;
};
</script>

<template>
    <div v-if="visible" class="marquee-banner" role="status" aria-live="polite">
        <div class="banner-badge">🎉 慶祝</div>

        <div class="marquee-viewport">
            <div class="marquee-track" :style="{ animationDuration: scrollDuration }">
                <div class="marquee-group">
                    <span v-for="(message, i) in items" :key="i" class="marquee-item">{{ message }}</span>
                </div>

                <div class="marquee-group" aria-hidden="true">
                    <span v-for="(message, i) in items" :key="i" class="marquee-item">{{ message }}</span>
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

.marquee-banner:hover .marquee-track {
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
