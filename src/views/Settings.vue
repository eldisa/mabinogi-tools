<script setup lang="ts">
import { ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useAuthStore, LOGIN_UI_ENABLED } from "../stores/auth";
import { deleteAccount } from "../api/auth";
import { clearSyncStates } from "../composables/useAccountSync";

const authStore = useAuthStore();

function login(provider: "google" | "discord") {
    authStore.startLogin(provider);
}

const isDeleting = ref(false);

async function confirmDelete() {
    if (!authStore.token) return;
    try {
        await ElMessageBox.confirm(
            "帳號資料和雲端存檔會全部刪除，無法復原。存在這台瀏覽器的存檔會保留。",
            "確定要刪除帳號嗎？",
            { confirmButtonText: "刪除帳號", cancelButtonText: "取消", type: "warning", autofocus: false },
        );
    } catch {
        return;
    }
    isDeleting.value = true;
    try {
        await deleteAccount(authStore.token);
        clearSyncStates();
        authStore.logout();
        ElMessage.success("帳號已刪除");
    } catch {
        ElMessage.error("刪除失敗，請稍後再試");
    } finally {
        isDeleting.value = false;
    }
}
</script>

<template>
    <div class="p-6 max-w-md text-gray-100">
        <h1 class="text-xl font-semibold mb-4">帳號設定</h1>

        <div v-if="authStore.isLoggedIn && authStore.user" class="flex items-center space-x-4 mb-6">
            <img
                v-if="authStore.user.avatarUrl"
                :src="authStore.user.avatarUrl"
                class="w-14 h-14 rounded-full"
                alt=""
            />
            <div>
                <p class="font-medium">{{ authStore.user.displayName }}</p>
                <p v-if="authStore.user.email" class="text-sm text-gray-400">{{ authStore.user.email }}</p>
            </div>
        </div>

        <div v-if="authStore.isLoggedIn" class="flex gap-3">
            <button
                @click="authStore.logout"
                class="px-4 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 transition-colors text-sm"
            >
                登出
            </button>
            <button
                :disabled="isDeleting"
                @click="confirmDelete"
                class="px-4 py-2 rounded-lg border border-red-500 text-red-400 hover:bg-red-950 disabled:opacity-50 transition-colors text-sm"
            >
                刪除帳號
            </button>
        </div>

        <div v-else-if="LOGIN_UI_ENABLED" class="space-y-2">
            <p class="text-sm text-gray-400 mb-3">登入後可以儲存進度到雲端。</p>
            <button
                @click="login('google')"
                class="w-full px-4 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 transition-colors text-sm"
            >
                使用 Google 登入
            </button>
            <button
                @click="login('discord')"
                class="w-full px-4 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 transition-colors text-sm"
            >
                使用 Discord 登入
            </button>
        </div>

        <section class="mt-8 pt-6 border-t border-gray-700 text-sm text-gray-300 leading-relaxed">
            <h2 class="text-base font-semibold text-gray-100 mb-2">隱私說明</h2>
            <ul class="list-disc pl-5 space-y-1.5">
                <li>不登入也能使用所有工具，存檔只會留在你的瀏覽器。</li>
                <li>登入後會儲存：Google 或 Discord 提供的帳號 ID、名稱、頭像網址和 email，以及你的計算機存檔、材料庫存與價格。</li>
                <li>這些資料只用來辨識帳號和跨裝置同步，不會公開，也不會提供給其他人。資料存放在 Cloudflare。</li>
                <li>Google 和 Discord 的 email 相同時，會視為同一個帳號。</li>
                <li>登入後可以在這一頁刪除帳號，雲端資料會立即刪除，資料庫的復原備份最多再保留 30 天。</li>
                <li>本站使用 Google Analytics 統計頁面瀏覽，不論是否登入。</li>
            </ul>
        </section>
    </div>
</template>
