export const ENDPOINTS = {
  AUTH: {
    LOGIN: "/auth/login",
    FORGOT_PASSWORD: "/auth/forgot-password",
    SET_PASSWORD: "/auth/set-password",
  },
  CYCLES: {
    BASE: "/api/v1/mentorship-cycles",
    DETAIL: (id: string | number) => `/api/v1/mentorship-cycles/${id}`,
    STATUS: (id: string | number) => `/api/v1/mentorship-cycles/${id}/status`,
    FACILITIES: (cycleId: string | number) => `/api/v1/mentorship-cycles/${cycleId}/facilities`,
    FACILITY_DETAIL: (cycleId: string | number, facilityId: string | number) =>
      `/api/v1/mentorship-cycles/${cycleId}/facilities/${facilityId}`,
    THEMATIC_AREAS: (cycleId: string | number) => `/api/v1/mentorship-cycles/${cycleId}/thematic-areas`,
    THEMATIC_AREA_DETAIL: (cycleId: string | number, areaId: string | number) =>
      `/api/v1/mentorship-cycles/${cycleId}/thematic-areas/${areaId}`,
  },
  FACILITIES: {
    BASE: "/api/v1/facilities",
    DETAIL: (id: string | number) => `/api/v1/facilities/${id}`,
  },
  THEMATIC_AREAS: {
    BASE: "/api/v1/thematic-areas",
    DETAIL: (id: string | number) => `/api/v1/thematic-areas/${id}`,
  },
  ASSESSMENTS: {
    BASE: "/api/v1/assessments",
    DETAIL: (id: string | number) => `/api/v1/assessments/${id}`,
    FINALIZE: (id: string | number) => `/api/v1/assessments/${id}/finalize`,
    REVIEW: (id: string | number) => `/api/v1/assessments/${id}/review`,
    CRITERIA_SCORES: (id: string | number) => `/api/v1/assessments/${id}/criteria-scores`,
    THEORY_SCORE: (id: string | number) => `/api/v1/assessments/${id}/theory-score`,
    CHECKLIST_ITEMS: (id: string | number) => `/api/v1/assessments/${id}/checklist-items`,
    EVIDENCE: (id: string | number) => `/api/v1/assessments/${id}/evidence`,
    PRACTICAL_RESULT: (id: string | number) => `/api/v1/assessments/${id}/practical-result`,
    SYNC_THEORY: (id: string | number) => `/api/v1/assessments/${id}/sync-theory`,
    PRE_TEST_SCORES: (id: string | number) => `/api/v1/assessments/${id}/pre-test-scores`,
    POST_TEST_SCORE: (id: string | number) => `/api/v1/assessments/${id}/post-test-score`,
    SYNC_CRITERIA: (id: string | number) => `/api/v1/assessments/${id}/sync-criteria`,
    PRACTICAL_CHECKLIST: (id: string | number) => `/api/v1/assessments/${id}/practical-checklist`,
    PRACTICAL_EVALUATION: (id: string | number) => `/api/v1/assessments/${id}/practical-evaluation`,
    PRACTICAL_RESULT_DETAIL: (id: string | number, resultId: string | number) =>
      `/api/v1/assessments/${id}/practical-results/${resultId}`,
    CERTIFICATE_ELIGIBILITY: (id: string | number) => `/api/v1/assessments/${id}/certificate-eligibility`,
    PASSING_RULES: "/api/v1/assessment-passing-rules",
    PASSING_RULE: (id: string | number) => `/api/v1/assessment-passing-rules/${id}`,
  },
  PRACTICAL_CHECKLISTS: {
    BASE: "/api/v1/practical-checklists",
    DETAIL: (id: string | number) => `/api/v1/practical-checklists/${id}`,
    PUBLISH: (id: string | number) => `/api/v1/practical-checklists/${id}/publish`,
    ARCHIVE: (id: string | number) => `/api/v1/practical-checklists/${id}/archive`,
  },
  EXAMS: {
    BASE: "/api/v1/exams",
    DETAIL: (examId: string | number) => `/api/v1/exams/${examId}`,
    AVAILABLE: "/api/v1/exams/available",
    QUESTIONS: "/api/v1/exams/questions",
    PUBLISH: (examId: string | number) => `/api/v1/exams/${examId}/publish`,
    AUTHORIZE: (examId: string | number) => `/api/v1/exams/${examId}/authorize`,
    IMPORT: "/api/v1/exams/import",
    ANSWER_KEY: (examId: string | number, stage: "PRE_TEST" | "POST_TEST") =>
      `/api/v1/exams/${examId}/${stage}/answer-key`,
    SUBMIT: (examId: string | number) => `/api/v1/exams/${examId}/submit`,
    MY_RESULTS: (examId: string | number) => `/api/v1/exams/${examId}/my-results`,
    POST_TEST_REVIEW: (examId: string | number) => `/api/v1/exams/${examId}/POST_TEST/review`,
    QUESTION_SET_DURATION: (examId: string | number, questionSetId: string | number) =>
      `/api/v1/exams/${examId}/question-sets/${questionSetId}/duration`,
    ATTEMPTS: (examId: string | number) => `/api/v1/exams/${examId}/attempts`,
    ATTEMPT_DETAIL: (examId: string | number, attemptId: string | number) =>
      `/api/v1/exams/${examId}/attempts/${attemptId}`,
    ATTEMPT_ANSWER: (
      examId: string | number,
      attemptId: string | number,
      questionId: string | number
    ) => `/api/v1/exams/${examId}/attempts/${attemptId}/answers/${questionId}`,
    ATTEMPT_STATUS: (examId: string | number, attemptId: string | number) =>
      `/api/v1/exams/${examId}/attempts/${attemptId}/status`,
    ATTEMPT_SUBMIT: (examId: string | number, attemptId: string | number) =>
      `/api/v1/exams/${examId}/attempts/${attemptId}/submit`,
    POST_TEST_ACCESS: (examId: string | number, menteeId: string | number) =>
      `/api/v1/exams/${examId}/mentees/${menteeId}/post-test-access`,
    GRANT_POST_TEST_ACCESS: (examId: string | number, menteeId: string | number) =>
      `/api/v1/exams/${examId}/mentees/${menteeId}/grant-post-test-access`,
  },
  PROGRESS: {
    SUMMARY: "/api/v1/progress/summary",
    MENTEE_COMPETENCIES: (menteeId: string | number) =>
      `/api/v1/progress/mentees/${menteeId}/competencies`,
  },
  CERTIFICATES: {
    BASE: "/api/v1/certificates",
    DETAIL: (id: string | number) => `/api/v1/certificates/${id}`,
    ELIGIBILITY: (
      menteeId: string | number,
      cycleId: string | number,
      thematicAreaId: string | number
    ) =>
      `/api/v1/certificates/eligibility/${menteeId}/${cycleId}/${thematicAreaId}`,
  },
  MESSAGES: {
    CONVERSATIONS: "/api/v1/messages/conversations",
    CONVERSATION_DETAIL: (id: string | number) => `/api/v1/messages/conversations/${id}`,
    MESSAGES: (id: string | number) => `/api/v1/messages/conversations/${id}/messages`,
    MESSAGE_DETAIL: (id: string | number, messageId: string | number) =>
      `/api/v1/messages/conversations/${id}/messages/${messageId}`,
    READ: (id: string | number) => `/api/v1/messages/conversations/${id}/read`,
    CONTACTS: "/api/v1/messages/contacts",
  },
  NOTIFICATIONS: {
    BASE: "/api/v1/notifications",
    UNREAD_COUNT: "/api/v1/notifications/unread-count",
    READ_ALL: "/api/v1/notifications/read-all",
    READ: (id: string | number) => `/api/v1/notifications/${id}/read`,
    DETAIL: (id: string | number) => `/api/v1/notifications/${id}`,
  },
  RESOURCES: {
    BASE: "/api/v1/resources",
    DETAIL: (id: string | number) => `/api/v1/resources/${id}`,
    CONTENT: (id: string | number) => `/api/v1/resources/${id}/content`,
    ASSIGN_MENTEE: (resourceId: string | number, menteeId: string | number) =>
      `/api/v1/resources/${resourceId}/mentees/${menteeId}`,
    REVOKE_MENTEE: (resourceId: string | number, menteeId: string | number) =>
      `/api/v1/resources/${resourceId}/mentees/${menteeId}`,
    GRANT_MENTOR: (id: string | number) => `/api/v1/resources/${id}`,
  },
  AI_ASSISTANT: {
    STATUS: "/api/v1/ai/status",
    CONVERSATIONS: "/api/v1/ai/conversations",
    MESSAGES: (id: string | number) => `/api/v1/ai/conversations/${id}/messages`,
  },
  HIERARCHICAL_RESOURCES: {
    BASE: "/api/v1/resources",
    DETAIL: (id: string | number) => `/api/v1/resources/${id}`,
    GRANT_FACILITIES: (id: string | number) => `/api/v1/resources/${id}`,
    GRANT_MENTOR: (id: string | number) => `/api/v1/resources/${id}`,
    ASSIGN_MENTEE: (id: string | number) => `/api/v1/resources/${id}`,
    CONTENT: (id: string | number) => `/api/v1/resources/${id}/content`,
  },
  UPLOADS: {
    BASE: "/api/v1/uploads",
    DETAIL: (id: string | number) => `/api/v1/uploads/${id}`,
    CONTENT: (id: string | number) => `/api/v1/uploads/${id}/content`,
  },
  SESSIONS: {
    BASE: "/api/v1/sessions",
    DETAIL: (id: string | number) => `/api/v1/sessions/${id}`,
    AVAILABLE_TIMES: "/api/v1/sessions/available-times",
    STATUS: (id: string | number) => `/api/v1/sessions/${id}/status`,
    NOTES: (id: string | number) => `/api/v1/sessions/${id}/notes`,
    JOIN_TOKEN: (id: string | number) => `/api/v1/sessions/${id}/join-token`,
    PARTICIPANT_JOIN: (id: string | number) => `/api/v1/sessions/${id}/participant-join`,
  },
  ANALYTICS: {
    DASHBOARD: "/api/v1/analytics/dashboard",
  },
  REPORTS: {
    ADMIN: {
      OUTCOME_SUMMARY: "/api/v1/reports/admin/outcome-summary",
      LEARNING_OUTCOMES: "/api/v1/reports/admin/learning-outcomes",
      TRENDS: "/api/v1/reports/admin/trends",
      THEORY_VS_PRACTICAL: "/api/v1/reports/admin/theory-vs-practical",
      FUNNEL: "/api/v1/reports/admin/funnel",
      ASSESSMENT_FAILURES: "/api/v1/reports/admin/assessment-failures",
      OSCE_FAILURES: "/api/v1/reports/admin/osce-failures",
      FACILITY_COMPARISON: "/api/v1/reports/admin/facility-comparison",
      CERTIFICATION_LEDGER: "/api/v1/reports/admin/certification-ledger",
      EXPORT: "/api/v1/reports/admin/export",
    },
    FACILITY: {
      OUTCOME_SUMMARY: "/api/v1/reports/facility/outcome-summary",
      LIFT_TRENDS: "/api/v1/reports/facility/lift-trends",
      TRENDS: "/api/v1/reports/facility/trends",
      FUNNEL: "/api/v1/reports/facility/funnel",
      SESSION_ATTENDANCE: "/api/v1/reports/facility/session-attendance",
      SESSION_ATTENDANCE_LOG: "/api/v1/reports/facility/session-attendance-log",
      MENTOR_PERFORMANCE: "/api/v1/reports/facility/mentor-performance",
      COMPLETION_LEDGER: "/api/v1/reports/facility/completion-ledger",
      DEPARTMENT_ROLLUP: "/api/v1/reports/facility/department-rollup",
      EXPORT: "/api/v1/reports/facility/export",
    },
  },
  ACTIVITY_LOGS: {
    BASE: "/api/v1/activity-logs",
    DETAIL: (id: string | number) => `/api/v1/activity-logs/${id}`,
  },
  ASSIGNMENTS: {
    BASE: "/api/v1/assignments",
    DETAIL: (id: string | number) => `/api/v1/assignments/${id}`,
    STATUS: (id: string | number) => `/api/v1/assignments/${id}/status`,
    UNASSIGN: (id: string | number) => `/api/v1/assignments/${id}/unassign`,
    MATCHING: "/api/v1/assignments/matching",
    MENTOR_ASSIGNMENTS: (mentorId: string | number) => `/api/v1/assignments/mentors/${mentorId}/assignments`,
    MENTEE_ASSIGNMENTS: (menteeId: string | number) => `/api/v1/assignments/mentees/${menteeId}/assignments`,
  },
  LEARNING: {
    BASE: "/api/v1/learning/modules",
    DETAIL: (id: string | number) => `/api/v1/learning/modules/${id}`,
    CONTENTS: (moduleId: string | number) => `/api/v1/learning/modules/${moduleId}/contents`,
    CONTENT_DETAIL: (moduleId: string | number, contentId: string | number) =>
      `/api/v1/learning/modules/${moduleId}/contents/${contentId}`,
    // Mentee module and resource endpoints
    MY_MODULES: "/api/v1/learning/my/modules",
    MY_MODULE_DETAIL: (moduleId: string | number) => `/api/v1/learning/my/modules/${moduleId}`,
    MY_MODULE_PROGRESS: (moduleId: string | number) => `/api/v1/learning/my/modules/${moduleId}/progress`,
    MY_MODULE_RESOURCES_PROGRESS: (moduleId: string | number) =>
      `/api/v1/learning/my/modules/${moduleId}/resources/progress`,
    MY_MODULE_CONFIRM_COMPLETION: (moduleId: string | number) =>
      `/api/v1/learning/my/modules/${moduleId}/confirm-completion`,
    RESOURCES_BY_MODULE: (moduleId: string | number) => `/api/v1/resources?module_id=${moduleId}`,
    MODULE_MENTEE_ACCESS: (moduleId: string | number, menteeId: string | number) =>
      `/api/v1/learning/modules/${moduleId}/mentees/${menteeId}/access`,
    RESOURCE_ASSIGNMENT: (moduleId: string | number, resourceId: string | number) =>
      `/api/v1/learning/modules/${moduleId}/resources/${resourceId}/assignments`,
    REVOKE_RESOURCE_ASSIGNMENT: (assignmentId: string | number) =>
      `/api/v1/learning/resource-assignments/${assignmentId}/revoke`,
    MENTEE_MODULES: (menteeId: string | number) => `/api/v1/learning/mentees/${menteeId}/modules`,
    MENTEE_RESOURCES: (menteeId: string | number) => `/api/v1/learning/mentees/${menteeId}/resources`,
    MY_RESOURCES: "/api/v1/learning/my/resources",
    MY_RESOURCE_DETAIL: (resourceId: string | number) => `/api/v1/learning/my/resources/${resourceId}`,
    MY_RESOURCE_CONTENT: (resourceId: string | number) => `/api/v1/learning/my/resources/${resourceId}/content`,
    MY_RESOURCE_COMPLETE: (resourceId: string | number) => `/api/v1/learning/my/resources/${resourceId}/complete`,
  },
} as const;
