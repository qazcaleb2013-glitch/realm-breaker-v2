import type { HistoryFile } from "@/lib/history-import";
import zhongzhe from "../../data/history/zhongzhe.json";
import guanlin from "../../data/history/guanlin.json";

/** 已經從 Google 試算表整理好的舊課表。新增一位：把整理好的 JSON 放進 data/history/ 再加到這裡。 */
export const HISTORY_SOURCES: HistoryFile[] = [zhongzhe as unknown as HistoryFile, guanlin as unknown as HistoryFile];

export const historySource = (key: string) => HISTORY_SOURCES.find((f) => f.key === key) ?? null;
