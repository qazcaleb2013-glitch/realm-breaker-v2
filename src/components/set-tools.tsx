"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { platesPerSide, plateColor } from "@/lib/plates";
import { FEEL_OPTIONS, RPE_DEFINITIONS } from "@/lib/rpe-check";
import {
  RIR_KEYS,
  RIR_LABEL,
  RPE_LIFT_LABEL,
  SPEED_KEYS,
  SPEED_LABEL,
  checkPersonalRpe,
  defaultRpeProfile,
  type FeelLevel,
  type LiftRpeProfile,
  type RirKey,
  type SpeedKey,
} from "@/lib/rpe-profile";
import { formatKg } from "@/lib/labels";

/** 快速 RPE：3–10 點整數，要半格先按「+0.5」。拿不準時按「不確定」開三維確認。 */
const WHOLE_RPE = [3, 4, 5, 6, 7, 8, 9, 10];

export function RpePicker({
  value,
  onChange,
  onPick,
  targetRpe,
  profile,
}: {
  value: string;
  onChange: (rpe: string) => void;
  /** 有給的話，點數字就立刻呼叫（用來「點 RPE 就存這一組」）。 */
  onPick?: (rpe: string) => void;
  targetRpe?: number;
  /** 這位學員這一項的個人量表（蹲推拉才有）。 */
  profile?: LiftRpeProfile | null;
}) {
  const [helperOpen, setHelperOpen] = useState(false);
  const current = Number(value);
  const hasValue = Number.isFinite(current) && value.trim() !== "";
  const [plusHalf, setPlusHalf] = useState(!onPick && hasValue && current % 1 === 0.5);
  const selectedWhole = hasValue ? Math.floor(current) : null;
  // 按住數字 0.4 秒顯示定義；放開後提示留著，按到別的數字才換。按住後放開不算選取。
  const [hint, setHint] = useState<number | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  function startPress(option: number) {
    longPressed.current = false;
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      setHint(option);
    }, 400);
  }

  function endPress() {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  }

  useEffect(() => () => endPress(), []);

  function pick(whole: number) {
    const next = String(whole < 10 && plusHalf ? whole + 0.5 : whole);
    onChange(next);
    onPick?.(next);
  }

  function toggleHalf() {
    const nextHalf = !plusHalf;
    setPlusHalf(nextHalf);
    // 一般編輯模式：已經選了數字就直接加減半格；點了就存的模式只是先預備，不動目前的值
    if (!onPick && hasValue && selectedWhole != null && selectedWhole < 10) {
      onChange(String(selectedWhole + (nextHalf ? 0.5 : 0)));
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between">
        <span className="text-sm">
          RPE · 憑體感點一下
          {targetRpe != null ? <span className="ml-2 text-[12px] text-muted-foreground">目標 {formatKg(targetRpe)}</span> : null}
        </span>
        <button
          type="button"
          className="h-9 px-1 text-sm text-brand underline-offset-4 hover:underline"
          aria-expanded={helperOpen}
          onClick={() => setHelperOpen((open) => !open)}
        >
          {helperOpen ? "收起" : "不確定？"}
        </button>
      </div>
      <div role="radiogroup" aria-label="RPE" className="grid grid-cols-8 gap-1">
        {WHOLE_RPE.map((option) => {
          const selected = !onPick && selectedWhole === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              title={RPE_DEFINITIONS[option]}
              onPointerDown={() => startPress(option)}
              onPointerUp={endPress}
              onPointerLeave={endPress}
              onPointerCancel={endPress}
              onContextMenu={(event) => event.preventDefault()}
              onClick={() => {
                if (longPressed.current) {
                  longPressed.current = false;
                  return;
                }
                setHint(null);
                pick(option);
              }}
              style={{ WebkitTouchCallout: "none" }}
              className={`rb-num h-11 select-none rounded-lg border text-sm ${
                selected ? "border-brand bg-brand/15 font-semibold text-foreground" : "border-border text-foreground/80"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
      {hint != null && RPE_DEFINITIONS[hint] ? (
        <p role="status" className="rounded-lg bg-brand/10 px-3 py-2 text-[13px] leading-5">
          <span className="font-semibold">RPE {hint}</span>：{RPE_DEFINITIONS[hint]}
          {profile && anchorOf(profile, hint) ? (
            <span className="block text-[12px] text-muted-foreground">
              你的{RPE_LIFT_LABEL[profile.lift]}：{anchorOf(profile, hint)}
            </span>
          ) : null}
        </p>
      ) : (
        <p className="text-[12px] text-muted-foreground">按住數字可以看這一級的定義</p>
      )}
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <button
          type="button"
          aria-pressed={plusHalf}
          onClick={toggleHalf}
          className={`rb-num h-9 rounded-lg border px-3 ${plusHalf ? "border-brand bg-brand/15 text-foreground" : "border-border"}`}
        >
          +0.5
        </button>
        <span>要半格先按 +0.5，再點數字（例：+0.5 → 7 就是 7.5）</span>
      </div>
      {profile && targetRpe != null && anchorOf(profile, targetRpe) ? (
        <p className="text-[12px] leading-5 text-muted-foreground">
          你的{RPE_LIFT_LABEL[profile.lift]} RPE {Math.round(targetRpe)}：{anchorOf(profile, targetRpe)}
        </p>
      ) : null}
      {helperOpen ? (
        <RpeHelper
          profile={profile ?? null}
          onDone={(rpe) => {
            onChange(String(rpe));
            setPlusHalf(rpe % 1 === 0.5);
            setHelperOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function anchorOf(profile: LiftRpeProfile, rpe: number): string | null {
  const level = Math.round(rpe);
  return level >= 6 && level <= 10 ? profile.feelAnchors[level as FeelLevel] : null;
}

/**
 * 三維確認：體感 → 速度 → 次數，依序出現。最終 RPE 以體感為準。
 * 蹲推拉用這位學員這一項的個人量表；其他動作用通用對照。
 */
function RpeHelper({ onDone, profile }: { onDone: (rpe: number) => void; profile: LiftRpeProfile | null }) {
  const scale = profile ?? defaultRpeProfile("squat");
  const [feel, setFeel] = useState<number | null>(null);
  const [speed, setSpeed] = useState<SpeedKey | null>(null);
  const [rir, setRir] = useState<RirKey | null>(null);
  const result = feel != null && speed != null && rir != null ? checkPersonalRpe(scale, { feel, speed, rir }) : null;
  const tone =
    result == null
      ? ""
      : result.verdict === "aligned"
        ? "bg-white text-[#13703a] ring-[#13703a]/40"
        : result.verdict === "rir_only"
          ? "bg-white text-brand ring-brand/50"
          : "bg-white text-destructive ring-destructive";
  const title = result
    ? { aligned: "一致", rir_only: "體感與速度一致", speed_off: "速度不一致", both_off: "速度與次數都不一致" }[result.verdict]
    : "";

  return (
    <div className="grid gap-3 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
      <Step no={1} title="主觀體感" hint={profile ? `對照你的${RPE_LIFT_LABEL[profile.lift]}量表` : "不要想次數，憑感覺是 RPE 幾？"}>
        <div role="radiogroup" aria-label="主觀體感" className="grid grid-cols-6 gap-1.5">
          {FEEL_OPTIONS.map((option) => (
            <Choice
              key={option}
              selected={feel === option}
              onClick={() => {
                setFeel(option);
                setSpeed(null);
                setRir(null);
              }}
            >
              {option}
            </Choice>
          ))}
        </div>
        {profile ? (
          <ul className="mt-2 grid gap-1 text-[12px] leading-5 text-muted-foreground">
            {([10, 9, 8, 7, 6] as FeelLevel[]).map((level) => (
              <li key={level} className={feel === level ? "text-foreground" : undefined}>
                <span className="mr-1.5 tabular-nums">{level}</span>
                {profile.feelAnchors[level]}
              </li>
            ))}
          </ul>
        ) : null}
      </Step>

      {feel != null ? (
        <Step no={2} title="客觀速度" hint="最後一下的速度">
          <div role="radiogroup" aria-label="最後一下的速度" className="grid gap-1.5">
            {SPEED_KEYS.map((key) => (
              <Choice
                key={key}
                selected={speed === key}
                align="left"
                onClick={() => {
                  setSpeed(key);
                  setRir(null);
                }}
              >
                <span className="mr-2 text-muted-foreground">{SPEED_LABEL[key].short}</span>
                {SPEED_LABEL[key].long}
              </Choice>
            ))}
          </div>
        </Step>
      ) : null}

      {speed != null ? (
        <Step no={3} title="保留次數" hint="還能再做幾下？（參考最弱）">
          <div role="radiogroup" aria-label="保留次數" className="grid grid-cols-4 gap-1.5">
            {RIR_KEYS.map((key) => (
              <Choice key={key} selected={rir === key} onClick={() => setRir(key)}>
                {RIR_LABEL[key]}
              </Choice>
            ))}
          </div>
        </Step>
      ) : null}

      {result ? (
        <div className={`rounded-lg p-3 text-[15px] ring-1 ${tone}`} role="status">
          <p className="font-semibold">
            {title} · RPE {result.rpe}
          </p>
          {result.verdict === "aligned" ? null : <p className="mt-1 text-[12px]">{result.message}</p>}
          <button
            type="button"
            className="mt-3 h-11 w-full rounded-lg bg-brand text-sm font-semibold text-black"
            onClick={() => onDone(result.rpe)}
          >
            用 RPE {result.rpe}（以體感為準）
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Step({
  no,
  title,
  hint,
  children,
}: {
  no: number;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <p className="text-sm">
        <span className="mr-2 inline-flex size-5 items-center justify-center rounded-full bg-white/15 text-xs tabular-nums">
          {no}
        </span>
        <span className="font-medium">{title}</span>
        <span className="ml-2 text-xs text-muted-foreground">{hint}</span>
      </p>
      {children}
    </div>
  );
}

function Choice({
  selected,
  onClick,
  align = "center",
  children,
}: {
  selected: boolean;
  onClick: () => void;
  align?: "center" | "left";
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`min-h-11 rounded-lg border px-2 text-sm ${align === "left" ? "text-left" : ""} ${
        selected ? "border-brand bg-brand/15 font-semibold" : "border-border text-muted-foreground"
      }`}
    >
      {children}
    </button>
  );
}

/** 每邊槓片（比賽槓 20 kg + 卡扣 2.5 kg）。 */
export function PlateHint({ loadKg }: { loadKg: number }) {
  const result = platesPerSide(loadKg);
  if (!result) return null;
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-live="polite">
      <div className="flex items-center gap-0.5" aria-hidden="true">
        <span className="h-1.5 w-4 rounded-sm bg-white/40" />
        {result.perSide.map((plate, index) => (
          <span
            key={`${plate}-${index}`}
            className="rounded-sm ring-1 ring-black/30"
            style={{
              width: plate >= 10 ? 7 : 5,
              height: Math.max(12, Math.min(36, 12 + plate)),
              background: plateColor(plate),
            }}
          />
        ))}
      </div>
      <span>
        {result.perSide.length === 0 ? "空槓 + 卡扣" : `每邊 ${result.perSide.map(formatKg).join(" · ")}`}
        {result.exact ? "" : `（湊不到，最接近 ${formatKg(result.totalKg)}）`}
        <span className="ml-1 opacity-70">· 20 kg 槓 + 卡扣</span>
      </span>
    </div>
  );
}

const ACCESSORY_REST_SECONDS = 90;

function formatClock(totalSeconds: number): string {
  const sign = totalSeconds < 0 ? "-" : "";
  const abs = Math.abs(Math.floor(totalSeconds));
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

/**
 * 休息計時。主項：只往上數、不限時（磷酸肌酸恢復因人而異）。
 * 輔助項：倒數提醒，時間到震動一次。
 */
export function RestTimer({
  since,
  isMainLift,
}: {
  /** 上一組完成時間（ISO） */
  since: string;
  isMainLift: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [buzzed, setBuzzed] = useState(false);
  const elapsed = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const remaining = ACCESSORY_REST_SECONDS - elapsed;

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (isMainLift || buzzed || remaining > 0 || elapsed > ACCESSORY_REST_SECONDS + 5) return;
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      /* not supported */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot flag after the vibration fires
    setBuzzed(true);
  }, [isMainLift, buzzed, remaining, elapsed]);

  // 超過 30 分鐘視為已離開，不顯示
  if (elapsed > 30 * 60) return null;

  if (isMainLift) {
    return (
      <p className="mt-3 flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2.5 text-sm ring-1 ring-white/10" role="timer">
        <span className="text-muted-foreground">已休息 · 主項不限時</span>
        <span className="font-semibold tabular-nums">{formatClock(elapsed)}</span>
      </p>
    );
  }
  const done = remaining <= 0;
  return (
    <p
      className={`mt-3 flex items-center justify-between rounded-xl px-3 py-2.5 text-sm ring-1 ${
        done ? "bg-brand/15 ring-brand/60" : "bg-white/[0.04] ring-white/10"
      }`}
      role="timer"
    >
      <span className={done ? "font-medium" : "text-muted-foreground"}>
        {done ? "休息時間到，可以做下一組" : `休息提醒 · ${ACCESSORY_REST_SECONDS} 秒`}
      </span>
      <span className="font-semibold tabular-nums">{formatClock(done ? elapsed : remaining)}</span>
    </p>
  );
}
