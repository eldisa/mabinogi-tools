export type AnnouncementType = "new" | "fix" | "update";

export interface Announcement {
    date: string;
    type: AnnouncementType;
    text: string;
}

export interface TodoItem {
    title: string;
    status: "planned" | "in_progress";
    /** 一句話說明目前進度或要做什麼 */
    note?: string;
    /** 已有頁面時連過去（例如進行中的功能） */
    path?: string;
}

export const announcements: Announcement[] = [
    { date: "2026-12-27", type: "new", text: "新增 人偶傷害計算器：旋律人偶師各幕與秘法技能的最大傷害、裝備比較與傷害效益（依玩家實測，可套用目標保護與銳利）" },
    { date: "2026-12-18", type: "update", text: "聖盾騎士／魔法傷害計算器：新增日月效果（太陽／月亮／日蝕），依攻擊頻率換算平均覆蓋率與加成" },
    { date: "2026-12-13", type: "update", text: "魔法陣查詢：依台服資料更新" },
    { date: "2026-12-13", type: "new", text: "符文查詢：組合技新增推薦詞條（依 kidmaoTV 影片與陸服玩家整理），會記住所選祕法並同步到帳號" },
    { date: "2026-12-10", type: "update", text: "符文查詢／符文模擬器：改用台服官方資料與圖示，符文查詢新增職業需求" },
    { date: "2026-12-10", type: "fix", text: "符文：依原文修正潛伏點燃符文與甦醒的讚歌說明" },
    { date: "2026-12-09", type: "new", text: "符文查詢新增分頁：符文反查、共用矩陣、組合對比" },
    { date: "2026-11-26", type: "update", text: "賦予資料依台服資料更新（修正名稱、描述與數值），依能力搜尋現在可查到所有賦予" },
    { date: "2026-11-19", type: "fix", text: "稱號：補上缺漏的治療負傷與音樂技能效果能力" },
    { date: "2026-11-15", type: "fix", text: "傷害計算：修正最終最大傷害的小數誤差，最大傷害下限改為 0" },
    { date: "2026-11-11", type: "update", text: "材料計算機：「材料總計」與「價格設定」合併為「材料」分頁，新增編輯庫存和價格切換，需求表可顯示中階加工物" },
    { date: "2026-11-09", type: "update", text: "聚能查詢：新增經驗表分頁，列出各等級經驗與累積經驗" },
    { date: "2026-11-01", type: "update", text: "細工模擬器／回音石模擬器：詞條池可依技能分類篩選，細工依部位置頂並標示推薦詞條" },
    { date: "2026-11-01", type: "update", text: "符文查詢：詞條表新增對應的細工／月餅等級，並更新月餅能力數值" },
    { date: "2026-10-31", type: "new", text: "更新煉金計算機" },
    { date: "2026-10-31", type: "update", text: "武器改造：新增日月劍、大小弓杖、貓武" },
    { date: "2026-10-31", type: "update", text: "武器改造：改造名稱旁新增 ⓘ 圖示，點擊可查看能進行該改造的 NPC" },
    { date: "2026-10-21", type: "new", text: "新增 秘法覺醒經驗：覺醒 1–50 級經驗表，依每週副本通關次數計算到目標等級所需經驗與週數（韓服資料）" },
    { date: "2026-10-09", type: "update", text: "魔法傷害計算器：改用新版技能公式重寫（新增冰刃、寒冰送葬、潛伏點燃，秘法技能拆成技能／基礎兩部分），介面改為與聖盾騎士計算器相同的分頁版面；依原作者 excel 補上武器評價、目標破防／穿刺與更多增傷項目" },
    { date: "2026-10-08", type: "new", text: "新增 聚能查詢：各武器 B/A/S/黑暗聚能 1–50 級效果與解鎖等級、S 等級突破材料與經驗值計算（台服數據）" },
    { date: "2026-09-28", type: "new", text: "新增 聖盾騎士傷害計算器（MVP，公式持續校正中）" },
    { date: "2026-09-28", type: "update", text: "破防練習：因應版本更新移除倒塌的屏障，新增不協調感，改用與破保數據共用的破防資料" },
    { date: "2026-09-28", type: "update", text: "材料計算機：Total 新增儲存按鈕，庫存輸入改用 +/− 控制鈕" },
    { date: "2026-09-28", type: "update", text: "治癒計算機：音波洗禮改用實測公式、新增 5 層加總顯示，並新增生命的帳幕機制" },
    { date: "2026-09-13", type: "new", text: "新增 治癒計算機" },
    { date: "2026-08-29", type: "new", text: "新增 貿易計算機：個人貿易／商團貿易／生活貿易／生活貿易材料計算／斯卡哈貿易，計算載貨量與利潤，支援批次貼上價格" },
    { date: "2026-08-10", type: "fix", text: "賦予資料大量校正：修正 22 筆接頭/接尾判斷錯誤、補齊 147 筆缺漏賦予、修正負傷率屬性誤判為傷害的解析錯誤、修正部分翻譯錯字與一筆重複資料" },
    { date: "2026-07-16", type: "new", text: "新增 破防練習：練習維持破防條件同時在場，含技能／寵物施加與隨機出題 10 關" },
    { date: "2026-07-16", type: "update", text: "符文模擬器：目標詞條最低等級改為預設滿等、移除最多次數設定" },
    { date: "2026-07-14", type: "update", text: "符文查詢：符文格加上對應的歐甘符文字符" },
    { date: "2026-07-14", type: "update", text: "符文模擬器：特殊符文固定大師級、目標詞條可多選（抽到目標為止）、各區塊可收合" },
    { date: "2026-07-11", type: "update", text: "轉蛋模擬器：統計表新增等級／道具名稱篩選" },
    { date: "2026-07-10", type: "new", text: "新增 轉蛋模擬器：貼上機率表模擬抽取，支援多抽、抽到目標為止與統計" },
    { date: "2026-07-10", type: "new", text: "新增 符文模擬器：模擬符文詞條抽取，支援鎖定、抽到目標為止與花費統計" },
    { date: "2026-07-06", type: "update", text: "修正 武器改造 手把的推薦選擇大傷會異常的問題" },
    { date: "2026-07-06", type: "update", text: "更新 武器改造 改造式名稱的翻譯" },
    { date: "2026-07-05", type: "new", text: "新增 符文（Ogham）查詢：10 祕法組合技與詞條，含韓文原文對照" },
    { date: "2026-06-26", type: "new", text: "新增 魔法陣查詢" },
    { date: "2026-06-26", type: "update", text: "賦予快速檢視：新增月餅、副手部位，物理武器細分、改為大類+武器選擇" },
    { date: "2026-06-26", type: "update", text: "細工模擬器：達標時顯示與平均的倍數及 PR 百分位" },
    { date: "2026-06-26", type: "update", text: "材料計算機：新增價格匯出/匯入" },
    { date: "2026-06-25", type: "update", text: "音樂計算機 新增其他音樂的計算" },
    { date: "2026-06-18", type: "update", text: "修正 音樂計算機 錯誤" },
    { date: "2026-06-18", type: "update", text: "首頁與側邊欄重整，依分類顯示功能模組" },
    { date: "2026-06-17", type: "new", text: "新增 音樂計算機" },
    { date: "2026-06-01", type: "new", text: "新增 回音石模擬器" },
    { date: "2026-05-26", type: "new", text: "新增 4王65%躲彈幕練習" },
    { date: "2026-05-23", type: "new", text: "新增 4王安全屋計時" },
    { date: "2026-05-23", type: "update", text: "更新4王相關資料" },
];

export const todoItems: TodoItem[] = [
    { title: "頂裝差距", status: "in_progress", path: "/gear-gap" },
    { title: "普洛貓計算機整合", status: "planned" },
    { title: "名片系統", status: "planned" },
];
