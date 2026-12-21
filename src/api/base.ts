// api/base.ts
// 本機開發預設打 localhost:8787；要改打其他後端可設 VITE_API_BASE（例如測正式後端）。
export const API_BASE =
    import.meta.env.VITE_API_BASE ?? (import.meta.env.DEV ? "http://localhost:8787" : "https://api.eldisa.tw");
