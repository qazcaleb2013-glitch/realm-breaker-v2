"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { Btn, Card, Skeleton } from "@/components/shell";
import { ReadinessForm } from "@/components/readiness-form";
import { PainReportCard } from "@/components/pain-panel";

/** 學員選填的身體狀態（晨檢）頁面，不強制攔截登入，缺漏資料一律顯示未記錄。 */
export default function CheckInPage() {
  return <Suspense fallback={<Skeleton />}><CheckIn /></Suspense>;
}

function CheckIn() {
  const router = useRouter();
  const [done, setDone] = useState(false);

  return (
    <div className="space-y-4 pb-6">
      <h1 className="pt-2 text-xl font-bold">身體狀態（選填）</h1>
      <p className="text-sm text-muted">睡眠、體重、HRV 與主觀感受皆為選填，未填寫時顯示未記錄，可隨時補充或修改。</p>
      <ReadinessForm onSaved={() => setDone(true)} />
      <PainReportCard />
      {done ? (
        <Btn onClick={() => router.push("/student")} className="w-full py-3">回到課表</Btn>
      ) : (
        <Card className="text-center">
          <Link href="/student" className="text-sm text-muted underline-offset-2 hover:underline">回到課表</Link>
        </Card>
      )}
    </div>
  );
}
