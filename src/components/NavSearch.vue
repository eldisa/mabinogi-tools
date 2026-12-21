<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { Search } from "@element-plus/icons-vue";
import { searchNav, type NavItem } from "../data/navigation";

const emit = defineEmits<{ navigate: [] }>();
const router = useRouter();
const query = ref("");

const fetchSuggestions = (q: string, cb: (items: NavItem[]) => void) => cb(searchNav(q));

const go = (item: Record<string, any>) => {
    query.value = "";
    router.push((item as NavItem).path);
    emit("navigate");
};
</script>

<template>
    <el-autocomplete
        v-model="query"
        :fetch-suggestions="fetchSuggestions"
        :trigger-on-focus="false"
        highlight-first-item
        value-key="title"
        placeholder="搜尋功能，例如：洗詞條、月餅"
        aria-label="搜尋功能"
        :prefix-icon="Search"
        clearable
        class="w-full"
        @select="go"
    >
        <template #default="{ item }">
            <div class="flex flex-col leading-tight py-1">
                <span>{{ item.title }}</span>
                <span v-if="item.note" class="text-xs text-gray-500">{{ item.note }}</span>
            </div>
        </template>
    </el-autocomplete>
</template>
