export type ChapterStatus = "COMPLETED" | "ACTIVE" | "NEXT" | "LOCKED";
export type ModuleStatus = "PASSED" | "IN_PROGRESS" | "AVAILABLE" | "LOCKED";
export type LessonStatus = "COMPLETED" | "CURRENT" | "PENDING";

export interface Lesson {
  id: string;
  title: string;
  status: LessonStatus;
  detail?: string;
  progressPct?: number;
  minutesLeft?: number;
  note?: string;
}

export interface CurriculumModule {
  id: string;
  number: number;
  title: string;
  href?: string;
  kind?: string;
  status: ModuleStatus;
  lessonsDone: number;
  lessonsTotal: number;
  lockedNote?: string;
  lessons?: Lesson[];
  estimatedDurationMinutes?: number;
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  status: ChapterStatus;
  modules: CurriculumModule[];
}

import type { MenteeCourseFlowContext } from "@/services/mentee-module-flow.service";

export interface CurriculumSummary {
  lessonsDone: number;
  lessonsTotal: number;
  progressPct: number;
  chaptersDone: number;
  chaptersActive: number;
  chaptersTotal: number;
  modulesPassed: number;
  modulesTotal: number;
}

export interface ResumeTarget {
  chapterNumber: number;
  chapterTitle: string;
  chaptersTotal: number;
  moduleId: string;
  moduleNumber: number;
  moduleTitle: string;
  href: string;
  lessonNumber: number;
  lessonTitle: string;
  lessonsDone: number;
  lessonsTotal: number;
  progressPct: number;
  minutesLeft: number;
  verificationPending: boolean;
  currentStage?: "PRE_EXAM" | "RESOURCE" | "POST_EXAM" | "PRACTICAL" | "COMPLETED";
  stepLabel?: string;
  headline?: string;
  ctaLabel?: string;
}

export interface AssignedMentor {
  id: string;
  name: string;
  role?: string;
}

export interface Handbook {
  title: string;
  details: string;
  href: string;
  offlineCached: boolean;
}

export interface MenteeActivityItem {
  id: string;
  title: string;
  subtitle: string;
  timestamp: string;
  kind: "resource" | "module" | "assessment" | "session" | "system";
  href?: string;
}

export interface MenteeScheduleItem {
  id: string;
  title: string;
  mentorName: string;
  mode: "virtual" | "in_person" | "hybrid";
  scheduledAt: string;
  durationMinutes: number;
  clinicalSetting?: string;
  status: string;
  isActiveNow: boolean;
}

export interface MenteeDashboardData {
  chapters: Chapter[];
  summary: CurriculumSummary;
  resume: ResumeTarget | null;
  modulePassRate: number;
  assessmentsPassed: number;
  assessmentsTotal: number;
  upcomingSessionsCount: number;
  completedSessionsCount: number;
  mentors: AssignedMentor[];
  mentorLoadError?: string;
  handbook: Handbook | null;
  recentActivities: MenteeActivityItem[];
  upcomingSessions: MenteeScheduleItem[];
  courseFlows?: Record<string, MenteeCourseFlowContext>;
}
