import Link from "next/link";
import { UI_OPTIONS } from "@/components/ui-preview/options";
import { UiOptionScreens } from "@/components/ui-preview/screens";

export default function UiPreviewIndex() {
  return (
    <div className="uo-index">
      <header>
        <img src="/rb-logo.svg" alt="Realm Breaker" className="uo-index-logo" />
        <h1>整體介面 20 種方向</h1>
        <p>每一種都有完整的配色、字體、卡片、導覽與圖表風格，並用「今日課表、訓練記錄、進度圖表、教練總覽」四個畫面示範。點縮圖看完整版。畫面內的姓名與數字都是範例資料。</p>
      </header>
      <ul>
        {UI_OPTIONS.map((o) => (
          <li key={o.n} className="uo-index-card">
            <Link href={`/ui-preview/${o.n}`} className="uo-index-link" aria-label={`看方向 ${o.n}：${o.name}`} />
            <div className="uo-thumb" aria-hidden="true">
              <div className="uo-thumb-inner"><UiOptionScreens o={o} only="home" /></div>
            </div>
            <b>{String(o.n).padStart(2, "0")} {o.name}</b>
            <span>{o.desc}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
