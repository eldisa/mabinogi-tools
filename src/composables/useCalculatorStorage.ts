import { ref, watch, type Ref } from "vue";

/** 技能傷害卡片的暴擊顯示方式 */
export type CritMode = "noCrit" | "crit" | "expected";
const CRIT_MODES: readonly CritMode[] = ["noCrit", "crit", "expected"];
const AUTOSAVE_DELAY_MS = 500;

export function readJson<T>(key: string): T | null {
    try {
        return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
    } catch {
        return null;
    }
}

export function writeJson(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* 瀏覽器禁用儲存時忽略 */
    }
}

/** 傷害計算機共用：修改設定後自動存檔，重新整理時用 readJson(key) 還原 */
export function useAutosave(key: string, settings: object) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    watch(
        settings,
        () => {
            clearTimeout(timer);
            timer = setTimeout(() => writeJson(key, settings), AUTOSAVE_DELAY_MS);
        },
        { deep: true },
    );
}

/**
 * 傷害計算機共用：畫面偏好（分頁、暴擊顯示方式，以及各計算機自己的開關）。
 * 只存這台瀏覽器，不進存檔也不分享。toggles 的初始值就是預設值，欄位名稱就是存檔裡的名稱。
 */
export function useDisplayPrefs(key: string, tabs: readonly string[], toggles: Record<string, Ref<boolean>> = {}) {
    const saved = readJson<Record<string, unknown>>(key) ?? {};
    const activeTab = ref(tabs.find((t) => t === saved.tab) ?? tabs[0]);
    const critDisplayMode = ref<CritMode>(CRIT_MODES.find((m) => m === saved.critMode) ?? "expected");
    for (const [name, toggle] of Object.entries(toggles)) {
        const value = saved[name];
        if (typeof value === "boolean") toggle.value = value;
    }
    watch([activeTab, critDisplayMode, ...Object.values(toggles)], () =>
        writeJson(key, {
            tab: activeTab.value,
            critMode: critDisplayMode.value,
            ...Object.fromEntries(Object.entries(toggles).map(([name, toggle]) => [name, toggle.value])),
        }),
    );
    return { activeTab, critDisplayMode };
}
