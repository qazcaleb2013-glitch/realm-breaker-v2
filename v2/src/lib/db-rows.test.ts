import { describe, expect, it } from "vitest";
import { applyChanges, assemble, diffRows, itemKeys, type RowIndex } from "@/lib/db-rows";
import type { Database } from "@/lib/types";

const empty = () => ({
  users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [],
  adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
}) as unknown as Database;

/** 走一次「寫進資料列 → 組回來」，和正式流程一樣用文字往返。 */
function store(index: RowIndex, db: Database) {
  const { changes } = diffRows(index, db);
  return { changes, index: applyChanges(index, changes).index };
}

describe("資料列", () => {
  it("組回來和原本一模一樣（順序、空陣列、物件、布林、沒有 id 的陣列、重複 id）", () => {
    const db = {
      ...empty(),
      sets: [{ id: "b", kg: 2 }, { id: "a", kg: 1 }, { id: "a", kg: 3 }],
      repRecords: [],
      inboxDone: [{ coachId: "c", key: "k", at: "t" }],
      push: { publicKey: "p", subs: [] },
      leaderboardPublic: false,
    } as unknown as Database;
    const { index } = store(new Map(), db);
    expect(JSON.stringify(assemble(index).sets)).toBe(JSON.stringify(db.sets));
    expect(assemble(index)).toEqual(db);
  });

  it("改一筆、插一筆、刪一筆都只寫動到的那一列", () => {
    const db = { ...empty(), sets: Array.from({ length: 1000 }, (_, i) => ({ id: `s${i}`, kg: i })) } as unknown as Database;
    let { index } = store(new Map(), db);
    const sets = db.sets as unknown as { id: string; kg: number }[];
    const step = () => { const r = store(index, db); index = r.index; expect(assemble(index)).toEqual(db); return r.changes.map((c) => c.key); };
    sets[500].kg = -1;
    expect(step()).toEqual(["s500"]);
    sets.splice(10, 0, { id: "mid", kg: 0 });
    expect(step()).toEqual(["mid"]);
    sets.splice(0, 1);
    expect(step()).toEqual(["s0"]);
    sets.push(sets.splice(3, 1)[0]); // 搬到最後：只改搬動的那筆
    expect(step()).toHaveLength(1);
  });

  it("同一個位置插很多次，空隙用完會重新編號，順序仍然正確", () => {
    const db = { ...empty(), sets: [{ id: "a" }, { id: "z" }] } as unknown as Database;
    let { index } = store(new Map(), db);
    for (let i = 0; i < 80; i++) {
      (db.sets as unknown as { id: string }[]).splice(1, 0, { id: `n${i}` });
      index = store(index, db).index;
    }
    expect(assemble(index).sets.map((s) => s.id)).toEqual(db.sets.map((s) => s.id));
  });

  it("隨機增刪改搬 500 次都組得回來", () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const db = empty();
    const sets = db.sets as unknown as { id: string; v: number }[];
    let index: RowIndex = new Map();
    for (let i = 0; i < 500; i++) {
      for (let k = rnd(4); k >= 0; k--) {
        const op = rnd(5);
        if (op <= 1 || sets.length < 2) sets.splice(rnd(sets.length + 1), 0, { id: `x${i}-${k}`, v: i });
        else if (op === 2) sets.splice(rnd(sets.length), 1);
        else if (op === 3) sets[rnd(sets.length)] = { ...sets[rnd(sets.length)], v: i };
        else sets.splice(rnd(sets.length), 0, sets.splice(rnd(sets.length), 1)[0]);
      }
      index = store(index, db).index;
      expect(JSON.stringify(assemble(index).sets)).toBe(JSON.stringify(sets));
    }
  });

  it("沒有字串 id 的陣列整個存成一列", () => {
    expect(itemKeys([{ id: 1 }])).toBeNull();
    expect(itemKeys(["a"])).toBeNull();
  });
});
