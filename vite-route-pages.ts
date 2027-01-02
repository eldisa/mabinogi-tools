import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { navGroups, sidebarExtras } from "./src/data/navigation";

const ORIGIN = "https://eldisa.github.io";
const SITE_NAME = "瑪奇小工具";

interface Page {
    title: string;
    path: string;
    description?: string;
}

const navPages: Page[] = [...navGroups.flatMap((g) => g.items), ...sidebarExtras.items];
/** 有路由但不在選單上的頁面：可以直接開，不放進 sitemap */
const unlistedPages: Page[] = [
    { title: "裝備效益換算", path: "/gear-value" },
    { title: "帳號設定", path: "/settings" },
];

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function renderPage(html: string, page: Page, url: string): string {
    const title = `${page.title} | ${SITE_NAME}`;
    const replacements: [RegExp, string | undefined][] = [
        [/(<title>)[^<]*/, title],
        [/(property="og:title" content=")[^"]*/, page.title],
        [/(name="twitter:title" content=")[^"]*/, page.title],
        [/(property="og:url" content=")[^"]*/, url],
        [/(name="description" content=")[^"]*/, page.description],
        [/(property="og:description" content=")[^"]*/, page.description],
        [/(name="twitter:description" content=")[^"]*/, page.description],
    ];
    for (const [pattern, value] of replacements) {
        if (!pattern.test(html)) throw new Error(`index.html 找不到 ${pattern}，無法產生各頁預覽`);
        // 沒有說明的頁面沿用首頁的
        if (value) html = html.replace(pattern, (_, prefix: string) => prefix + escapeHtml(value));
    }
    return html;
}

/**
 * build 完替每個功能產生一份 HTML，讓 Discord／Facebook 的連結預覽顯示該頁的標題與說明
 * （它們不會執行 JS）。標題與說明取自 navigation.ts。另外產生 404.html（其他網址）與 sitemap.xml。
 */
export function routePages(): Plugin {
    let outDir = "";
    let base = "";
    return {
        name: "route-pages",
        apply: "build",
        configResolved(config) {
            outDir = join(config.root, config.build.outDir);
            base = config.base;
        },
        closeBundle() {
            const index = readFileSync(join(outDir, "index.html"), "utf-8");
            const urlOf = (path: string) => ORIGIN + base + path.slice(1);

            for (const page of [...navPages, ...unlistedPages]) {
                const html = renderPage(index, page, urlOf(page.path));
                const dir = join(outDir, page.path);
                writeFileSync(`${dir}.html`, html);
                // public 有同名資料夾（farmModel）時，伺服器會優先找資料夾裡的 index.html
                if (existsSync(dir)) {
                    writeFileSync(join(dir, "index.html"), html);
                }
            }
            writeFileSync(join(outDir, "404.html"), index);

            const urls = ["/", ...navPages.map((p) => p.path)].map((path) => `  <url><loc>${urlOf(path)}</loc></url>`);
            writeFileSync(
                join(outDir, "sitemap.xml"),
                `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
            );
        },
    };
}
