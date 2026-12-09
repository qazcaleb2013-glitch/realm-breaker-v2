import type { ReactNode } from "react";
import { PreviewForm } from "./form";
import { Mark } from "./shell";

function Root({ n, children }: { n: number; children: ReactNode }) {
  return (
    <main className={"lp-root lp-d" + n}>
      {children}
    </main>
  );
}

/* 01 槓片年輪 */
function D1() {
  return (
    <Root n={1}>
      <div className="lp-bg" />
      <div className="lp-inner">
        <div className="lp-d1-plate">
          <svg viewBox="-200 -200 400 400" aria-hidden="true">
            <defs>
              <path id="d1-ring" d="M0,-150 a150,150 0 1,1 -0.01,0" />
              <radialGradient id="d1-shine" cx="35%" cy="30%" r="80%">
                <stop offset="0" stopColor="#fff" stopOpacity=".28" />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle r="196" fill="#c8102e" />
            <circle r="196" fill="none" stroke="#ff5a1f" strokeWidth="4" />
            <circle r="184" fill="none" stroke="#000" strokeOpacity=".35" strokeWidth="2" />
            <circle r="116" fill="#111" />
            <circle r="116" fill="none" stroke="#ff5a1f" strokeWidth="3" />
            <g className="lp-d1-spin">
              <text fill="#fff" fontSize="21" fontWeight="800" letterSpacing="5.2">
                <textPath href="#d1-ring" startOffset="0">REALM BREAKER · 境破 · 20 KG · REALM BREAKER · 境破 ·</textPath>
              </text>
            </g>
            <circle r="62" fill="#1a1a1a" stroke="#555" strokeWidth="2" />
            <circle r="196" fill="url(#d1-shine)" />
          </svg>
          <Mark className="lp-d1-mark" />
        </div>
        <h1 className="lp-h1">力量訓練紀錄</h1>
        <p className="lp-sub">REALM BREAKER · 境破</p>
        <PreviewForm />
      </div>
    </Root>
  );
}

/* 02 裂境破光 */
function D2() {
  return (
    <Root n={2}>
      <div className="lp-bg" />
      <svg className="lp-d2-crack" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <filter id="d2-glow" x="-50%" y="-10%" width="200%" height="120%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
          <linearGradient id="d2-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffd9a0" />
            <stop offset=".5" stopColor="#ff5a1f" />
            <stop offset="1" stopColor="#c8102e" />
          </linearGradient>
        </defs>
        <polygon points="0,0 214,0 186,120 226,250 176,380 232,520 182,660 214,844 0,844" fill="#0a0a0a" />
        <polygon points="390,0 214,0 186,120 226,250 176,380 232,520 182,660 214,844 390,844" fill="#151515" />
        <g className="lp-d2-pulse">
          <polyline points="214,0 186,120 226,250 176,380 232,520 182,660 214,844" fill="none" stroke="#ff5a1f" strokeWidth="26" strokeLinejoin="miter" filter="url(#d2-glow)" opacity=".85" />
          <polyline points="214,0 186,120 226,250 176,380 232,520 182,660 214,844" fill="none" stroke="url(#d2-fade)" strokeWidth="6" strokeLinejoin="miter" />
          <polyline points="214,0 186,120 226,250 176,380 232,520 182,660 214,844" fill="none" stroke="#fff3df" strokeWidth="1.6" strokeLinejoin="miter" />
          <polyline points="186,120 120,150 96,210" fill="none" stroke="#ff5a1f" strokeWidth="2.4" />
          <polyline points="226,250 296,280 322,340" fill="none" stroke="#ff5a1f" strokeWidth="2.4" />
          <polyline points="176,380 112,420 90,486" fill="none" stroke="#ff5a1f" strokeWidth="2" />
          <polyline points="232,520 300,548 316,610" fill="none" stroke="#ff5a1f" strokeWidth="2" />
        </g>
        <g className="lp-d2-debris" fill="#ff5a1f">
          <polygon points="150,90 160,84 164,98" />
          <polygon points="268,200 280,196 276,212" opacity=".7" />
          <polygon points="140,330 150,324 154,340" opacity=".8" />
          <polygon points="262,440 274,432 272,450" />
          <polygon points="150,600 162,596 160,610" opacity=".6" />
        </g>
      </svg>
      <div className="lp-inner">
        <div className="lp-d2-title" data-text="境破" aria-label="境破">境破</div>
        <h1 className="lp-h1">力量訓練紀錄</h1>
        <p className="lp-sub">REALM BREAKER</p>
        <PreviewForm />
      </div>
    </Root>
  );
}

/* 03 鎂粉手感 */
function D3() {
  return (
    <Root n={3}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter id="d3-rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="3.5" />
        </filter>
        <filter id="d3-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 -.2" />
        </filter>
      </svg>
      <div className="lp-bg" />
      <svg className="lp-d3-grain" aria-hidden="true">
        <rect width="100%" height="100%" filter="url(#d3-grain)" />
      </svg>
      <div className="lp-d3-dust a" />
      <div className="lp-d3-dust b" />
      <div className="lp-d3-dust c" />
      <div className="lp-inner">
        <svg className="lp-d3-doodle" viewBox="0 0 320 120" aria-hidden="true" filter="url(#d3-rough)">
          <g fill="none" stroke="#f4f1e8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            <line x1="14" y1="64" x2="306" y2="64" />
            <rect x="62" y="20" width="14" height="88" rx="3" />
            <rect x="80" y="30" width="12" height="68" rx="3" />
            <rect x="244" y="20" width="14" height="88" rx="3" />
            <rect x="228" y="30" width="12" height="68" rx="3" />
            <line x1="100" y1="56" x2="100" y2="72" />
            <line x1="220" y1="56" x2="220" y2="72" />
          </g>
          <g fill="none" stroke="#ff7a3d" strokeWidth="4" strokeLinecap="round">
            <ellipse cx="160" cy="34" rx="40" ry="22" />
            <text x="160" y="43" textAnchor="middle" fontSize="24" fontWeight="900" fill="#ff7a3d" stroke="none" letterSpacing="2">PR</text>
          </g>
        </svg>
        <h1 className="lp-h1 lp-chalk">力量訓練紀錄</h1>
        <p className="lp-sub lp-chalk">REALM BREAKER · 境破</p>
        <PreviewForm />
      </div>
    </Root>
  );
}

/* 04 比賽舞台 */
function D4() {
  return (
    <Root n={4}>
      <div className="lp-bg" />
      <div className="lp-d4-cones" aria-hidden="true">
        <i className="l" />
        <i className="c" />
        <i className="r" />
      </div>
      <div className="lp-d4-lights" aria-hidden="true">
        <b /><b /><b />
      </div>
      <div className="lp-d4-platform" aria-hidden="true" />
      <div className="lp-inner">
        <p className="lp-d4-tag">PLATFORM · 境破</p>
        <Mark className="lp-d4-mark" />
        <h1 className="lp-h1">力量訓練紀錄</h1>
        <p className="lp-sub">REALM BREAKER</p>
        <PreviewForm />
      </div>
    </Root>
  );
}

/* 05 PR 數字牆 */
function D5() {
  const rows = [
    { t: "200 300 400 500 200 300 400 500", cls: "r1" },
    { t: "PR 境破 PR 境破 PR 境破 PR 境破", cls: "r2 fill" },
    { t: "300 400 500 600 300 400 500 600", cls: "r3" },
    { t: "KG 200 KG 300 KG 400 KG 500", cls: "r4" },
    { t: "400 500 600 200 400 500 600 200", cls: "r5" },
  ];
  return (
    <Root n={5}>
      <div className="lp-bg" />
      <div className="lp-d5-wall" aria-hidden="true">
        {rows.map((r) => (
          <div key={r.cls} className={"lp-d5-row " + r.cls}>
            <span>{r.t}</span>
            <span>{r.t}</span>
          </div>
        ))}
      </div>
      <div className="lp-d5-veil" />
      <div className="lp-inner">
        <p className="lp-d5-tag">BREAK YOUR PR</p>
        <h1 className="lp-h1">力量訓練紀錄</h1>
        <p className="lp-sub">REALM BREAKER · 境破</p>
        <PreviewForm />
        <p className="lp-d5-note">背景數字僅為裝飾</p>
      </div>
    </Root>
  );
}

/* 06 終端機極簡 */
function D6() {
  return (
    <Root n={6}>
      <div className="lp-bg" />
      <div className="lp-inner">
        <div className="lp-d6-head">
          <p className="lp-d6-line">REALM BREAKER <span>v2</span></p>
          <p className="lp-d6-line dim">境破 // break the limit</p>
          <div className="lp-d6-lifts" aria-hidden="true">
            <span>SQ</span><span>BP</span><span>DL</span>
          </div>
        </div>
        <h1 className="lp-h1">力量訓練紀錄<i className="lp-d6-cursor" /></h1>
        <PreviewForm />
      </div>
    </Root>
  );
}

/* 07 運動海報 */
function D7() {
  return (
    <Root n={7}>
      <div className="lp-bg" />
      <div className="lp-d7-stripes" aria-hidden="true" />
      <div className="lp-d7-dots" aria-hidden="true" />
      <div className="lp-inner">
        <div className="lp-d7-big" aria-label="境破">境破</div>
        <div className="lp-d7-ribbon">REALM BREAKER</div>
        <div className="lp-d7-card">
          <h1 className="lp-h1">力量訓練紀錄</h1>
          <PreviewForm />
        </div>
      </div>
    </Root>
  );
}

/* 08 書法境破 */
function D8() {
  return (
    <Root n={8}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter id="d8-ink" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="5" />
        </filter>
        <filter id="d8-paper">
          <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix values="0 0 0 0 .35  0 0 0 0 .28  0 0 0 0 .2  0 0 0 .35 -.08" />
        </filter>
      </svg>
      <div className="lp-bg" />
      <svg className="lp-d8-paper" aria-hidden="true">
        <rect width="100%" height="100%" filter="url(#d8-paper)" />
      </svg>
      <div className="lp-inner">
        <div className="lp-d8-hero">
          <svg className="lp-d8-enso" viewBox="0 0 200 200" aria-hidden="true" filter="url(#d8-ink)">
            <path d="M118 22 C 52 6, 8 66, 30 128 C 52 190, 142 196, 178 134 C 200 94, 176 40, 130 30" fill="none" stroke="#c8102e" strokeWidth="9" strokeLinecap="round" opacity=".85" pathLength="1" />
          </svg>
          <div className="lp-d8-ink" aria-label="境破">境破</div>
          <div className="lp-d8-seal" aria-hidden="true">破</div>
          <div className="lp-d8-vert" aria-hidden="true">突破境界　超越自我</div>
        </div>
        <p className="lp-sub">REALM BREAKER</p>
        <h1 className="lp-h1">力量訓練紀錄</h1>
        <PreviewForm />
      </div>
    </Root>
  );
}

/* 09 能量漸層 */
function D9() {
  return (
    <Root n={9}>
      <div className="lp-bg" />
      <div className="lp-d9-orb a" aria-hidden="true" />
      <div className="lp-d9-orb b" aria-hidden="true" />
      <div className="lp-d9-orb c" aria-hidden="true" />
      <div className="lp-inner">
        <div className="lp-d9-card">
          <div className="lp-d9-logo">
            <div className="lp-d9-ring" />
            <Mark />
          </div>
          <span className="lp-d9-pill">BREAK THROUGH · 境破</span>
          <h1 className="lp-h1">力量訓練紀錄</h1>
          <p className="lp-sub">REALM BREAKER</p>
          <PreviewForm />
        </div>
      </div>
    </Root>
  );
}

/* 10 加片進境 */
function D10() {
  const plates = [
    { h: 118, c: "#d62828", kg: 25 },
    { h: 104, c: "#1d4ed8", kg: 20 },
    { h: 88, c: "#facc15", kg: 15 },
    { h: 72, c: "#16a34a", kg: 10 },
    { h: 54, c: "#f2f2f2", kg: 5 },
  ];
  const lv = ["一境", "二境", "三境", "四境", "破"];
  return (
    <Root n={10}>
      <div className="lp-bg" />
      <div className="lp-inner">
        <svg className="lp-d10-bar" viewBox="0 0 390 150" aria-hidden="true">
          <defs>
            <linearGradient id="d10-steel" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e8e8e8" />
              <stop offset=".5" stopColor="#8a8a8a" />
              <stop offset="1" stopColor="#4a4a4a" />
            </linearGradient>
          </defs>
          <rect x="0" y="71" width="390" height="8" fill="url(#d10-steel)" />
          <rect x="20" y="66" width="350" height="18" rx="3" fill="url(#d10-steel)" opacity=".55" />
          {plates.map((p, i) => (
            <g key={"l" + i} className="lp-d10-plate" style={{ animationDelay: i * 0.25 + "s" }}>
              <rect x={24 + i * 17} y={75 - p.h / 2} width="14" height={p.h} rx="3" fill={p.c} stroke="#000" strokeOpacity=".4" />
              <rect x={26 + i * 17} y={75 - p.h / 2 + 4} width="3" height={p.h - 8} rx="1.5" fill="#fff" opacity=".35" />
            </g>
          ))}
          {plates.map((p, i) => (
            <g key={"r" + i} className="lp-d10-plate r" style={{ animationDelay: i * 0.25 + "s" }}>
              <rect x={352 - i * 17} y={75 - p.h / 2} width="14" height={p.h} rx="3" fill={p.c} stroke="#000" strokeOpacity=".4" />
              <rect x={354 - i * 17} y={75 - p.h / 2 + 4} width="3" height={p.h - 8} rx="1.5" fill="#fff" opacity=".35" />
            </g>
          ))}
          <rect x="116" y="60" width="8" height="30" rx="2" fill="#bbb" />
          <rect x="266" y="60" width="8" height="30" rx="2" fill="#bbb" />
        </svg>
        <ol className="lp-d10-steps" aria-hidden="true">
          {lv.map((t, i) => (
            <li key={t} className={i === 4 ? "last" : ""} style={{ animationDelay: 1.4 + i * 0.2 + "s" }}>
              <i />
              {t}
            </li>
          ))}
        </ol>
        <h1 className="lp-h1">力量訓練紀錄</h1>
        <p className="lp-sub">REALM BREAKER · 境破</p>
        <PreviewForm />
      </div>
    </Root>
  );
}

const MAP: Record<number, () => ReactNode> = { 1: D1, 2: D2, 3: D3, 4: D4, 5: D5, 6: D6, 7: D7, 8: D8, 9: D9, 10: D10 };

export function LoginDesign({ n }: { n: number }) {
  const C = MAP[n];
  return C ? <C /> : null;
}
