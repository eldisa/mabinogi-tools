/** 設定分享代碼：只編碼「和預設不同」的欄位成 base64url；CALC_KEY 記錄是哪個計算機的代碼 */
const CALC_KEY = "$calc";
type Fields = Record<string, unknown>;

export function encodeShareCode(calcId: string, settings: object, defaults: object): string {
    const current = settings as Fields;
    const payload: Fields = { [CALC_KEY]: calcId };
    for (const [key, value] of Object.entries(defaults)) {
        if (JSON.stringify(current[key]) !== JSON.stringify(value)) payload[key] = current[key];
    }
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * 解碼代碼或整個分享連結：只收預設設定裡存在、且型別相同的欄位，巢狀內容由各計算機的存檔合併再檢查。
 * 沒寫進代碼的欄位補回預設值，才不會被當成缺欄位的舊存檔去轉換。
 * acceptUnlabeled：接受沒有標示計算機的舊代碼（只有聖盾有），缺的欄位維持不補，交給存檔合併轉換
 */
export function decodeShareCode(calcId: string, text: string, defaults: object, acceptUnlabeled = false): { data: Fields } | { error: string } {
    const invalid = { error: "代碼格式不正確，無法匯入" };
    try {
        const code = /[?&#]s=([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? text.trim();
        const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
        const parsed = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return invalid;
        const unlabeled = parsed[CALC_KEY] === undefined;
        if (unlabeled ? !acceptUnlabeled : parsed[CALC_KEY] !== calcId) return { error: "這不是這個計算機的代碼，無法匯入" };
        const data: Fields = {};
        for (const [key, value] of Object.entries(defaults)) {
            if (Object.prototype.hasOwnProperty.call(parsed, key) && typeof parsed[key] === typeof value) data[key] = parsed[key];
            else if (!unlabeled) data[key] = value;
        }
        return { data };
    } catch {
        return invalid;
    }
}
