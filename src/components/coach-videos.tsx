"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CoachChrome } from "@/components/coach-nav";
import { api } from "@/lib/api-client";

type Row = { id: string; name: string; active: boolean; sheetUrl: string | null };
type ListResponse = { students: Row[] };

/** 審片後端還沒有。這裡只放既有的學生與試算表入口。 */
export function CoachVideos() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ListResponse>("/api/coach/students")
      .then((data) => setRows(data.students.filter((student) => student.active)))
      .catch((caught) => {
        if (caught instanceof Error && /登入|權限|教練/.test(caught.message)) router.replace("/");
        else setError(caught instanceof Error ? caught.message : "讀取失敗");
      });
  }, [router]);

  return (
    <CoachChrome title="影片">
      <section className="glass-card px-4 py-4">
        <h2 className="text-[24px] leading-tight font-semibold">審片尚未接上</h2>
        <p className="mt-2 text-[15px] leading-6 text-muted-foreground">
          影片審核還沒有完整後端。可以先看學生資料，或開啟既有的試算表。
        </p>
      </section>
      {error ? <p className="text-[15px] text-destructive" role="alert">{error}</p> : null}
      {rows ? (
        <ul className="grid gap-3">
          {rows.map((student) => (
            <li key={student.id} className="glass-card flex items-center justify-between gap-3 px-4 py-3">
              <Link href={`/coach?studentId=${encodeURIComponent(student.id)}`} className="text-[15px]">
                {student.name}
              </Link>
              {student.sheetUrl ? (
                <a href={student.sheetUrl} target="_blank" rel="noopener noreferrer" className="text-[12px] text-brand">
                  試算表
                </a>
              ) : (
                <span className="text-[12px] text-muted-foreground">尚未連結</span>
              )}
            </li>
          ))}
        </ul>
      ) : error ? null : (
        <p className="text-[15px] text-muted-foreground">正在讀取…</p>
      )}
    </CoachChrome>
  );
}
