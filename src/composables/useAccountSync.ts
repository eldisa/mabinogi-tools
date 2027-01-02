import { watch, type Ref } from "vue";
import { ElMessage } from "element-plus";
import { useAuthStore } from "../stores/auth";
import { fetchUserData, saveUserData } from "../api/userData";

interface Timestamped {
    timestamp: number;
}

/** 合併兩份存檔清單（以 timestamp 當識別），本機獨有的也保留，避免登入時弄丟資料 */
export function mergeByTimestamp<P extends Timestamped>(local: P[], remote: P[]): P[] {
    const seen = new Set(remote.map((p) => p.timestamp));
    return [...remote, ...local.filter((p) => !seen.has(p.timestamp))];
}

const STATE_PREFIX = "account_sync:";

/** 忘記同步紀錄：之後登入會改用合併，本機存檔不會被帳號資料覆蓋（刪除帳號時用） */
export function clearSyncStates() {
    Object.keys(localStorage)
        .filter((key) => key.startsWith(STATE_PREFIX))
        .forEach((key) => localStorage.removeItem(key));
}

/** 這台瀏覽器上次同步到哪個帳號，以及之後有沒有還沒上傳的本機修改 */
interface SyncState {
    user: string;
    dirty: boolean;
}

/**
 * 讓 localStorage 的存檔同步到帳號。
 * - 登入時：這台瀏覽器同步過、且沒有未上傳的修改 → 以帳號資料為準（別台刪除或更新的存檔不會被舊資料帶回來）；
 *   否則與本機合併後上傳，避免弄丟資料
 * - 之後每次本機存檔完呼叫 push()，把整份資料覆蓋到帳號
 * 未登入或網路失敗時完全不影響本機行為。
 */
export function useAccountSync<T>(
    key: string,
    data: Ref<T>,
    merge: (local: T, remote: T) => T,
    saveLocal: () => void,
    /** 帳號上的資料是舊格式時，先轉成目前的格式 */
    upgrade: (remote: T) => T = (remote) => remote,
) {
    const auth = useAuthStore();
    const stateKey = `${STATE_PREFIX}${key}`;
    let uploadId = 0;

    function readState(): SyncState | null {
        try {
            return JSON.parse(localStorage.getItem(stateKey) ?? "null");
        } catch {
            return null;
        }
    }
    function writeState(state: SyncState) {
        try {
            localStorage.setItem(stateKey, JSON.stringify(state));
        } catch {
            // 無法存取 localStorage：下次登入改用合併，不會弄丟資料
        }
    }

    async function upload(token: string, user: string) {
        const id = ++uploadId;
        await saveUserData(token, key, data.value);
        if (id === uploadId) writeState({ user, dirty: false });
    }

    async function pull() {
        const { token, user } = auth;
        if (!token || !user) return;
        try {
            const raw = await fetchUserData<T>(token, key);
            const remote = raw == null ? raw : upgrade(raw);
            const state = readState();
            const useRemote = remote != null && state != null && !state.dirty;
            if (remote != null) {
                data.value = useRemote ? remote : merge(data.value, remote);
                saveLocal();
            }
            if (useRemote) writeState({ user: user.id, dirty: false });
            else await upload(token, user.id);
        } catch {
            // 網路錯誤：維持本機資料
        }
    }

    async function push() {
        const state = readState();
        if (state) writeState({ ...state, dirty: true });
        const { token, user } = auth;
        if (!token || !user) return;
        try {
            await upload(token, user.id);
        } catch {
            ElMessage.warning("帳號同步失敗，已儲存在本機");
        }
    }

    watch(() => auth.isLoggedIn, (loggedIn) => loggedIn && pull(), { immediate: true });

    return { push };
}
