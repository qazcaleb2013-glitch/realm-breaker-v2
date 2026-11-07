/** 教練燈號門檻。只影響顯示，不改重量。之後要調就改這裡。 */
export const STATUS_THRESHOLDS = {
  /** 基準用今天以前的幾天。 */
  baselineDays: 7,
  /** 基準天數少於這個數，該項不判斷。 */
  minBaselineDays: 4,
  /** HRV 低於基準的比例。 */
  hrvYellowDrop: 0.1,
  hrvRedDrop: 0.2,
  /** 睡眠時數。 */
  sleepYellowHours: 6.5,
  sleepRedHours: 5.5,
  /** 本週平均（實際 RPE − 目標 RPE）。 */
  rpeBiasYellow: 0.5,
  rpeBiasRed: 1,
  /** 體重 7 天變化的絕對百分比。 */
  weightYellowPct: 1.5,
  weightRedPct: 3,
} as const;
