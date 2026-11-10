export type ExerciseCategory = "main" | "accessory" | "isolation";

const ISOLATION = /(隔離|側平舉|二頭|三頭|飛鳥|面拉|腿伸|腿彎|腿後|小腿|curl|fly|lateral|pushdown|extension)/i;

/** 試算表沒有類型欄。只在動作名稱或提示裡已經寫了主項、輔助、隔離時才存下來。 */
export function explicitCategory(text: string): ExerciseCategory | null {
  if (/隔離/.test(text)) return "isolation";
  if (/輔助/.test(text)) return "accessory";
  if (/主項/.test(text)) return "main";
  return null;
}

export function exerciseCategory(input: {
  category?: string | null;
  isMainLift?: boolean;
  exercise?: string;
  cue?: string;
}): ExerciseCategory {
  if (input.category === "main" || input.category === "accessory" || input.category === "isolation") return input.category;
  if (input.isMainLift) return "main";
  const text = `${input.exercise ?? ""} ${input.cue ?? ""}`;
  if (ISOLATION.test(text)) return "isolation";
  return "accessory";
}

export function stripClass(category: ExerciseCategory): string {
  if (category === "main") return "rb-strip-main";
  if (category === "isolation") return "rb-strip-isolation";
  return "rb-strip-accessory";
}
