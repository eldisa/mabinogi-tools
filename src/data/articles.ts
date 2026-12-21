// 推薦網站與文章：只放連結與一句說明，不轉貼內文
// tools 填相關工具頁的路由（例如 "/ogham"），該頁底部會自動列出
// 網站範例：
// { title: "prilus", url: "https://prilus.gitlab.io/", note: "台服遊戲資料查詢", tags: ["資料站"], tools: ["/enchant"] },
// 文章範例：
// {
//     title: "祕法符文詞條推薦整理",
//     url: "https://...",
//     source: "kidmaoTV",
//     kind: "video",
//     region: "cn",
//     date: "2026-12-01",
//     tags: ["符文"],
//     tools: ["/ogham", "/ogham-simulator"],
//     note: "各祕法組合技的符文詞條優先度",
// },

export type ArticleKind = "video" | "article" | "patch";
export type ArticleRegion = "kr" | "cn" | "tw";

/** 推薦網站：工具站、資料站 */
export interface Site {
    title: string;
    url: string;
    /** 一句話說明為什麼推薦 */
    note?: string;
    tags?: string[];
    /** 相關工具頁路由 */
    tools?: string[];
}

/** 推薦文章：影片、攻略、改版資訊 */
export interface Article extends Site {
    /** 作者或網站，例如 kidmaoTV、韓服官網 */
    source: string;
    kind: ArticleKind;
    /** 內容依據的伺服器 */
    region?: ArticleRegion;
    /** YYYY-MM-DD，改版資訊會過時，一定要填 */
    date: string;
    tags: string[];
}

export const kindLabel: Record<ArticleKind, string> = { video: "影片", article: "文章", patch: "改版資訊" };
export const regionLabel: Record<ArticleRegion, string> = { kr: "韓服", cn: "陸服", tw: "台服" };

export const sites: Site[] = [];

// 新的放最上面
export const articles: Article[] = [];
