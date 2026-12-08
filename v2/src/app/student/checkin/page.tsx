"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Btn, Card, Skeleton } from "@/components/shell";
import { ReadinessForm } from "@/components/readiness-form";
import { PainReportCard } from "@/components/pain-panel";
import { api, useRemote } from "@/lib/client";
import { todayTaipei } from "@/lib/dates";
import type { Readiness } from "@/lib/types";

/** 學員登入後的第一個畫面：今天的狀態。今天已經填過就直接進課表。 */
export default function CheckInPage() {
  return <Suspense fallback={<Skeleton />}><CheckIn /></Suspense>;
}

function CheckIn() {
  const router = useRouter();
  const edit = useSearchParams().get("edit") === "1";
  const { data, error } = useRemote(() => api<{ readiness: Readiness[] }>("/api/student/readiness"), "checkin");
  const today = todayTaipei();
  const filledToday = data?.readiness.some((r) => r.date === today) ?? false;
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (filledToday && !edit) router.replace("/student");
  }, [filledToday, edit, router]);

  if (!data) return (error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton />);
  if (filledToday && !edit) return null;

  return (
    <div className="space-y-4 pb-6">
      <h1 className="pt-2 text-xl font-bold">{edit ? "身體狀態" : "今天的狀態"}</h1>
      <p className="text-sm text-muted">{edit ? "填錯、漏填都可以在這裡補上或修改。" : "先記錄一下，再開始今天的訓練。之後在「今天」頁的「身體狀態」可以隨時修改。"}</p>
      <ReadinessForm onSaved={() => setDone(true)} />
      <PainReportCard />
      {done ? (
        <Btn onClick={() => router.push("/student")} className="w-full py-3">{edit ? "回到今天的課表" : "開始今天的課表"}</Btn>
      ) : (
        <Card className="text-center">
          <Link href="/student" className="text-sm text-muted underline-offset-2 hover:underline">{edit ? "回到課表" : "先跳過，直接看課表"}</Link>
        </Card>
      )}
    </div>
  );
}
