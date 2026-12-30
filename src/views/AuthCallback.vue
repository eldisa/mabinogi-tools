<script setup lang="ts">
import { onMounted } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { useAuthStore, AUTH_REDIRECT_KEY } from "../stores/auth";

const router = useRouter();
const authStore = useAuthStore();

const errorMessages: Record<string, string> = {
    access_denied: "登入已取消",
    login_failed: "登入失敗，請再試一次",
};

onMounted(async () => {
    // index.html 已把網址上的參數移到 sessionStorage，避免 token 被 Google Analytics 收走
    const params = new URLSearchParams(sessionStorage.getItem("auth_callback") ?? "");
    sessionStorage.removeItem("auth_callback");
    const token = params.get("token");
    const error = params.get("error");

    if (token) {
        authStore.setToken(token);
        await authStore.loadUser();
    } else if (error) {
        ElMessage.warning(errorMessages[error] ?? "登入失敗，請再試一次");
    }

    const redirectPath = sessionStorage.getItem(AUTH_REDIRECT_KEY) || "/";
    sessionStorage.removeItem(AUTH_REDIRECT_KEY);
    router.replace(redirectPath);
});
</script>

<template>
    <div class="flex items-center justify-center h-screen text-gray-300">登入中...</div>
</template>
