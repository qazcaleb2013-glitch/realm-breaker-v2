import { describe, expect, it } from "vitest";
import { defaultLibrary } from "@/lib/exercise-library";
import { countMainSetsByLift, resolveMainLift } from "@/lib/plan-glance";

describe("countMainSetsByLift（修復本週主項組數顯示 0 組）", () => {
  it("動作庫尚未載入（空陣列）時，仍能正確計算背蹲、槓鈴臥推、硬舉等主項組數", () => {
    const days = [
      {
        items: [
          { exercise: "背蹲", isMain: true, sets: 4 },
          { exercise: "羅馬尼亞硬舉", isMain: false, sets: 4 },
        ],
      },
      {
        items: [
          { exercise: "槓鈴臥推", isMain: true, sets: 4 },
          { exercise: "啞鈴划船", isMain: false, sets: 4 },
        ],
      },
      {
        items: [
          { exercise: "硬舉", isMain: true, sets: 4 },
          { exercise: "前蹲", isMain: true, sets: 3 },
        ],
      },
    ];
    expect(countMainSetsByLift(days, [])).toEqual({ squat: 7, bench: 4, deadlift: 4 });
  });

  it("搭配預設動作庫時，正確累加比賽動作與變化式主項並排除非主項輔助動作", () => {
    const lib = defaultLibrary();
    const days = [
      {
        items: [
          { exercise: "低槓深蹲", isMain: true, sets: 5 },
          { exercise: "SSB深蹲", isMain: true, sets: 3 },
          { exercise: "保加利亞分腿蹲", isMain: false, sets: 4 },
        ],
      },
      {
        items: [
          { exercise: "賽推", isMain: true, sets: 4 },
          { exercise: "窄距臥推", isMain: true, sets: 3 },
          { exercise: "上斜啞鈴推", isMain: false, sets: 3 },
        ],
      },
      {
        items: [
          { exercise: "相撲硬舉", isMain: true, sets: 4 },
          { exercise: "傳統硬舉", isMain: true, sets: 2 },
          { exercise: "RDL", isMain: false, sets: 4 },
        ],
      },
    ];
    expect(countMainSetsByLift(days, lib)).toEqual({ squat: 8, bench: 7, deadlift: 6 });
  });

  it("空白或未知主項不會造成 NaN 或報錯", () => {
    expect(resolveMainLift("", [])).toBeNull();
    expect(resolveMainLift("農夫走路", defaultLibrary())).toBeNull();
    expect(
      countMainSetsByLift([{ items: [{ exercise: "農夫走路", isMain: true, sets: 3 }] }], defaultLibrary()),
    ).toEqual({ squat: 0, bench: 0, deadlift: 0 });
  });
});
