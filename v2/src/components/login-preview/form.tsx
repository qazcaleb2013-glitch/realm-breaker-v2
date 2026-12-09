"use client";

import { useState } from "react";

/**
 * 範本預覽用的表單：文案與真正的登入頁相同，但「不會」登入。
 * 不呼叫任何 API、不讀寫 localStorage、不導向，只在畫面上顯示一行提示。
 */
export function PreviewForm() {
  const [email, setEmail] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [note, setNote] = useState(false);

  return (
    <form
      className="lp-form"
      onSubmit={(e) => {
        e.preventDefault();
        setNote(true);
      }}
    >
      <label className="lp-label">
        <span>Email</span>
        <input
          className="lp-input"
          type="email"
          name="preview-email"
          autoComplete="off"
          inputMode="email"
          autoCapitalize="none"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="lp-label">
        <span>密碼</span>
        <div className="lp-pwwrap">
          <input className="lp-input" type={showPw ? "text" : "password"} name="preview-password" autoComplete="off" />
          <button
            type="button"
            className="lp-eye"
            onClick={() => setShowPw((v) => !v)}
            aria-label={showPw ? "隱藏密碼" : "顯示密碼"}
            aria-pressed={showPw}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {!showPw && <path d="M4 4l16 16" />}
            </svg>
          </button>
        </div>
      </label>
      <label className="lp-check">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        <span>保持登入 30 天</span>
        {!remember && <em className="lp-dim">（關掉瀏覽器就登出）</em>}
      </label>
      {note && (
        <div role="status" className="lp-note">
          這是範本預覽，不會真的登入。
        </div>
      )}
      <button type="submit" className="lp-btn">
        登入
      </button>
      <div className="lp-links">
        <button type="button" className="lp-link" onClick={() => setEmail("")}>
          換一個帳號
        </button>
        <span>忘記密碼請找教練重設</span>
      </div>
    </form>
  );
}
