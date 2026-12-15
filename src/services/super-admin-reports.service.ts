import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type {
    ActivityLogRecord,
    ActivitySummary,
    AnalyticsDashboardMetrics,
    LearningProgressMetrics,
    SuperAdminReportData,
} from "@/types/report";

interface ApiResponse<T> {
    success: boolean;
    data: T;
    meta?: {
        total?: number;
    };
}

function requireResponseData<T>(response: ApiResponse<T>, endpoint: string): T {
    if (!response?.success || response.data === undefined || response.data === null) {
        throw new Error(`The ${endpoint} endpoint returned no report data.`);
    }
    return response.data;
}

export async function getSuperAdminReportData(): Promise<SuperAdminReportData> {
    const [dashboardResponse, activitySummaryResponse, learningProgressResponse, activityLogsResponse] =
        await Promise.all([
            apiClient.get<ApiResponse<AnalyticsDashboardMetrics>>(ENDPOINTS.ANALYTICS.DASHBOARD),
            apiClient.get<ApiResponse<ActivitySummary>>(ENDPOINTS.ANALYTICS.ACTIVITY_SUMMARY),
            apiClient.get<ApiResponse<LearningProgressMetrics>>(ENDPOINTS.ANALYTICS.LEARNING_PROGRESS),
            apiClient.get<ApiResponse<ActivityLogRecord[]>>(ENDPOINTS.ACTIVITY_LOGS.BASE, {
                params: { page: 1, limit: 10 },
            }),
        ]);

    const activityLogs = requireResponseData(activityLogsResponse, "activity logs");
    const activityLogTotal = activityLogsResponse.meta?.total;
    if (!Array.isArray(activityLogs) || typeof activityLogTotal !== "number" || !Number.isInteger(activityLogTotal)) {
        throw new Error("The activity logs endpoint returned an invalid paginated response.");
    }

    return {
        dashboard: requireResponseData(dashboardResponse, "analytics dashboard"),
        activitySummary: requireResponseData(activitySummaryResponse, "activity summary"),
        learningProgress: requireResponseData(learningProgressResponse, "learning progress"),
        activityLogs,
        activityLogTotal,
        refreshedAt: new Date().toISOString(),
    };
}

export async function getActivityLogById(id: number): Promise<ActivityLogRecord> {
    const response = await apiClient.get<ApiResponse<ActivityLogRecord>>(
        ENDPOINTS.ACTIVITY_LOGS.DETAIL(id)
    );
    return requireResponseData(response, "activity log detail");
}
