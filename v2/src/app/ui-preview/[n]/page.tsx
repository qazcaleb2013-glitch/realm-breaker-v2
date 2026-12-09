import Link from "next/link";
import { notFound } from "next/navigation";
import { UI_OPTIONS } from "@/components/ui-preview/options";
import { UiOptionScreens } from "@/components/ui-preview/screens";

export const dynamicParams = false;
export function generateStaticParams() {
  return UI_OPTIONS.map((o) => ({ n: String(o.n) }));
}

export default async function Page({ params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const o = UI_OPTIONS.find((x) => String(x.n) === n);
  if (!o) notFound();
  const prev = o.n === 1 ? 20 : o.n - 1;
  const next = o.n === 20 ? 1 : o.n + 1;
  return (
    <div className="uo-detail">
      <header className="uo-detail-head">
        <nav>
          <Link href="/ui-preview">☰ 全部 20 種</Link>
          <span>
            <Link href={`/ui-preview/${prev}`} aria-label="上一個">‹</Link>
            <Link href={`/ui-preview/${next}`} aria-label="下一個">›</Link>
          </span>
        </nav>
        <p className="uo-detail-num">方向 {String(o.n).padStart(2, "0")} / 20</p>
        <h1>{o.name}</h1>
        <p>{o.desc}</p>
        <p className="uo-detail-note">畫面內的姓名與數字都是範例資料，只為了看版面。</p>
      </header>
      <UiOptionScreens o={o} />
    </div>
  );
}
