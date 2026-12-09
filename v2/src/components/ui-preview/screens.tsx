import type { ReactNode } from "react";
import { BEST, COACH_KPI, COACH_STUDENTS, CURRENT, E1RM, GOALS, MEET, READINESS, RPE_CHOICES, SETS_DONE, SETS_TOTAL, SQUAT_SETS, STUDENT, TODAY, TONNAGE } from "./data";
import type { Nav, UiOption } from "./options";

type Screen = "home" | "log" | "chart" | "coach";
const TABS: { key: Screen; label: string; icon: string }[] = [
  { key: "home", label: "今天", icon: "M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" },
  { key: "log", label: "紀錄", icon: "M4 5h16v15H4zM4 10h16M9 3v4M15 3v4" },
  { key: "chart", label: "進度", icon: "M4 19h16M6 15l4-4 3 3 5-6" },
  { key: "coach", label: "教練", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0" },
];

function Icon({ d, size = 22 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function NavBar({ nav, active }: { nav: Nav; active: Screen }) {
  if (nav === "fab") return null;
  const cls = "uo-nav uo-nav-" + nav;
  return (
    <nav className={cls} aria-label="主選單（示意）">
      {nav === "rail" && <img src="/rb-logo.svg" alt="" className="uo-rail-logo" />}
      {TABS.map((t) => (
        <span key={t.key} className={"uo-tab" + (t.key === active ? " on" : "")}>
          {nav !== "top" && <Icon d={t.icon} />}
          <em>{t.label}</em>
        </span>
      ))}
    </nav>
  );
}

function Header({ title, sub, nav }: { title: string; sub?: string; nav: Nav }) {
  return (
    <header className="uo-head">
      {nav === "fab" && <span className="uo-burger"><Icon d="M4 7h16M4 12h16M4 17h16" /></span>}
      {nav !== "rail" && <img src="/rb-logo.svg" alt="Realm Breaker" className="uo-head-logo" />}
      <div className="uo-head-text">
        <h3>{title}</h3>
        {sub && <p>{sub}</p>}
      </div>
    </header>
  );
}

function Phone({ o, screen, title, sub, children }: { o: UiOption; screen: Screen; title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="uo-phone">
      <div className="uo-status"><b>9:41</b><span>▮▮▮ 5G ▭</span></div>
      <div className={"uo-body" + (o.nav === "rail" ? " has-rail" : "")}>
        {o.nav === "rail" && <NavBar nav="rail" active={screen} />}
        <div className="uo-main">
          <Header title={title} sub={sub} nav={o.nav} />
          {o.nav === "top" && <NavBar nav="top" active={screen} />}
          <div className="uo-content">{children}</div>
        </div>
      </div>
      {(o.nav === "bottom" || o.nav === "pill") && <NavBar nav={o.nav} active={screen} />}
      {o.nav === "fab" && <span className="uo-fab">＋ 記錄</span>}
    </div>
  );
}

/* ---------- 小元件 ---------- */
function Ring({ value, max, size = 120, stroke = 12, cls = "" }: { value: number; max: number; size?: number; stroke?: number; cls?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg className={"uo-ring " + cls} width={size} height={size} viewBox={"0 0 " + size + " " + size} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} className="uo-ring-bg" strokeWidth={stroke} fill="none" />
      <circle cx={size / 2} cy={size / 2} r={r} className="uo-ring-fg" strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / max)} transform={"rotate(-90 " + size / 2 + " " + size / 2 + ")"} />
    </svg>
  );
}

function Bar({ v, max }: { v: number; max: number }) {
  return <span className="uo-bar"><i style={{ width: (v / max) * 100 + "%" }} /></span>;
}

function Chips() {
  return (
    <div className="uo-chips">
      {READINESS.slice(0, 4).map((r) => (
        <span key={r.k} className={"uo-chip t-" + r.tone}><em>{r.k}</em><b>{r.v}</b><small>{r.u}</small></span>
      ))}
    </div>
  );
}

function linePts(vals: number[], w: number, h: number, pad = 8) {
  const mn = Math.min(...vals) - 2, mx = Math.max(...vals) + 2;
  return vals.map((v, i) => [pad + (i * (w - pad * 2)) / (vals.length - 1), h - pad - ((v - mn) / (mx - mn)) * (h - pad * 2)] as const);
}
function pathD(p: readonly (readonly [number, number])[]) {
  return p.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join(" ");
}
function smoothD(p: readonly (readonly [number, number])[]) {
  let d = "M" + p[0][0] + " " + p[0][1];
  for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1], [x1, y1] = p[i];
    const mx = (x0 + x1) / 2;
    d += " C" + mx + " " + y0 + " " + mx + " " + y1 + " " + x1 + " " + y1;
  }
  return d;
}

function Spark({ vals, w = 120, h = 40 }: { vals: number[]; w?: number; h?: number }) {
  const p = linePts(vals, w, h, 4);
  return (
    <svg className="uo-spark" width={w} height={h} viewBox={"0 0 " + w + " " + h} aria-hidden="true">
      <path d={pathD(p)} fill="none" strokeWidth="2" />
      <circle cx={p[p.length - 1][0]} cy={p[p.length - 1][1]} r="3" />
    </svg>
  );
}

/* ---------- 今日課表 ---------- */
function Home({ o }: { o: UiOption }) {
  const next = TODAY.find((e) => e.state === "now")!;
  if (o.home === 1)
    return (
      <>
        <section className="uo-card uo-hero">
          <div className="uo-hero-ring">
            <Ring value={SETS_DONE} max={SETS_TOTAL} size={112} stroke={11} />
            <div><b>{SETS_DONE}</b><small>/{SETS_TOTAL} 組</small></div>
          </div>
          <div className="uo-hero-txt">
            <p className="uo-kicker">第 {STUDENT.week} 週 · D{STUDENT.day}</p>
            <h4>{STUDENT.dayTitle}</h4>
            <p className="uo-muted">比賽倒數 {MEET.days} 天</p>
          </div>
        </section>
        <span className="uo-btn uo-btn-block">繼續：{next.name} 回拉第 2 組 →</span>
        <Chips />
        {TODAY.map((e) => (
          <section key={e.name} className={"uo-card uo-ex s-" + e.state}>
            <div className="uo-ex-top"><b>{e.name}</b><span className="uo-tag">{e.tag}</span></div>
            <p className="uo-muted">{e.rx}</p>
            <div className="uo-ex-bot"><Bar v={e.done} max={e.total} /><small>{e.done}/{e.total}</small></div>
          </section>
        ))}
      </>
    );
  if (o.home === 2)
    return (
      <>
        <div className="uo-statrow">
          {READINESS.map((r) => (
            <div key={r.k} className={"t-" + r.tone}><small>{r.k}</small><b>{r.v}</b></div>
          ))}
        </div>
        <div className="uo-listhead"><b>W{STUDENT.week}·D{STUDENT.day} {STUDENT.dayTitle}</b><span>{SETS_DONE}/{SETS_TOTAL} 組</span></div>
        <ul className="uo-list">
          {TODAY.map((e, i) => (
            <li key={e.name} className={"s-" + e.state}>
              <span className="uo-idx">{i + 1}</span>
              <div><b>{e.name}</b><small>{e.rx}</small></div>
              <span className="uo-count">{e.done}/{e.total}</span>
            </li>
          ))}
        </ul>
        <div className="uo-listhead"><b>今天的訓練筆記</b><span>編輯</span></div>
        <p className="uo-note">例如：蹲舉第三組底部有點晃，膝蓋沒有不舒服。</p>
        <span className="uo-btn uo-btn-block">開始下一組</span>
      </>
    );
  if (o.home === 3)
    return (
      <>
        <div className="uo-day-head">
          <p className="uo-kicker">{STUDENT.cycle} · 第 {STUDENT.week}/{STUDENT.totalWeeks} 週</p>
          <h4>D{STUDENT.day} {STUDENT.dayTitle}</h4>
          <Chips />
        </div>
        <ol className="uo-timeline">
          {TODAY.map((e) => (
            <li key={e.name} className={"s-" + e.state}>
              <i />
              <div className="uo-tl-body">
                <div className="uo-ex-top"><b>{e.name}</b><small>{e.done}/{e.total}</small></div>
                <p className="uo-muted">{e.rx}</p>
                {e.state === "now" && <span className="uo-btn uo-btn-sm">記錄下一組</span>}
              </div>
            </li>
          ))}
          <li className="s-todo"><i /><div className="uo-tl-body"><b>完成這天</b><p className="uo-muted">跳出今天總結</p></div></li>
        </ol>
      </>
    );
  if (o.home === 4)
    return (
      <>
        <div className="uo-tiles">
          <section className="uo-card uo-tile uo-tile-wide">
            <p className="uo-kicker">今天</p>
            <h4>W{STUDENT.week} D{STUDENT.day} · {STUDENT.dayTitle}</h4>
            <div className="uo-ex-bot"><Bar v={SETS_DONE} max={SETS_TOTAL} /><small>{SETS_DONE}/{SETS_TOTAL}</small></div>
          </section>
          <section className="uo-card uo-tile uo-tile-ok"><p className="uo-kicker">身體狀態</p><b className="uo-big">良好</b><small>睡眠 7.2h · 痠痛 3</small></section>
          <section className="uo-card uo-tile uo-tile-meet"><p className="uo-kicker">比賽倒數</p><b className="uo-big">{MEET.days}<small> 天</small></b><small>{MEET.name}</small></section>
          {TODAY.map((e) => (
            <section key={e.name} className={"uo-card uo-tile s-" + e.state}>
              <span className="uo-tag">{e.tag}</span>
              <b>{e.name}</b>
              <small className="uo-muted">{e.rx.split(" · ")[0]}</small>
              <small className="uo-count">{e.done}/{e.total}</small>
            </section>
          ))}
        </div>
      </>
    );
  return (
    <>
      <div className="uo-mega">
        <p className="uo-kicker">今天 · {STUDENT.dayTitle}</p>
        <h2>W{STUDENT.week}<span>/</span>D{STUDENT.day}</h2>
        <p className="uo-muted">{SETS_TOTAL} 組正式組 · 已完成 {SETS_DONE} · 比賽倒數 {MEET.days} 天</p>
      </div>
      <ol className="uo-numlist">
        {TODAY.map((e, i) => (
          <li key={e.name} className={"s-" + e.state}>
            <span>{String(i + 1).padStart(2, "0")}</span>
            <div><b>{e.name}</b><small>{e.rx}</small></div>
            <em>{e.done}/{e.total}</em>
          </li>
        ))}
      </ol>
      <span className="uo-btn uo-btn-block">繼續訓練</span>
    </>
  );
}

/* ---------- 訓練記錄 ---------- */
function Plates({ kg }: { kg: number }) {
  const side = (kg - 20) / 2;
  const list: number[] = [];
  let rest = side;
  for (const p of [25, 20, 15, 10, 5, 2.5, 1.25]) while (rest >= p) { list.push(p); rest -= p; }
  const h: Record<number, number> = { 25: 110, 20: 100, 15: 86, 10: 70, 5: 52, 2.5: 40, 1.25: 32 };
  const c: Record<number, string> = { 25: "p25", 20: "p20", 15: "p15", 10: "p10", 5: "p5", 2.5: "p2", 1.25: "p1" };
  return (
    <svg className="uo-plates" viewBox="0 0 320 130" aria-hidden="true">
      <rect x="0" y="61" width="320" height="8" className="uo-steel" />
      {list.map((p, i) => (
        <g key={"l" + i}><rect x={96 - i * 18} y={65 - h[p] / 2} width="15" height={h[p]} rx="3" className={c[p]} /></g>
      ))}
      {list.map((p, i) => (
        <g key={"r" + i}><rect x={209 + i * 18} y={65 - h[p] / 2} width="15" height={h[p]} rx="3" className={c[p]} /></g>
      ))}
      <text x="160" y="40" textAnchor="middle" className="uo-plates-t">每邊 {list.join(" + ")}</text>
    </svg>
  );
}

function SetTable() {
  return (
    <table className="uo-table">
      <thead><tr><th>組</th><th>重量</th><th>次數</th><th>RPE</th><th></th></tr></thead>
      <tbody>
        {SQUAT_SETS.map((s, i) => (
          <tr key={i} className={"s-" + s.state + (s.kind === "熱" ? " warm" : "")}>
            <td>{s.label}</td>
            <td>{s.state === "now" ? <span className="uo-inp">{s.kg}</span> : s.kg}</td>
            <td>{s.state === "now" ? <span className="uo-inp">{s.reps}</span> : s.reps}</td>
            <td>{s.state === "now" ? <span className="uo-inp">7.5</span> : s.rpe ?? "—"}</td>
            <td>{s.state === "done" ? "✓" : s.state === "now" ? "●" : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RpeRow() {
  return (
    <div className="uo-rpe">
      {RPE_CHOICES.map((r) => <span key={r} className={r === 7.5 ? "on" : ""}>{r}</span>)}
    </div>
  );
}

function DoneChips() {
  return (
    <div className="uo-donechips">
      {SQUAT_SETS.filter((s) => s.state === "done").map((s, i) => <span key={i}>{s.kind === "熱" ? "熱 " : s.kind === "Top" ? "Top " : "回拉 "}{s.kg}×{s.reps}{s.rpe ? " @" + s.rpe : ""}</span>)}
    </div>
  );
}

function Log({ o }: { o: UiOption }) {
  if (o.log === 1)
    return (
      <>
        <div className="uo-logtop"><b>{CURRENT.exercise}</b><span className="uo-tag">{CURRENT.setName}</span></div>
        <DoneChips />
        <div className="uo-steppers">
          <div className="uo-stepper"><small>重量 kg</small><div><span>−</span><b>{CURRENT.kg}</b><span>＋</span></div></div>
          <div className="uo-stepper"><small>次數</small><div><span>−</span><b>{CURRENT.reps}</b><span>＋</span></div></div>
        </div>
        <p className="uo-label">RPE（目標 {CURRENT.targetRpe}）</p>
        <RpeRow />
        <span className="uo-btn uo-btn-block">記錄這組</span>
        <span className="uo-btn uo-btn-ghost uo-btn-block">一鍵照上次</span>
        <p className="uo-muted uo-center">{CURRENT.last}</p>
      </>
    );
  if (o.log === 2)
    return (
      <>
        <div className="uo-logtop"><b>{CURRENT.exercise}</b><span className="uo-muted">Top 1×3 @8 · 回拉 3×4 @7.5</span></div>
        <SetTable />
        <RpeRow />
        <div className="uo-row2"><span className="uo-btn">記錄</span><span className="uo-btn uo-btn-ghost">加一組回拉</span></div>
        <div className="uo-rest"><small>休息</small><b>{CURRENT.rest}</b><span className="uo-muted">主項只記錄，不限時</span></div>
      </>
    );
  if (o.log === 3)
    return (
      <>
        <p className="uo-kicker uo-center">{CURRENT.exercise} · {CURRENT.setName}</p>
        <div className="uo-focus">
          <b>{CURRENT.kg}</b><span>kg</span>
          <em>× {CURRENT.reps}</em>
        </div>
        <p className="uo-center uo-muted">目標 RPE {CURRENT.targetRpe} · {CURRENT.last}</p>
        <div className="uo-restring">
          <Ring value={134} max={180} size={150} stroke={10} cls="rest" />
          <div><small>休息</small><b>{CURRENT.rest}</b></div>
        </div>
        <RpeRow />
        <span className="uo-btn uo-btn-block uo-btn-xl">完成這組 ✓</span>
        <DoneChips />
      </>
    );
  if (o.log === 4)
    return (
      <>
        <div className="uo-logtop"><b>{CURRENT.exercise}</b><span className="uo-tag">{CURRENT.setName}</span></div>
        <div className="uo-kpfields">
          <div className="on"><small>重量</small><b>{CURRENT.kg}<em>kg</em></b></div>
          <div><small>次數</small><b>{CURRENT.reps}</b></div>
          <div><small>RPE</small><b>7.5</b></div>
        </div>
        <div className="uo-keypad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"].map((k) => <span key={k}>{k}</span>)}
        </div>
        <div className="uo-row2"><span className="uo-btn uo-btn-ghost">−2.5</span><span className="uo-btn uo-btn-ghost">＋2.5</span></div>
        <span className="uo-btn uo-btn-block">記錄這組</span>
      </>
    );
  return (
    <>
      <div className="uo-logtop"><b>{CURRENT.exercise}</b><span className="uo-tag">{CURRENT.setName}</span></div>
      <div className="uo-card uo-platecard">
        <Plates kg={CURRENT.kg} />
        <div className="uo-focus sm"><b>{CURRENT.kg}</b><span>kg</span><em>× {CURRENT.reps}</em></div>
      </div>
      <RpeRow />
      <div className="uo-setdots">
        {SQUAT_SETS.map((s, i) => <span key={i} className={"s-" + s.state}>{s.kind === "回拉" ? "回" : s.kind}<small>{s.kg}</small></span>)}
      </div>
      <span className="uo-btn uo-btn-block">記錄這組</span>
      <p className="uo-muted uo-center">{CURRENT.last}</p>
    </>
  );
}

/* ---------- 進度 ---------- */
function LiftSeg() {
  return <div className="uo-seg"><span className="on">深蹲</span><span>臥推</span><span>硬舉</span><span>全部</span></div>;
}

function Chart({ o }: { o: UiOption }) {
  const sq = E1RM.深蹲;
  if (o.chart === 1) {
    const W = 330, H = 170;
    const p = linePts(sq, W, H, 14);
    const d = smoothD(p);
    return (
      <>
        <LiftSeg />
        <section className="uo-card">
          <div className="uo-ex-top"><b>估計 1RM</b><span className="uo-up">+22 kg</span></div>
          <p className="uo-bignum">212<small> kg</small></p>
          <svg className="uo-line" viewBox={"0 0 " + W + " " + H} aria-hidden="true">
            <defs>
              <linearGradient id={"uo-ar-" + o.n} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="uo-st1" /><stop offset="1" className="uo-st0" /></linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} className="uo-grid" />)}
            <path d={d + " L" + p[p.length - 1][0] + " " + H + " L" + p[0][0] + " " + H + " Z"} fill={"url(#uo-ar-" + o.n + ")"} />
            <path d={d} className="uo-stroke" fill="none" />
            {p.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === p.length - 1 ? 5 : 2.5} className="uo-dot" />)}
          </svg>
          <div className="uo-axis"><span>W1</span><span>W6</span><span>W12</span></div>
        </section>
        <ul className="uo-list uo-best">
          {BEST.map((b) => <li key={b.lift}><div><b>{b.lift}</b><small>最佳 {b.top}</small></div><span className="uo-count">{b.e1rm}<small> e1RM</small></span></li>)}
        </ul>
      </>
    );
  }
  if (o.chart === 2) {
    const mx = Math.max(...TONNAGE);
    return (
      <>
        <LiftSeg />
        <div className="uo-kpis">
          {BEST.map((b) => <div key={b.lift} className="uo-card"><small>{b.lift}</small><b>{b.e1rm}</b><em>{b.delta}</em></div>)}
        </div>
        <section className="uo-card">
          <div className="uo-ex-top"><b>每週訓練量</b><span className="uo-muted">噸位 t</span></div>
          <div className="uo-bars">
            {TONNAGE.map((t, i) => (
              <div key={i} className={i === TONNAGE.length - 2 ? "on" : ""}><i style={{ height: (t / mx) * 100 + "%" }}><em>{t}</em></i><small>W{i + 5}</small></div>
            ))}
          </div>
        </section>
        <section className="uo-card uo-meet"><small>比賽倒數</small><b>{MEET.days} 天</b><span>{MEET.name}</span></section>
      </>
    );
  }
  if (o.chart === 3)
    return (
      <>
        <div className="uo-meetbar"><span>{MEET.name}</span><b>T−{MEET.days}</b></div>
        {(Object.keys(E1RM) as (keyof typeof E1RM)[]).map((k) => {
          const v = E1RM[k];
          return (
            <section key={k} className="uo-card uo-multi">
              <div><small>{k} e1RM</small><b>{v[v.length - 1]}</b><em>+{v[v.length - 1] - v[0]} kg / 12 週</em></div>
              <Spark vals={v} w={150} h={54} />
            </section>
          );
        })}
        <section className="uo-card uo-multi">
          <div><small>總和 Total</small><b>{sq[11] + E1RM.臥推[11] + E1RM.硬舉[11]}</b><em>估計值</em></div>
          <Spark vals={sq.map((v, i) => v + E1RM.臥推[i] + E1RM.硬舉[i])} w={150} h={54} />
        </section>
      </>
    );
  if (o.chart === 4)
    return (
      <>
        <section className="uo-card uo-rings">
          <div className="uo-ringstack">
            <Ring value={GOALS[0].now} max={GOALS[0].goal} size={170} stroke={14} cls="r1" />
            <Ring value={GOALS[1].now} max={GOALS[1].goal} size={134} stroke={14} cls="r2" />
            <Ring value={GOALS[2].now} max={GOALS[2].goal} size={98} stroke={14} cls="r3" />
          </div>
          <ul>
            {GOALS.map((g, i) => <li key={g.lift} className={"g" + (i + 1)}><i /><b>{g.lift}</b><span>{g.now} / {g.goal} kg</span></li>)}
          </ul>
        </section>
        <section className="uo-card uo-meet"><small>距離 {MEET.name}</small><b>{MEET.days} 天</b><span>目標 Total 615 kg</span></section>
        <div className="uo-kpis">{BEST.map((b) => <div key={b.lift} className="uo-card"><small>{b.lift}最佳</small><b>{b.top.split(" ")[0]}</b><em>{b.delta}</em></div>)}</div>
      </>
    );
  const W = 330, H = 150;
  const p = linePts(sq, W, H, 12);
  return (
    <>
      <LiftSeg />
      <section className="uo-card uo-term">
        <p className="uo-kicker">&gt; e1rm --lift squat --weeks 12</p>
        <svg className="uo-step" viewBox={"0 0 " + W + " " + H} aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => <line key={i} x1={p[i][0]} x2={p[i][0]} y1="0" y2={H} className="uo-grid" />)}
          <path d={p.map(([x, y], i) => (i ? "H" + x.toFixed(1) + " V" + y.toFixed(1) : "M" + x + " " + y)).join(" ")} className="uo-stroke" fill="none" />
          {p.map(([x, y], i) => <rect key={i} x={x - 3} y={y - 3} width="6" height="6" className="uo-dot" />)}
        </svg>
      </section>
      <table className="uo-table">
        <thead><tr><th>項目</th><th>最佳</th><th>e1RM</th><th>Δ</th></tr></thead>
        <tbody>{BEST.map((b) => <tr key={b.lift}><td>{b.lift}</td><td>{b.top}</td><td>{b.e1rm}</td><td className="uo-up">{b.delta}</td></tr>)}</tbody>
      </table>
      <p className="uo-muted">比賽倒數 {MEET.days} 天 · {MEET.name}</p>
    </>
  );
}

/* ---------- 教練 ---------- */
function Coach({ o }: { o: UiOption }) {
  return (
    <>
      <div className="uo-kpis">{COACH_KPI.map((k) => <div key={k.k} className="uo-card"><small>{k.k}</small><b>{k.v}</b></div>)}</div>
      {o.coach === 1 ? (
        COACH_STUDENTS.map((s) => (
          <section key={s.name} className={"uo-card uo-stu l-" + s.light}>
            <i className="uo-light" />
            <div><b>{s.name}</b><small>{s.sub}</small></div>
            <span className="uo-muted">{s.note}</span>
          </section>
        ))
      ) : (
        <table className="uo-table uo-coachtab">
          <thead><tr><th></th><th>學員</th><th>今天</th><th>備註</th></tr></thead>
          <tbody>{COACH_STUDENTS.map((s) => <tr key={s.name} className={"l-" + s.light}><td><i className="uo-light" /></td><td>{s.name}</td><td>{s.note}</td><td>{s.sub}</td></tr>)}</tbody>
        </table>
      )}
      <span className="uo-btn uo-btn-ghost uo-btn-block">3 筆調整待你回覆 →</span>
    </>
  );
}

export function UiOptionScreens({ o, only }: { o: UiOption; only?: Screen }) {
  const screens: { key: Screen; cap: string; title: string; sub?: string; node: ReactNode }[] = [
    { key: "home", cap: "學員首頁・今日課表", title: "今天", sub: STUDENT.name + " · " + STUDENT.cycle, node: <Home o={o} /> },
    { key: "log", cap: "訓練記錄", title: "訓練中", sub: "W" + STUDENT.week + " D" + STUDENT.day + " · " + STUDENT.dayTitle, node: <Log o={o} /> },
    { key: "chart", cap: "PR／進度圖表", title: "進度", sub: "估計 1RM 與最佳紀錄", node: <Chart o={o} /> },
    { key: "coach", cap: "教練總覽（加碼）", title: "學員總覽", sub: "今天 · 8 位學員", node: <Coach o={o} /> },
  ];
  const list = only ? screens.filter((s) => s.key === only) : screens;
  return (
    <div className={"uo-theme uo-o" + o.n + (o.light ? " uo-light-theme" : "")}>
      <div className="uo-frames">
        {list.map((s) => (
          <figure key={s.key} className="uo-figure">
            <Phone o={o} screen={s.key} title={s.title} sub={s.sub}>{s.node}</Phone>
            {!only && <figcaption>{s.cap}</figcaption>}
          </figure>
        ))}
      </div>
    </div>
  );
}
