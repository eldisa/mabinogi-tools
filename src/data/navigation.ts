import { markRaw, type Component } from "vue";
import {
    SetUp, Box, Money, TrendCharts, MagicStick, Medal, Handbag, House, Van, Coin,
    Present, Star, Headset, DataAnalysis, Umbrella, Lightning, Trophy, Coffee,
    InfoFilled, Document, // Reading（推薦網站／文章恢復時加回）
} from "@element-plus/icons-vue";

export interface NavItem {
    title: string;
    path: string;
    icon: Component;
    description?: string;
    /** 首頁卡片與搜尋結果上的小字備註 */
    note?: string;
    /** 搜尋用：別名、韓英文名稱、常見說法 */
    keywords?: string[];
    /** 不放首頁卡片（仍在側邊欄與搜尋） */
    hideOnHome?: boolean;
}

export interface NavGroup {
    label: string;
    items: NavItem[];
}

const icon = (c: Component) => markRaw(c);

export const navGroups: NavGroup[] = [
    {
        label: "裝備",
        items: [
            { title: "裝備改造模擬器", path: "/weapon-upgrade-simulator", icon: icon(SetUp), description: "規劃最佳改造路線，預覽改造後的能力數值", keywords: ["改造", "개조", "upgrade", "G27 武器"] },
            { title: "材料計算機", path: "/material-simulator", icon: icon(Box), description: "精確計算製作所需材料數量與來源", keywords: ["材料", "素材", "製作", "재료"] },
            { title: "裝備繼承費用估算", path: "/transfer-simulator", icon: icon(Money), description: "估算能力轉移所需的金幣成本", keywords: ["繼承", "能力轉移", "轉移", "계승"] },
            { title: "頂裝差距", path: "/gear-gap", icon: icon(TrendCharts), description: "比較與頂裝之間的差距", keywords: ["頂裝", "畢業裝", "差距"] },
        ],
    },
    {
        label: "資料查詢",
        items: [
            { title: "賦予查詢", path: "/enchant", icon: icon(MagicStick), description: "查詢賦予詞條資料", keywords: ["賦予", "附魔", "enchant", "인챈트", "卷軸"] },
            { title: "稱號查詢", path: "/title", icon: icon(Medal), description: "查詢稱號能力加成與獲取方式", keywords: ["稱號", "title", "타이틀"] },
            { title: "娃娃背包查詢", path: "/doll-bag", icon: icon(Handbag), description: "查詢娃娃背包效果、召喚重量與自動拾取分類", keywords: ["娃娃", "背包", "doll bag", "自動拾取"] },
            { title: "農場模型查詢", path: "/farmModel", icon: icon(House), description: "查詢農場模型資料與相關資訊", keywords: ["農場", "模型", "farm"] },
            { title: "魔法陣查詢", path: "/magic-circle", icon: icon(MagicStick), description: "查詢各職業魔法陣（強化）的效果與類型", keywords: ["魔法陣", "強化", "magic circle"] },
            { title: "貿易計算機", path: "/trade-calculator", icon: icon(Van), description: "輸入各城鎮商品單價，估算各交通工具的載貨量與貿易利潤", keywords: ["貿易", "跑商", "商團", "trade", "교역"] },
            // 物價頁暫時隱藏：來源網站擋爬蟲，資料停在 2026-08-31（router 也一起）
            // { title: "物價", path: "/price-check", icon: icon(Coin), note: "測試中・資料來自韓服", hideOnHome: true, keywords: ["物價", "價格", "行情", "拍賣", "price"] },
            { title: "聚能查詢", path: "/erg", icon: icon(MagicStick), description: "查詢各武器聚能等級與黑暗聚能效果", keywords: ["聚能", "黑暗聚能", "erg", "에르그"] },
            { title: "秘法覺醒經驗", path: "/arcana-awakening-exp", icon: icon(TrendCharts), description: "覺醒 1–50 級經驗表，依每週副本通關次數計算所需週數", keywords: ["秘法", "覺醒", "arcana", "經驗表", "아르카나"] },
            { title: "歐甘符文", path: "/ogham", icon: icon(MagicStick), description: "查詢各祕法的符文組合技與詞條效果", keywords: ["符文", "ogham", "오검", "詞條"] },
        ],
    },
    {
        label: "傷害計算",
        items: [
            { title: "破保數據", path: "/protection-break", icon: icon(TrendCharts), description: "比較 A、B 兩組裝備與破防組合，破保後的減傷與傷害倍率", keywords: ["破保", "保護", "破防", "減傷"] },
            { title: "音樂計算機", path: "/music-calculator", icon: icon(Headset), description: "計算音樂技能的傷害加成與樂器配置", keywords: ["音樂", "演奏", "樂器", "bard", "吟遊詩人"] },
            { title: "治癒計算機", path: "/heal-calculator", icon: icon(MagicStick), note: "暫譯・公式還原自第三方網站", description: "治癒之手／組隊治癒（救贖的迴聲）效果計算", keywords: ["治癒", "補血", "治癒之手", "heal"] },
            { title: "煉金術傷害計算器", path: "/alchemy-calculator", icon: icon(DataAnalysis), description: "水炮／火焰噴射／高壓火爆等鍊金技能傷害、裝備比較與傷害效益", keywords: ["煉金", "鍊金", "水炮", "火焰噴射", "alchemy"] },
            { title: "聖盾騎士傷害計算器", path: "/shield-knight", icon: icon(Umbrella), note: "MVP・技能倍率尚未對照實測傷害校正", description: "從角色與裝備一路拆解到技能傷害", keywords: ["聖盾", "騎士", "shield knight", "光輝斷罪"] },
            { title: "魔法傷害計算器", path: "/magic-calculator", icon: icon(Lightning), note: "公式來自玩家實測整理", description: "火焰／雷矢／組合箭／雷擊／火球／冰刃與秘法技能的傷害拆解", keywords: ["魔法", "法師", "大法師", "黑魔", "縛魂者", "arch-mage", "magic"] },
            { title: "人偶傷害計算器", path: "/marionette-calculator", icon: icon(DataAnalysis), note: "公式來自玩家實測・未計目標防禦", description: "旋律人偶師各幕與秘法技能的最大傷害與乘區拆解", keywords: ["人偶", "人偶術", "旋律人偶師", "marionette", "puppet"] },
        ],
    },
    {
        label: "機率模擬(要拚)",
        items: [
            { title: "布里萊赫硬幣模擬器", path: "/brilaherec", icon: icon(Coin), description: "模擬製作布里萊赫硬幣的素質分布，支援目標設定與自動製作", keywords: ["布里萊赫", "硬幣", "brilaherec"] },
            { title: "賭石小遊戲", path: "/stone-gambling", icon: icon(Present), description: "模擬賭石體驗，試試你的手氣", keywords: ["賭石", "月餅", "開石頭"] },
            { title: "細工模擬器", path: "/reforge", icon: icon(MagicStick), description: "模擬細工洗詞條所需次數與費用，支援前綴後綴分別設定目標", keywords: ["細工", "洗詞條", "reforge", "세공"] },
            { title: "聖水模擬器", path: "/holy-water", icon: icon(MagicStick), description: "模擬聖水洗屬性所需次數，支援目標屬性設定與自動模擬", keywords: ["聖水", "洗屬性", "holy water"] },
            { title: "回音石模擬器", path: "/echostone-simulator", icon: icon(Star), description: "模擬回音石覺醒詞條，支援目標設定與連續覺醒，含打磨石機制", keywords: ["回音石", "echostone", "에코스톤", "打磨石"] },
            { title: "歐甘符文模擬器", path: "/ogham-simulator", icon: icon(MagicStick), description: "模擬符文詞條抽取，支援鎖定、抽到目標為止與花費統計", keywords: ["符文", "洗符文", "ogham"] },
            { title: "轉蛋模擬器", path: "/gacha-simulator", icon: icon(Present), description: "貼上機率表模擬抽取，支援多抽、抽到目標為止與統計", keywords: ["轉蛋", "抽卡", "gacha", "扭蛋", "機率"] },
        ],
    },
    {
        label: "副本練習",
        items: [
            { title: "1王機制練習", path: "/raid-petrak", icon: icon(Trophy), description: "練習 G27 第一王 Petrak 的機制與走位", keywords: ["G27", "Petrak", "王", "機制", "走位", "raid"] },
            { title: "2關機制練習", path: "/raid-stage2", icon: icon(Trophy), description: "練習 G27 第二關的機制", keywords: ["G27", "機制", "raid"] },
            { title: "4王安全屋計時", path: "/boss-timer", icon: icon(Trophy), description: "計時 G27 四王安全屋的輪轉節奏", keywords: ["G27", "王", "安全屋", "計時", "raid"] },
            { title: "4王65%躲彈幕", path: "/raid-boss4-dodge", icon: icon(Trophy), description: "練習 G27 四王 65% 階段的彈幕走位", keywords: ["G27", "王", "彈幕", "走位", "raid"] },
            { title: "破防練習", path: "/armor-break", icon: icon(Trophy), description: "練習維持破防條件同時在場，掌握重施時機", keywords: ["破防", "armor break"] },
        ],
    },
];

/** 只放側邊欄的「其他」 */
export const sidebarExtras: NavGroup = {
    label: "其他",
    items: [
        { title: "更新紀錄", path: "/changelog", icon: icon(Document), keywords: ["公告", "changelog", "近況", "規劃", "todo"] },
        // 推薦網站／文章暫不上線，內容準備好再打開（Home.vue、router 也一起）
        // { title: "推薦網站／文章", path: "/articles", icon: icon(Reading), keywords: ["網站", "工具站", "資料站", "文章", "攻略", "影片", "改版", "kidmao", "prilus"] },
        { title: "贊助", path: "/sponsor", icon: icon(Coffee), keywords: ["贊助", "donate"] },
        { title: "About", path: "/about", icon: icon(InfoFilled), keywords: ["關於"] },
    ],
};

const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

const allItems = [...navGroups.flatMap((g) => g.items), ...sidebarExtras.items];

/** 依名稱 > 關鍵字 > 描述的順序回傳符合的頁面 */
export function searchNav(query: string): NavItem[] {
    const q = normalize(query);
    if (!q) return [];
    const rank = (item: NavItem) => {
        if (normalize(item.title).includes(q)) return 0;
        if (item.keywords?.some((k) => normalize(k).includes(q))) return 1;
        if (item.description && normalize(item.description).includes(q)) return 2;
        return 3;
    };
    return allItems
        .map((item) => ({ item, r: rank(item) }))
        .filter((x) => x.r < 3)
        .sort((a, b) => a.r - b.r)
        .map((x) => x.item);
}
