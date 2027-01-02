<script setup lang="ts">
// 傷害計算機共用：複製分享連結／設定代碼、匯入代碼，並處理網址帶進來的代碼
import { onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { decodeShareCode, encodeShareCode } from "../utils/shareCode";
import { copyText } from "../utils/clipboard";

const props = defineProps<{
    calcId: string;
    settings: object;
    createDefaults: () => object;
    acceptUnlabeled?: boolean;
    /** 匯入確認視窗的補充說明 */
    note?: string;
}>();
const emit = defineEmits<{ import: [data: Record<string, unknown>] }>();

const route = useRoute();
const router = useRouter();
const ownPath = route.path;

const encode = () => encodeShareCode(props.calcId, props.settings, props.createDefaults());
const copyCode = () => copyText(encode(), "已複製設定代碼");
// 代碼放在 # 後面：不會送到伺服器，也就不受網址長度限制
const copyLink = () => copyText(`${location.origin}${router.resolve(ownPath).href}#s=${encode()}`, "已複製分享連結");

async function importCode(text: string) {
    const result = decodeShareCode(props.calcId, text, props.createDefaults(), props.acceptUnlabeled);
    if ("error" in result) {
        ElMessage.error(result.error);
        return;
    }
    try {
        await ElMessageBox.confirm(`匯入會覆蓋目前的所有設定（可先用「儲存目前設定」備份），要繼續嗎？${props.note ?? ""}`, "匯入設定", {
            type: "warning",
            confirmButtonText: "匯入",
            cancelButtonText: "取消",
            // 頁面開著時點分享連結會觸發 hashchange，預設會把剛打開的視窗關掉
            closeOnHashChange: false,
        });
    } catch {
        return;
    }
    if (route.path !== ownPath) return;
    emit("import", result.data);
    ElMessage.success("已匯入設定");
}
async function promptImport() {
    let text: string;
    try {
        ({ value: text } = await ElMessageBox.prompt("貼上他人分享的設定代碼（或整個分享連結）", "匯入設定", {
            inputType: "textarea",
            confirmButtonText: "下一步",
            cancelButtonText: "取消",
        }));
    } catch {
        return;
    }
    importCode(text ?? "");
}

onMounted(() =>
    watch(
        // ?s= 是舊的分享連結
        () => route.query.s ?? /^#s=(.+)/.exec(route.hash)?.[1],
        (code) => {
            // 切到別的計算機時，這個元件卸載前也會看到新網址，不能搶著處理
            if (typeof code !== "string" || route.path !== ownPath) return;
            // 先把代碼從網址拿掉，避免重新整理又被詢問／覆蓋
            router.replace(ownPath);
            importCode(code);
        },
        { immediate: true },
    ),
);
</script>

<template>
    <el-button size="small" plain @click="copyLink">複製分享連結</el-button>
    <el-button size="small" plain @click="copyCode">複製設定代碼</el-button>
    <el-button size="small" plain @click="promptImport">匯入代碼</el-button>
</template>
