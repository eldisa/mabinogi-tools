import { ElMessage } from "element-plus";

export async function copyText(text: string, okMessage: string) {
    try {
        await navigator.clipboard.writeText(text);
        ElMessage.success(okMessage);
    } catch {
        ElMessage.error("無法寫入剪貼簿，請檢查瀏覽器權限");
    }
}
