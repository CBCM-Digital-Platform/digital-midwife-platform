export interface ModuleResourceProgressItem {
  id: number;
  title: string;
  completed: boolean;
  completedAt: string | null;
}

export interface CompetencyBreakdownItem {
  thematic_area_id: number | null;
  thematicAreaName?: string | null;
  score: number;
  competency_level: string | null;
  recorded_at: string;
}

export interface MenteeTrendPoint {
  thematic_area_id: number | null;
  thematicAreaName?: string | null;
  date: string;
  score: number;
  competency_level: string | null;
}

export interface MenteeModuleProgressDetail {
  moduleId: number;
  cycleId: number | null;
  cycleName?: string | null;
  thematicAreaId: number;
  thematicAreaName: string;
  title: string;
  status: string;
  completed: boolean;
  completionPercentage: number;
  completedResources: number;
  totalResources: number;
  incompleteResources: number;
  startedAt: string | null;
  completedAt: string | null;
  lastAccessedAt: string | null;
  resources: ModuleResourceProgressItem[];
}

export interface MenteeCourseProgressSummary {
  thematicAreaId: number;
  thematicAreaName: string;
  cycleId: number | null;
  stage: 1 | 2 | 3 | 4;
  preTestScore: number | null;
  postTestScore: number | null;
  practicalScore: number | null;
  modulesCompleted: number;
  totalModules: number;
  resourcesCompleted: number;
  totalResources: number;
  completionPercentage: number;
  modules: MenteeModuleProgressDetail[];
}

export interface ProgressFilterOption {
  id: number;
  name: string;
  facility_id?: number | null;
}

export interface ProgressPageData {
  role: string;
  isAdminScope: boolean;
  menteeId: number | null;
  menteeName: string | null;
  courseProgress: MenteeCourseProgressSummary[];
  modules: MenteeModuleProgressDetail[];
  competencies: CompetencyBreakdownItem[];
  trendPoints: MenteeTrendPoint[];
  menteeOptions: ProgressFilterOption[];
  thematicAreaOptions: ProgressFilterOption[];
  error: string | null;
}
