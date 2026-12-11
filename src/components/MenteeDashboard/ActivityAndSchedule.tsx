import Link from "next/link";
import {
  Activity,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  MenteeActivityItem,
  MenteeScheduleItem,
} from "@/types/mentee-dashboard";

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ActivityIcon({ kind }: { kind: MenteeActivityItem["kind"] }) {
  switch (kind) {
    case "resource":
      return <FileText className="h-4 w-4 text-emerald-700" />;
    case "module":
      return <BookOpen className="h-4 w-4 text-[#194611]" />;
    case "assessment":
      return <Award className="h-4 w-4 text-amber-700" />;
    case "session":
      return <CalendarClock className="h-4 w-4 text-blue-700" />;
    default:
      return <CheckCircle2 className="h-4 w-4 text-gray-600" />;
  }
}

export function ActivityAndSchedule({
  recentActivities,
  upcomingSessions,
}: {
  recentActivities: MenteeActivityItem[];
  upcomingSessions: MenteeScheduleItem[];
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Recent Activities */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-[#194611]">
              <Activity className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-gray-900">Recent Activities</h3>
              <p className="text-[11px] text-gray-500">
                Your latest module, resource, and assessment actions
              </p>
            </div>
          </div>
          <Link
            href="/progress"
            className="text-xs font-semibold text-[#194611] hover:underline"
          >
            View Progress
          </Link>
        </div>

        {recentActivities.length === 0 ? (
          <div className="py-8 text-center text-xs text-gray-500">
            No recent learning activities recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {recentActivities.map((item) => {
              const content = (
                <div className="flex items-start justify-between gap-3 py-2.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-50 border border-gray-100">
                      <ActivityIcon kind={item.kind} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-gray-900">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-gray-500 capitalize">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] text-gray-400">
                    {formatTimestamp(item.timestamp)}
                  </span>
                </div>
              );

              return item.href ? (
                <Link
                  key={item.id}
                  href={item.href}
                  className="block rounded-lg px-2 -mx-2 hover:bg-gray-50 transition"
                >
                  {content}
                </Link>
              ) : (
                <div key={item.id}>{content}</div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upcoming Schedule */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-800">
              <CalendarClock className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-gray-900">Upcoming Schedule</h3>
              <p className="text-[11px] text-gray-500">
                Scheduled mentoring &amp; practical evaluation sessions
              </p>
            </div>
          </div>
          <Link
            href="/mentee/sessions"
            className="text-xs font-semibold text-[#194611] hover:underline"
          >
            All Sessions →
          </Link>
        </div>

        {upcomingSessions.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-xs text-gray-500">
              No upcoming mentorship or assessment sessions scheduled.
            </p>
            <Link
              href="/mentee/sessions"
              className="inline-block text-xs font-semibold text-[#194611] hover:underline"
            >
              Open Sessions Calendar
            </Link>
          </div>
        ) : (
          <div className="space-y-2.5">
            {upcomingSessions.slice(0, 5).map((session) => (
              <Link
                key={session.id}
                href="/mentee/sessions"
                className={cn(
                  "block rounded-xl border p-3.5 transition hover:border-[#194611]/40",
                  session.isActiveNow
                    ? "border-emerald-300 bg-emerald-50/50"
                    : "border-gray-200 bg-gray-50/40"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className="text-[10px] font-semibold bg-white text-gray-700"
                      >
                        {session.mode === "virtual" ? (
                          <span className="inline-flex items-center gap-1">
                            <Video className="h-3 w-3 text-[#194611]" /> Virtual
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-[#194611]" />{" "}
                            {session.mode === "hybrid" ? "Hybrid" : "In-Person"}
                          </span>
                        )}
                      </Badge>
                      {session.isActiveNow && (
                        <Badge className="bg-[#194611] text-white text-[10px]">
                          Live Now
                        </Badge>
                      )}
                    </div>
                    <p className="truncate text-xs font-bold text-gray-900">
                      {session.title}
                    </p>
                    <p className="truncate text-[11px] text-gray-500">
                      Mentor: {session.mentorName}
                      {session.clinicalSetting ? ` • ${session.clinicalSetting}` : ""}
                    </p>
                  </div>

                  <div className="shrink-0 text-right text-[11px] text-gray-600">
                    <p className="font-semibold text-gray-800">
                      {formatTimestamp(session.scheduledAt)}
                    </p>
                    <p className="inline-flex items-center gap-1 text-gray-500 mt-0.5">
                      <Clock className="h-3 w-3" />
                      {session.durationMinutes} min
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
