import Link from "next/link";
import { LoginDesign } from "@/components/login-preview/designs";
import { LOGIN_DESIGNS } from "@/components/login-preview/meta";

export default function LoginPreviewIndex() {
  return (
    <div className="lp-index">
      <header>
        <p className="lp-index-eyebrow">REALM BREAKER · 境破</p>
        <h1>登入頁範本</h1>
        <p>共 10 種，點一張進去看完整畫面。這裡只是預覽，不會真的登入，也不會影響正式的登入頁。背景的數字與圖案皆為裝飾用。</p>
      </header>
      <ul>
        {LOGIN_DESIGNS.map((d) => (
          <li key={d.n}>
            <div className="lp-index-card">
              <Link href={`/login-preview/${d.n}`} className="lp-index-link" aria-label={`看第 ${d.n} 種：${d.name}`} />
              <div className="lp-thumb" aria-hidden="true">
                <div className="lp-thumb-inner">
                  <LoginDesign n={d.n} />
                </div>
              </div>
              <div className="lp-index-meta">
                <b>{String(d.n).padStart(2, "0")} {d.name}</b>
                <span>{d.desc}</span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
