import type { HistoryFile } from "@/lib/history-import";
import zhongzhe from "../../data/history/zhongzhe.json";
import guanlin from "../../data/history/guanlin.json";
import xiaolu from "../../data/history/xiaolu.json";
import zonghan from "../../data/history/zonghan.json";
import jiahong from "../../data/history/jiahong.json";
import lo from "../../data/history/lo.json";
import weixuan from "../../data/history/weixuan.json";
import jingwei from "../../data/history/jingwei.json";
import bocan from "../../data/history/bocan.json";
import gibson from "../../data/history/gibson.json";
import yuanrong from "../../data/history/yuanrong.json";
import cheuklun from "../../data/history/cheuklun.json";
import weiyang from "../../data/history/weiyang.json";
import xinhong from "../../data/history/xinhong.json";
import xinjia from "../../data/history/xinjia.json";
import junyang from "../../data/history/junyang.json";
import shuya from "../../data/history/shuya.json";
import jianying from "../../data/history/jianying.json";
import liaofan from "../../data/history/liaofan.json";

/**
 * 已經從 Google 試算表整理好的舊課表（data/history/<key>.json）。
 * 仲哲、冠霖是舊版整理的；其他人由 scripts/convert-history.ts 從 data/history/raw/ 轉出來。
 * 新增一位：把分頁的儲存格放進 data/history/raw/<key>/、在 convert-history.ts 加一行、重跑，再加到這裡。
 */
export const HISTORY_SOURCES: HistoryFile[] = ([
  zhongzhe,
  guanlin,
  xiaolu,
  zonghan,
  jiahong,
  lo,
  weixuan,
  jingwei,
  bocan,
  gibson,
  yuanrong,
  cheuklun,
  weiyang,
  xinhong,
  xinjia,
  junyang,
  shuya,
  jianying,
  liaofan,
] as unknown[]) as HistoryFile[];

export const historySource = (key: string) => HISTORY_SOURCES.find((f) => f.key === key) ?? null;
