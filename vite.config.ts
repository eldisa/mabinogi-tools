// vite.config.ts
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import vueJsx from "@vitejs/plugin-vue-jsx";
import { routePages } from "./vite-route-pages";

export default defineConfig({
    plugins: [vue(), vueJsx(), routePages()],
    base: "/mabinogi-tools/", // 注意要有 / 斜線！
});
