import { describe, expect, it } from "vitest";
import { classifySent, CONFIRM_AFTER_MS, GIVE_UP_MS, mergeSentSets, type SentSet } from "@/lib/sent-sets";
import type { SetLog } from "@/lib/types";

const set = (p: Partial<SetLog>): SetLog => ({
  id: "s", prescriptionId: "rx-dip", studentId: "stu", setNo: 1, isWorking: true,
  loadKg: 50, reps: 8, rpe: 7, rir: null, mrs: null, note: "", at: "2026-12-15T00:44:00.000Z", ...p,
});
const sent = (clientId: string, s: SetLog, sentAt = 0): SentSet => ({
  clientId, dayId: "day1", sentAt, set: { ...s, clientId },
  body: { prescriptionId: s.prescriptionId, loadKg: s.loadKg, reps: s.reps, clientId },
});

describe("mergeSentSets", () => {
  it("伺服器這次沒給的已送出組照樣顯示（例如讀到舊資料或被蓋掉）", () => {
    const server = [set({ id: "a", setNo: 1, clientId: "c1" })];
    const mine = [sent("c1", set({ id: "a", setNo: 1 })), sent("c2", set({ id: "b", setNo: 2 })), sent("c3", set({ id: "c", setNo: 3 }))];
    const out = mergeSentSets(server, mine, ["rx-dip"]);
    expect(out.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("別天的動作不加進來；沒有要加的就原樣回傳", () => {
    const server = [set({ id: "a" })];
    expect(mergeSentSets(server, [sent("c9", set({ id: "z", prescriptionId: "rx-other" }))], ["rx-dip"])).toBe(server);
  });
});

describe("classifySent", () => {
  const t0 = 1_000_000;
  it("剛送出的先不判斷", () => {
    const r = classifySent([sent("c1", set({ id: "a" }), t0)], [], t0 + 1000);
    expect(r.wait).toHaveLength(1);
  });
  it("過了確認時間：伺服器有就確認，沒有就重送", () => {
    const mine = [sent("c1", set({ id: "a" }), t0), sent("c2", set({ id: "b" }), t0)];
    const r = classifySent(mine, [set({ id: "a", clientId: "c1" })], t0 + CONFIRM_AFTER_MS + 1);
    expect(r.confirmed.map((s) => s.clientId)).toEqual(["c1"]);
    expect(r.resend.map((s) => s.clientId)).toEqual(["c2"]);
  });
  it("太舊的放棄，不再重送", () => {
    const r = classifySent([sent("c1", set({ id: "a" }), t0)], [], t0 + GIVE_UP_MS + 1);
    expect(r.drop).toHaveLength(1);
  });
});
