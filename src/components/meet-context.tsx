import Link from "next/link";

export function MeetContext({
  meets,
}: {
  meets: { date: string; name: string; daysLeft: number }[];
}) {
  const upcoming = meets.filter((meet) => meet.daysLeft >= 0).slice(0, 2);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {upcoming.map((meet) => (
        <span key={`${meet.date}-${meet.name}`} className="rounded-full bg-white/[0.06] px-2.5 py-1 text-xs">
          {meet.name} · {meet.daysLeft === 0 ? "今天比賽" : `還有 ${meet.daysLeft} 天`}
        </span>
      ))}
      <Link href="/student/calendar" className="text-sm font-medium text-brand">
        賽事行事曆
      </Link>
    </div>
  );
}
