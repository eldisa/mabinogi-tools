import { createRouter, createWebHistory } from 'vue-router';
import MainLayout from '../views/MainLayout.vue'
import Home from '../views/Home.vue';
import About from '../views/About.vue';

import MaterialSimulator from '../views/MaterialSimulator.vue';
import TransferSimulator from '../views/TransferSimulator.vue';
import WeaponUpgradeSimulator from '../views/WeaponUpgradeSimulator.vue';
import Enchant from '../views/Enchant.vue';
import FarmModel from '../views/FarmModel.vue';
import Title from '../views/Title.vue';
import StoneGamblingView from '../views/StoneGamblingView.vue';
import AlchemyCalculator from '../views/AlchemyCalculator.vue';
import DollBagSearch from '../views/DollBagSearch.vue';
import MagicCalculator from '../views/MagicCalculator.vue';
import MarionetteCalculator from '../views/MarionetteCalculator.vue';
import ReforgeSimulator from '../views/ReforgeSimulator.vue';
import BrilaherecSimulator from '../views/BrilaherecSimulator.vue';
import GearGapChecker from '../views/GearGapChecker.vue';
import HolyWaterSimulator from '../views/HolyWaterSimulator.vue';
import RaidPetrakTraining from '../views/RaidPetrakTraining.vue';
import RaidStage2Training from '../views/RaidStage2Training.vue';
import BossTimer from '../views/BossTimer.vue';
import RaidBoss4DodgeTraining from '../views/RaidBoss4DodgeTraining.vue';
import EchostoneSimulator from '../views/EchostoneSimulator.vue';
import MusicCalculator from '../views/MusicCalculator.vue';
import MagicCircleView from '../views/MagicCircleView.vue';
import OghamView from '../views/OghamView.vue';
import ErgView from '../views/ErgView.vue';
import ArcanaAwakeningExp from '../views/ArcanaAwakeningExp.vue';
import OghamSimulatorView from '../views/OghamSimulatorView.vue';
import GachaSimulatorView from '../views/GachaSimulatorView.vue';
import ArmorBreakTraining from '../views/ArmorBreakTraining.vue';
import ProtectionBreakView from '../views/ProtectionBreakView.vue';
import SponsorView from '../views/SponsorView.vue';
import Changelog from '../views/Changelog.vue';
// import ArticlesView from '../views/ArticlesView.vue';
import TradeCalculator from '../views/TradeCalculator.vue';
import PriceCheck from '../views/PriceCheck.vue';
import Settings from '../views/Settings.vue';
import AuthCallback from '../views/AuthCallback.vue';
import HealCalculator from '../views/HealCalculator.vue';
import ShieldKnightCalculator from '../views/ShieldKnightCalculator.vue';
import GearValue from '../views/GearValue.vue';

const routes = [
    {
        path: '/auth/callback',
        name: 'AuthCallback',
        component: AuthCallback,
    },
    {
        path: '/',
        name: 'GridDemo',
        component: MainLayout,
        children: [{
            path: '',
            name: '首頁',
            component: Home
        },
        {
            path: '/about',
            name: '關於',
            component: About
        },
        {
            path: '/changelog',
            name: '更新紀錄',
            component: Changelog
        },
        // 推薦網站／文章暫不上線
        // {
        //     path: '/articles',
        //     name: '推薦網站／文章',
        //     component: ArticlesView
        // },
        {
            path: '/material-simulator',
            name: '材料計算機',
            component: MaterialSimulator,
        },
        {
            path: '/transfer-simulator',
            name: '裝備繼承費用估算',
            component: TransferSimulator,
        },
        {
            path: '/weapon-upgrade-simulator',
            name: '裝備改造模擬器',
            component: WeaponUpgradeSimulator,
        },
        {
            path: '/enchant',
            name: '賦予查詢',
            component: Enchant,
        },
        {
            path: '/farmModel',
            name: '農場模型查詢',
            component: FarmModel,
        },
        {
            path: '/title',
            name: '稱號查詢',
            component: Title,
        },
        {
            path: '/stone-gambling',
            name: '賭石小遊戲',
            component: StoneGamblingView,
        },
        {
            path: '/alchemy-calculator',
            name: '煉金術傷害計算器',
            component: AlchemyCalculator,
        },
        {
            path: '/doll-bag',
            name: '娃娃背包查詢',
            component: DollBagSearch,
        },
        {
            path: '/magic-calculator',
            name: '魔法傷害計算器',
            component: MagicCalculator,
        },
        {
            path: '/marionette-calculator',
            name: '人偶傷害計算器',
            component: MarionetteCalculator,
        },
        {
            path: '/music-calculator',
            name: '音樂計算機',
            component: MusicCalculator,
        },
        {
            path: '/heal-calculator',
            name: '治癒計算機',
            component: HealCalculator,
        },
        {
            path: '/shield-knight',
            name: '聖盾騎士傷害計算器',
            component: ShieldKnightCalculator,
        },
        {
            path: '/gear-value',
            name: '裝備效益換算',
            component: GearValue,
        },
        {
            path: '/reforge',
            name: '細工模擬器',
            component: ReforgeSimulator,
        },
        {
            path: '/brilaherec',
            name: '布里萊赫硬幣模擬器',
            component: BrilaherecSimulator,
        },
        {
            path: '/holy-water',
            name: '聖水模擬器',
            component: HolyWaterSimulator,
        },
        {
            path: '/gear-gap',
            name: '頂裝差距',
            component: GearGapChecker,
        },
        {
            path: '/raid-petrak',
            name: '1王機制練習',
            component: RaidPetrakTraining,
        },
        {
            path: '/raid-stage2',
            name: '2關機制練習',
            component: RaidStage2Training,
        },
        {
            path: '/boss-timer',
            name: '4王安全屋計時',
            component: BossTimer,
        },
        {
            path: '/raid-boss4-dodge',
            name: '4王65%躲彈幕',
            component: RaidBoss4DodgeTraining,
        },
        {
            path: '/echostone-simulator',
            name: '回音石模擬器',
            component: EchostoneSimulator,
        },
        {
            path: '/magic-circle',
            name: '魔法陣查詢',
            component: MagicCircleView,
        },
        {
            path: '/erg',
            name: '聚能查詢',
            component: ErgView,
        },
        {
            path: '/arcana-awakening-exp',
            name: '秘法覺醒經驗',
            component: ArcanaAwakeningExp,
        },
        {
            path: '/ogham',
            name: '歐甘符文',
            component: OghamView,
        },
        {
            path: '/ogham-simulator',
            name: '歐甘符文模擬器',
            component: OghamSimulatorView,
        },
        {
            path: '/gacha-simulator',
            name: '轉蛋模擬器',
            component: GachaSimulatorView,
        },
        {
            path: '/armor-break',
            name: '破防練習',
            component: ArmorBreakTraining,
        },
        {
            path: '/protection-break',
            name: '破保數據',
            component: ProtectionBreakView,
        },
        {
            path: '/sponsor',
            name: '贊助',
            component: SponsorView,
        },
        {
            path: '/trade-calculator',
            name: '貿易計算機',
            component: TradeCalculator,
        },
        {
            // 物價頁暫時隱藏，恢復時改回 name: '物價', component: PriceCheck
            path: '/price-check',
            redirect: '/',
        },
        {
            path: '/settings',
            name: '帳號設定',
            component: Settings,
        },]
    },
    {
        path: '/:pathMatch(.*)*',
        redirect: '/',
    },
];

const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes
});

const pageTitles = {
    '首頁': '瑪奇小工具',
    '裝備改造模擬器': '裝備改造模擬器 | 瑪奇小工具',
    '材料計算機': '材料計算機 | 瑪奇小工具',
    '裝備繼承費用估算': '裝備能力轉移費用估算 | 瑪奇小工具',
    '賦予查詢': '賦予查詢 | 瑪奇小工具',
    '農場模型查詢': '農場模型查詢 | 瑪奇小工具',
    '稱號查詢': '稱號查詢 | 瑪奇小工具',
    '賭石小遊戲': '賭石小遊戲 | 瑪奇小工具',
    '娃娃背包查詢': '娃娃背包查詢 | 瑪奇小工具',
    '細工模擬器': '細工模擬器 | 瑪奇小工具',
    '布里萊赫硬幣模擬器': '布里萊赫硬幣模擬器 | 瑪奇小工具',
    '頂裝差距': '頂裝差距 | 瑪奇小工具',
    '聖水模擬器': '聖水模擬器 | 瑪奇小工具',
    '音樂計算機': '音樂計算機 | 瑪奇小工具',
    '治癒計算機': '治癒計算機 | 瑪奇小工具',
    '聖盾騎士傷害計算器': '聖盾騎士傷害計算器 | 瑪奇小工具',
    '煉金術傷害計算器': '煉金術傷害計算器 | 瑪奇小工具',
    '魔法傷害計算器': '魔法傷害計算器 | 瑪奇小工具',
    '人偶傷害計算器': '人偶傷害計算器 | 瑪奇小工具',
    '裝備效益換算': '裝備效益換算 | 瑪奇小工具',
    '聚能查詢': '聚能查詢 | 瑪奇小工具',
    '秘法覺醒經驗': '秘法覺醒經驗 | 瑪奇小工具',
    '破保數據': '破保數據 | 瑪奇小工具',
    '4王65%躲彈幕': '4王65%躲彈幕 | 瑪奇小工具',
    '更新紀錄': '更新紀錄 | 瑪奇小工具',
    '推薦網站／文章': '推薦網站／文章 | 瑪奇小工具',
    '魔法陣查詢': '魔法陣查詢 | 瑪奇小工具',
    '歐甘符文': '歐甘符文 | 瑪奇小工具',
    '歐甘符文模擬器': '歐甘符文模擬器 | 瑪奇小工具',
    '轉蛋模擬器': '轉蛋模擬器 | 瑪奇小工具',
    '1王機制練習': '1王機制練習 | 瑪奇小工具',
    '2關機制練習': '2關機制練習 | 瑪奇小工具',
    '4王安全屋計時': '4王安全屋計時 | 瑪奇小工具',
    '破防練習': '破防練習 | 瑪奇小工具',
    '回音石模擬器': '回音石模擬器 | 瑪奇小工具',
    '贊助': '贊助 | 瑪奇小工具',
    '貿易計算機': '貿易計算機 | 瑪奇小工具',
    '物價': '物價（測試中） | 瑪奇小工具',
    '帳號設定': '帳號設定 | 瑪奇小工具',
    '關於': '關於 | 瑪奇小工具',
};

router.afterEach((to) => {
    document.title = pageTitles[to.name] ?? '瑪奇小工具';

    if (typeof window.gtag === 'function') {
        window.gtag('event', 'page_view', {
            page_title: document.title,
            page_path: to.fullPath,
        });
    }
});

export default router;
