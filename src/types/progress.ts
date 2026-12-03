export interface KnowledgeSnapshot {
  id: number;
  mentee_id: number;
  facility_id: number;
  cycle_id: number;
  thematic_area_id: number | null;
  score: number;
  competency_level: string | null;
  triggered_by: number | null;
  recorded_at: string;
  thematicAreaName?: string | null;
  cycleName?: string | null;
  facilityName?: string | null;
}

export interface CompetencyBreakdownItem {
  thematic_area_id: number | null;
  thematicAreaName?: string | null;
  score: number;
  competency_level: string | null;
  recorded_at: string;
}

export interface MenteeCompetencyBreakdown {
  mentee_id: number;
  latest_competencies: CompetencyBreakdownItem[];
}

export interface MenteeTrendPoint {
  thematic_area_id: number | null;
  thematicAreaName?: string | null;
  date: string;
  score: number;
  competency_level: string | null;
}

export interface MenteeProgressTrends {
  mentee_id: number;
  trends: MenteeTrendPoint[];
  total_snapshots: number;
}

export interface AggregateTrendPoint {
  date: string;
  average_score: number;
  snapshot_count: number;
}

export interface ProgressTrends {
  trends: AggregateTrendPoint[];
  total_snapshots: number;
  date_range: {
    start: string | null;
    end: string | null;
  };
}

export interface ProgressSummary {
  total_snapshots: number;
  average_score: number;
  competency_distribution: Record<string, number>;
}

export interface PaginatedSnapshots {
  items: KnowledgeSnapshot[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreateKnowledgeSnapshotInput {
  mentee_id: number;
  facility_id: number;
  cycle_id: number;
  thematic_area_id?: number;
  score: number;
  competency_level?: string;
}

export interface ProgressLookupMaps {
  thematicAreas: Record<string, string>;
  cycles: Record<string, string>;
  facilities: Record<string, string>;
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
  snapshots: KnowledgeSnapshot[];
  competencies: CompetencyBreakdownItem[];
  menteeTrends: MenteeProgressTrends | null;
  summary: ProgressSummary | null;
  aggregateTrends: ProgressTrends | null;
  paginatedSnapshots: PaginatedSnapshots | null;
  lookups: ProgressLookupMaps;
  menteeOptions: ProgressFilterOption[];
  cycleOptions: ProgressFilterOption[];
  facilityOptions: ProgressFilterOption[];
  thematicAreaOptions: ProgressFilterOption[];
  error: string | null;
}
