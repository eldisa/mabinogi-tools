<script setup lang="ts">
import { reactive } from "vue";
import { ArrowDown } from "@element-plus/icons-vue";
import { navGroups, sidebarExtras } from "../data/navigation";
import NavSearch from "./NavSearch.vue";

defineProps<{
    isOpen: boolean;
}>();

const emit = defineEmits<{
    close: [];
}>();

const menuGroups = [...navGroups, sidebarExtras];
const collapsed = reactive<Record<string, boolean>>({});
</script>

<template>
    <aside
        :class="[
            'fixed left-0 w-4/5 lg:w-64 bg-gray-800 border-r border-gray-700 z-40',
            'transform transition-transform duration-300 ease-in-out',
            'lg:translate-x-0',
            'flex flex-col h-full',
            isOpen ? 'translate-x-0' : '-translate-x-full',
        ]"
        style="top: var(--header-height, 57px)"
        @click.stop
    >
        <div class="p-3 pb-1">
            <NavSearch @navigate="emit('close')" />
        </div>
        <nav class="flex-1 overflow-y-auto p-3 pt-1 space-y-1" aria-label="功能選單">
            <div v-for="group in menuGroups" :key="group.label">
                <button
                    class="group-header"
                    :aria-expanded="!collapsed[group.label]"
                    @click="collapsed[group.label] = !collapsed[group.label]"
                >
                    <span>{{ group.label }}</span>
                    <el-icon
                        :size="12"
                        class="arrow-icon"
                        :class="{ collapsed: collapsed[group.label] }"
                    >
                        <ArrowDown />
                    </el-icon>
                </button>
                <div class="items-wrapper" :class="{ collapsed: collapsed[group.label] }" :inert="collapsed[group.label]">
                    <div class="items-inner">
                        <RouterLink
                            v-for="item in group.items"
                            :key="item.path"
                            :to="item.path"
                            class="block px-3 py-3 rounded-lg hover:bg-gray-700 cursor-pointer transition-colors"
                            @click="emit('close')"
                        >
                            <div class="flex items-center gap-3">
                                <el-icon :size="18" class="text-accent flex-shrink-0">
                                    <component :is="item.icon" />
                                </el-icon>
                                <div class="min-w-0">
                                    <p class="text-sm font-medium text-gray-200 truncate">
                                        {{ item.title }}
                                    </p>
                                    <p v-if="item.note" class="text-[0.65rem] text-gray-500 leading-tight truncate">
                                        {{ item.note }}
                                    </p>
                                </div>
                            </div>
                        </RouterLink>
                    </div>
                </div>
            </div>
        </nav>
    </aside>
</template>

<style scoped>
.group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 0.375rem 0.75rem;
    margin-bottom: 0.125rem;
    background: none;
    border: none;
    cursor: pointer;
    color: #9ca3af;
    font-size: 0.875rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.075em;
    border-radius: 0.375rem;
    transition: background-color 0.15s;
}

.group-header:hover {
    background-color: rgb(55 65 81 / 0.5);
    color: #d1d5db;
}

.arrow-icon {
    transition: transform 0.2s ease;
    flex-shrink: 0;
}

.arrow-icon.collapsed {
    transform: rotate(-90deg);
}

.items-wrapper {
    display: grid;
    grid-template-rows: 1fr;
    overflow: hidden;
    transition: grid-template-rows 0.2s ease;
}

.items-wrapper.collapsed {
    grid-template-rows: 0fr;
}

.items-inner {
    min-height: 0;
    overflow: hidden;
}

@media (min-width: 1024px) {
    .sidebar-container {
        position: fixed;
        top: var(--header-height, 0);
        left: 0;
        z-index: 20;
    }
}

@media (max-width: 1023px) {
    .sidebar-container {
        position: fixed;
        top: 0;
        bottom: 0;
        z-index: 40;
    }
}
</style>
