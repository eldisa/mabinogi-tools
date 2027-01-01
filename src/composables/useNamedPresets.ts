import { computed, ref, watch, type Ref } from "vue";
import { ElMessageBox } from "element-plus";
import { useAccountSync, mergeByTimestamp } from "./useAccountSync";

export interface NamedPreset<T> {
    name: string;
    timestamp: number;
    data: T;
}

/** 真正的存檔時間都是 13 位數，比這小的是 legacyTimestamp 產生的 */
const LEGACY_TIMESTAMP_LIMIT = 2 ** 32;
export const isLegacyTimestamp = (timestamp: number) => timestamp < LEGACY_TIMESTAMP_LIMIT;

/** 舊的人偶存檔以名稱識別、沒有 timestamp：用名稱算出固定的值，同一個存檔在不同裝置才會得到相同的識別碼 */
function legacyTimestamp(name: string): number {
    let hash = 0;
    for (const char of name) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
    return hash;
}

function normalizePresets<T>(list: unknown): NamedPreset<T>[] {
    if (!Array.isArray(list)) return [];
    return list
        .filter((p) => typeof p?.name === "string" && p.data)
        .map((p) => (Number.isFinite(p.timestamp) ? p : { ...p, timestamp: legacyTimestamp(p.name) }));
}

/** 更新存檔會換新的 timestamp，所以相同就是同一份；只有舊格式看不出誰比較新，以本機為準 */
function mergePresets<T>(local: NamedPreset<T>[], remote: NamedPreset<T>[]): NamedPreset<T>[] {
    const localLegacy = new Set(local.map((p) => p.timestamp).filter(isLegacyTimestamp));
    return mergeByTimestamp(
        local,
        remote.filter((p) => !localLegacy.has(p.timestamp)),
    );
}

/** 供「技能次數組合」「破防組合」等小型可命名存檔清單共用，行為比照裝備配置：本機 localStorage + 帳號同步。 */
export function useNamedPresetList<T>(storageKey: string, accountSyncKey: string, defaultName = "組合") {
    function loadAll(): NamedPreset<T>[] {
        try {
            const raw = localStorage.getItem(storageKey);
            return normalizePresets<T>(JSON.parse(raw ?? "[]"));
        } catch {
            /* ignore */
        }
        return [];
    }

    const presets = ref<NamedPreset<T>[]>(loadAll()) as Ref<NamedPreset<T>[]>;
    const saveLocal = () => {
        try {
            localStorage.setItem(storageKey, JSON.stringify(presets.value));
        } catch {
            /* 瀏覽器禁用儲存時忽略 */
        }
    };
    const accountSync = useAccountSync(accountSyncKey, presets, mergePresets<T>, saveLocal, normalizePresets<T>);

    function persist() {
        saveLocal();
        accountSync.push();
    }

    function saveAsNew(name: string, data: T): number {
        const timestamp = Date.now();
        presets.value.push({ name: name.trim() || `${defaultName} ${presets.value.length + 1}`, timestamp, data: JSON.parse(JSON.stringify(data)) });
        persist();
        return timestamp;
    }

    function remove(idx: number) {
        presets.value.splice(idx, 1);
        persist();
    }

    function rename(idx: number, name: string) {
        const item = presets.value[idx];
        if (item) {
            item.name = name;
            persist();
        }
    }

    return { presets, persist, saveAsNew, remove, rename };
}

export type NamedPresetList<T> = ReturnType<typeof useNamedPresetList<T>>;

/**
 * 「裝備比較」每欄選了哪個存檔（null = 沒選），el-select 要加 value-key="timestamp"。
 * 記存檔本身而不是第幾個：刪除其他存檔不會錯位，選中的被刪掉就變回沒選，帳號同步換掉清單時依 timestamp 找回。
 */
export function usePresetPicks<T>(presets: Ref<NamedPreset<T>[]>, count = 3) {
    const picks = ref(Array.from({ length: count }, () => null)) as Ref<(NamedPreset<T> | null)[]>;
    watch(
        () => [...presets.value],
        (list) => (picks.value = picks.value.map((p) => (p && list.find((x) => x.timestamp === p.timestamp)) || null)),
    );
    return picks;
}

/** 「裝備比較」可以分開挑的一個項目（裝備、技能次數、破防），畫面用 SetupPicks.vue；empty = 沒選時用什麼 */
export interface PickAxis {
    label: string;
    empty: string;
    presets: Ref<NamedPreset<unknown>[]>;
    picks: Ref<(NamedPreset<unknown> | null)[]>;
}

/** 魔法、鍊金、人偶：技能次數與破防可另存成組合，在裝備比較每欄分開挑；沒挑的沿用目前設定 */
export function useSetupCompare<S, U extends object, B extends object>(calcId: string, presets: Ref<NamedPreset<S>[]>, current: () => { settings: S; usage: U; armorBreak: B }, count = 3) {
    const usageList = useNamedPresetList<U>(`${calcId}_calc_usage_presets_v1`, `${calcId}_calc_usage_presets`);
    const breakList = useNamedPresetList<B>(`${calcId}_calc_armorbreak_presets_v1`, `${calcId}_calc_armorbreak_presets`);
    const equip = usePresetPicks(presets, count);
    const usage = usePresetPicks(usageList.presets, count);
    const armorBreak = usePresetPicks(breakList.presets, count);
    const axes: PickAxis[] = [
        { label: "裝備", empty: "目前設定", presets, picks: equip },
        { label: "技能次數", empty: "目前次數", presets: usageList.presets, picks: usage },
        { label: "破防", empty: "目前破防", presets: breakList.presets, picks: armorBreak },
    ];
    /** 每欄實際要拿來計算的設定 */
    const setups = computed(() =>
        equip.value.map((e, i) => {
            const now = current();
            const u = usage.value[i];
            const b = armorBreak.value[i];
            return {
                name: [e?.name ?? "目前設定", u?.name, b?.name].filter(Boolean).join("／"),
                settings: e?.data ?? now.settings,
                usage: u?.data ?? now.usage,
                // 特地選了破防組合就是要套用，不管存檔當時主開關有沒有勾
                armorBreak: b ? { ...b.data, enabled: true } : now.armorBreak,
            };
        }),
    );
    return { usageList, breakList, axes, setups };
}

/** 計算機的「儲存 / 讀取」：在具名清單上加「目前讀取的是哪一個、更新或另存」，畫面用 PresetPanel.vue */
export function useCalculatorPresets<T extends object>(storageKey: string, accountSyncKey: string, settings: T, apply: (data: unknown) => void) {
    const list = useNamedPresetList<T>(storageKey, accountSyncKey, "配置");
    const { presets } = list;
    const newName = ref("");
    const loadedTimestamp = ref<number | null>(null);
    const loadedPreset = computed(() => presets.value.find((p) => p.timestamp === loadedTimestamp.value) ?? null);

    function saveAsNew() {
        loadedTimestamp.value = list.saveAsNew(newName.value, settings);
        newName.value = "";
    }

    async function save() {
        const target = loadedPreset.value;
        if (!target) return saveAsNew();
        try {
            await ElMessageBox.confirm(`目前讀取的是「${target.name}」，要更新這個存檔，還是另存新檔？`, "儲存", {
                confirmButtonText: "更新此存檔",
                cancelButtonText: "另存新檔",
                distinguishCancelAndClose: true,
                type: "info",
            });
            target.data = JSON.parse(JSON.stringify(settings));
            target.timestamp = Date.now();
            loadedTimestamp.value = target.timestamp;
            list.persist();
        } catch (action) {
            if (action === "cancel") saveAsNew();
        }
    }

    function load(idx: number) {
        const p = presets.value[idx];
        if (!p) return;
        apply(p.data);
        loadedTimestamp.value = p.timestamp;
    }

    function remove(idx: number) {
        if (presets.value[idx]?.timestamp === loadedTimestamp.value) loadedTimestamp.value = null;
        list.remove(idx);
    }

    /** 名稱清空時保留原名 */
    function rename(idx: number, name: string) {
        const p = presets.value[idx];
        if (p) list.rename(idx, name.trim() || p.name);
    }

    return { presets, newName, loadedTimestamp, loadedPreset, save, load, remove, rename };
}

/** PresetPanel 只用到清單操作，不需要知道各計算機的設定型別 */
export type CalculatorPresets = Omit<ReturnType<typeof useCalculatorPresets<object>>, "presets"> & { presets: Ref<NamedPreset<unknown>[]> };
