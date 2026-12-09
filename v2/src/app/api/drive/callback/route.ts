import { requireRole, verifySigned } from "@/lib/auth";
import { appOrigin } from "@/lib/app-origin";
import { driveAuthBroken } from "@/lib/google-drive";

const page = (title: string, body: string) =>
  new Response(
    `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>body{font-family:system-ui,"PingFang TC",sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#1a1a1a;background:#f6f6f4}
h1{color:#c8102e;font-size:20px}textarea{width:100%;height:110px;font-size:13px;padding:8px;border:1px solid #ccc;border-radius:8px}
ol{padding-left:20px;line-height:1.7}.box{background:#fff;border:1px solid #e4e3df;border-radius:12px;padding:14px;margin:12px 0}
button{background:#c8102e;color:#fff;border:0;border-radius:8px;padding:10px 14px;font-size:15px}</style></head><body>${body}</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Google 同意後回到這裡：用授權碼換長期授權（refresh token），顯示給教練貼到 Vercel。 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const bootstrap = await driveAuthBroken();
  let me = "boot";
  if (!bootstrap) {
    const gate = await requireRole("coach");
    if (gate.error) return page("請先登入", `<h1>請先用教練帳號登入</h1><p>登入後再按一次「連接雲端硬碟」。</p>`);
    me = gate.user.id;
  }

  const err = url.searchParams.get("error");
  if (err) return page("沒有授權", `<h1>沒有完成授權</h1><p>Google 回覆：${esc(err)}</p>`);

  const state = verifySigned(url.searchParams.get("state") ?? "");
  const [uid, ts] = (state ?? "").split("|");
  if (!state || uid !== me || !(Date.now() - Number(ts) < 15 * 60_000)) {
    return page("連結失效", `<h1>連結已失效</h1><p>請回到 App，重新按「連接雲端硬碟」。</p>`);
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: url.searchParams.get("code") ?? "",
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: `${appOrigin(req)}/api/drive/callback`,
      grant_type: "authorization_code",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { refresh_token?: string; error?: string; error_description?: string };
  if (!res.ok || !data.refresh_token) {
    return page("授權失敗", `<h1>授權失敗</h1><p>${esc(data.error_description ?? data.error ?? String(res.status))}</p><p>如果是「沒有 refresh token」，請到 Google 帳戶的「第三方存取權」移除這個 App，再重新連接一次。</p>`);
  }

  return page("完成授權", `<h1>授權成功，還差最後一步</h1>
<div class="box"><p>下面這串是<b>長期授權碼</b>，等同雲端硬碟這個資料夾的鑰匙，<b>不要傳給任何人</b>（包括聊天訊息）。</p>
<textarea id="t" readonly>${esc(data.refresh_token)}</textarea>
<p><button onclick="navigator.clipboard.writeText(document.getElementById('t').value);this.textContent='已複製'">複製</button></p></div>
<div class="box"><ol>
<li>打開 Vercel → 專案 <b>strength-log-v2</b> → Settings → Environment Variables。</li>
<li>新增 Key：<b>GOOGLE_REFRESH_TOKEN</b>，Value 貼上剛剛複製的內容，勾選 Production 與 Preview，類型選 Sensitive，儲存。</li>
<li>回到 Claude 說「已經貼好了」，我會重新部署。部署完成後，資料與影片就會存到你的雲端硬碟。</li>
</ol></div>`);
}
