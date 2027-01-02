import { EFFICIENCY_TOGGLE_UNIT, type EfficiencyRow } from "../data/efficiency";
import { fmtGain, fmtInt } from "./calcFormat";

interface SummaryInput {
    title: string;
    /** 面板數值，每項一行 */
    stats: string[];
    skills: { label: string; count: number; subtotal: number }[];
    efficiency: (Pick<EfficiencyRow, "label" | "unit" | "gain" | "note"> & { group?: string })[];
}

/** 貼到 Discord 的純文字結果摘要（四個傷害計算機共用） */
export function buildResultSummary({ title, stats, skills, efficiency }: SummaryInput): string {
    const lines = [`【${title}】`, ...stats];
    const total = skills.reduce((sum, s) => sum + s.subtotal, 0);
    const used = skills.filter((s) => s.count > 0).sort((a, b) => b.subtotal - a.subtotal);
    if (used.length) lines.push("", "傷害來源比例", ...used.map((s) => `${s.label}　${fmtInt(s.subtotal)}　次數 ${s.count}　${(total > 0 ? (s.subtotal / total) * 100 : 0).toFixed(2)}%`));
    const top = efficiency
        .filter((r) => r.unit !== EFFICIENCY_TOGGLE_UNIT && (r.gain ?? 0) > 0)
        .sort((a, b) => b.gain! - a.gain!)
        .slice(0, 3);
    if (top.length) lines.push("", "提升效益前三（每單位總輸出增幅）", ...top.map((r) => `${r.label}（${r.group ? `${r.group.split("（")[0]}，` : ""}每 ${r.unit}）${fmtGain(r.gain!, 2)}${r.note ? `　※${r.note}` : ""}`));
    return lines.join("\n");
}
