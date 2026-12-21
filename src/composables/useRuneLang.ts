import { useLocalStorage } from "./useLocalStorage";
import { simWords } from "../data/oghamSim";
import { oghamRuneNames } from "../data/oghamRuneNames";

/** 可選的符文顯示語言，顯示時依此順序排列 */
export const RUNE_LANGS = [
    { key: "en", label: "英" },
    { key: "ja", label: "日" },
    { key: "cn", label: "簡中" },
    { key: "tw", label: "繁中" },
] as const;
type RuneLang = (typeof RUNE_LANGS)[number]["key"];

const DEFAULT_LANGS: RuneLang[] = ["en", "tw"];

/** 目前顯示的語言（組合技頁與符文查詢共用，會記住） */
export const runeLangs = useLocalStorage<RuneLang[]>("ogham-rune-langs", DEFAULT_LANGS);
// 存檔內容異常或全空時回到預設
const saved: unknown = runeLangs.value;
const valid = RUNE_LANGS.map((l) => l.key).filter((k) => Array.isArray(saved) && saved.includes(k));
runeLangs.value = valid.length ? valid : DEFAULT_LANGS;

const names = new Map(simWords.map((w) => [w.name, { ...oghamRuneNames[w.id], tw: w.name }]));

/** 符文在目前所選語言的名稱；w 為台服名稱 */
export const runeNamesOf = (w: string): string[] => {
    const n = names.get(w);
    return n ? RUNE_LANGS.filter((l) => runeLangs.value.includes(l.key)).map((l) => n[l.key]) : [w];
};
export const runeLabel = (w: string) => runeNamesOf(w).join(" ");
