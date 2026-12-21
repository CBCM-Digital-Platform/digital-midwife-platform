import { apiClient, ApiError } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { getMyMentees } from "@/services/my-mentees.service";
import type {
    AssessmentChecklistItem,
    AssessmentCriterionScore,
    AssessmentEvidence,
    AssessmentPassingRule,
    AssessmentTypeOption,
    AssessmentStatus,
    MentorAssessment,
    NewAssessmentInput,
} from "@/types/mentor-assessment";

export const ASSESSMENT_STORAGE_KEY = "cbcm_mentor_assessments_store";

// Memory cache for SSR and in-process synchronization
let MEMORY_STORE: MentorAssessment[] = [];

type ApiRecord = Record<string, unknown>;

function asRecord(value: unknown): ApiRecord {
    return value !== null && typeof value === "object" ? value as ApiRecord : {};
}

function getApiList(value: unknown, keys: string[] = []): ApiRecord[] {
    const collectionKeys = [
        "items",
        "assessments",
        "cycles",
        "thematic_areas",
        "thematicAreas",
        "results",
        ...keys,
    ];
    let payload: unknown = value;
    for (let depth = 0; depth < 5; depth += 1) {
        if (Array.isArray(payload)) return payload.map(asRecord);
        const record = asRecord(payload);
        for (const key of collectionKeys) {
            if (Array.isArray(record[key])) {
                return (record[key] as unknown[]).map(asRecord);
            }
        }
        const nested = record.data ?? record.result ?? record.payload;
        if (nested === undefined || nested === payload) break;
        payload = nested;
    }
    throw new Error("The assessments API returned an unexpected list response.");
}

function unwrap(value: unknown): unknown {
    let payload = value;
    for (let depth = 0; depth < 4; depth += 1) {
        const record = asRecord(payload);
        const nested = record.data ?? record.result ?? record.payload;
        if (nested === undefined || nested === payload) return payload;
        payload = nested;
    }
    return payload;
}

function optionalNumber(value: unknown): number | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
}

function optionalId(value: unknown): string | number | undefined {
    return typeof value === "string" || typeof value === "number" ? value : undefined;
}

export function getStoredAssessments(): MentorAssessment[] {
    if (typeof window === "undefined") {
        return MEMORY_STORE;
    }
    try {
        const raw = localStorage.getItem(ASSESSMENT_STORAGE_KEY);
        if (!raw) return MEMORY_STORE;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            const ids = new Set(parsed.map((a: MentorAssessment) => a.id));
            const merged = [...parsed];
            for (const item of MEMORY_STORE) {
                if (!ids.has(item.id)) {
                    merged.push(item);
                }
            }
            return merged;
        }
    } catch (e) {
        console.warn("Could not read assessments from localStorage:", e);
    }
    return MEMORY_STORE;
}

export function saveStoredAssessments(items: MentorAssessment[]): void {
    MEMORY_STORE = items;
    if (typeof window !== "undefined") {
        try {
            localStorage.setItem(ASSESSMENT_STORAGE_KEY, JSON.stringify(items));
            window.dispatchEvent(new CustomEvent("cbcm-assessments-updated", { detail: items }));
        } catch (e) {
            console.warn("Could not write assessments to localStorage:", e);
        }
    }
}

export async function getAssessmentTypes(): Promise<AssessmentTypeOption[]> {
    const response = await apiClient.get<unknown>("/api/v1/thematic-areas", {
        params: { page: 1, limit: 100 },
    });
    return getApiList(response, ["thematic_areas"])
        .filter((area) => String(area.status ?? "active").toLowerCase() === "active")
        .map((area) => ({
            id: String(area.id ?? ""),
            name: String(area.name ?? ""),
        }))
        .filter((area) => area.id && area.name);
}

function mapBackendStatus(rawStatus?: string): AssessmentStatus {
    const s = String(rawStatus || "").toLowerCase();
    if (s === "finalized") return "FINALIZED";
    if (s === "reviewed") return "REVIEWED";
    if (s === "in_review") return "IN_REVIEW";
    if (s === "needs_review") return "NEEDS_REVIEW";
    if (s === "draft") return "DRAFT";
    if (s === "pass") return "PASS";
    return "PENDING";
}

/**
 * Normalizes backend assessment payload to frontend MentorAssessment model.
 */
export function normalizeAssessment(value: unknown): MentorAssessment {
    const raw = asRecord(value);
    const mentee = asRecord(raw.mentee);
    const mentor = asRecord(raw.mentor);
    const thematicArea = asRecord(raw.thematic_area ?? raw.thematicArea);
    const id = String(raw.id ?? raw._id ?? "");
    if (!id) throw new Error("The assessments API returned an assessment without an ID.");

    const menteeId = String(raw.mentee_id ?? raw.menteeId ?? mentee.id ?? "");
    const createdAt = String(raw.created_at ?? raw.createdAt ?? "");
    const parsedDate = createdAt ? new Date(createdAt) : null;
    const date = parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString().slice(0, 10)
        : String(raw.date ?? "");
    const criteria = Array.isArray(raw.criteria_scores)
        ? raw.criteria_scores
        : Array.isArray(raw.criteriaScores)
        ? raw.criteriaScores
        : [];
    const checklist = Array.isArray(raw.checklist_items)
        ? raw.checklist_items
        : Array.isArray(raw.checklistItems)
        ? raw.checklistItems
        : [];
    const evidence = Array.isArray(raw.evidence) ? raw.evidence : [];

    const criteriaScores: AssessmentCriterionScore[] = criteria.map((item) => {
        const score = asRecord(item);
        return {
            id: optionalNumber(score.id),
            criterion: String(score.criterion ?? ""),
            score: optionalNumber(score.score) ?? 0,
        };
    });
    const checklistItems: AssessmentChecklistItem[] = checklist.map((item) => {
        const checklistItem = asRecord(item);
        return {
            id: optionalNumber(checklistItem.id),
            item: String(checklistItem.item ?? ""),
            checked: Boolean(checklistItem.checked),
        };
    });
    const normalizedEvidence: AssessmentEvidence[] = evidence.map((item) => {
        const evidenceItem = asRecord(item);
        const fileId = optionalNumber(evidenceItem.file_id ?? evidenceItem.fileId);
        return {
            id: optionalNumber(evidenceItem.id),
            title: String(evidenceItem.title ?? "Evidence"),
            file_id: fileId,
            fileId,
            url: typeof evidenceItem.url === "string" ? evidenceItem.url : undefined,
            created_at: typeof evidenceItem.created_at === "string" ? evidenceItem.created_at : undefined,
        };
    });

    const nestedFullName = [
        typeof mentee.first_name === "string" ? mentee.first_name.trim() : "",
        typeof mentee.last_name === "string" ? mentee.last_name.trim() : "",
    ]
        .filter(Boolean)
        .join(" ");
    const nestedCamelName = [
        typeof mentee.firstName === "string" ? mentee.firstName.trim() : "",
        typeof mentee.lastName === "string" ? mentee.lastName.trim() : "",
    ]
        .filter(Boolean)
        .join(" ");
    const resolvedMenteeName = String(
        raw.mentee_name ??
        raw.menteeName ??
        mentee.full_name ??
        mentee.fullName ??
        mentee.name ??
        (nestedFullName || nestedCamelName || (menteeId ? `Mentee #${menteeId}` : "Mentee"))
    ).trim();

    const mentorFullName = [
        typeof mentor.first_name === "string" ? mentor.first_name.trim() : "",
        typeof mentor.last_name === "string" ? mentor.last_name.trim() : "",
    ]
        .filter(Boolean)
        .join(" ");
    const resolvedMentorName = String(
        raw.mentor_name ??
        raw.mentorName ??
        mentor.full_name ??
        mentor.fullName ??
        mentor.name ??
        mentorFullName
    ).trim();

    const rawPracticalResults = Array.isArray(raw.practical_results)
        ? raw.practical_results.map(asRecord)
        : Array.isArray(raw.practicalResults)
        ? raw.practicalResults.map(asRecord)
        : [];
    const rawInstructions = typeof raw.instructions === "string" ? raw.instructions : "";
    const rawFeedback = typeof raw.feedback === "string" ? raw.feedback : "";
    const tagText = `${rawInstructions} ${rawFeedback}`;
    const taggedModuleIds = Array.from(
        tagText.matchAll(/\[Module\s*#(\d+)\]/gi)
    )
        .map((m) => Number(m[1]))
        .filter((n) => Number.isInteger(n) && n > 0);
    const taggedChecklistIds = Array.from(
        tagText.matchAll(/\[Checklist\s*#(\d+)\]/gi)
    )
        .map((m) => Number(m[1]))
        .filter((n) => Number.isInteger(n) && n > 0);

    const submittedPracticalRows = rawPracticalResults.filter((r) => {
        const rowStatus = String(r.status ?? "").trim().toLowerCase();
        return (
            Boolean(r.submitted_at ?? r.submittedAt) ||
            rowStatus === "submitted" ||
            rowStatus === "completed" ||
            optionalNumber(r.practical_percentage ?? r.practicalPercentage) !== undefined
        );
    });

    const evaluatedModuleIds = Array.from(
        new Set(
            submittedPracticalRows
                .map((r) => optionalNumber(r.module_id ?? r.moduleId ?? asRecord(r.module).id))
                .filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0)
        )
    );
    const evaluatedChecklistIds = Array.from(
        new Set(
            submittedPracticalRows
                .map((r) =>
                    optionalNumber(r.practical_checklist_id ?? r.practicalChecklistId ?? r.checklist_id)
                )
                .filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0)
        )
    );

    const scopedSubmittedRows =
        taggedModuleIds.length > 0 || taggedChecklistIds.length > 0
            ? submittedPracticalRows.filter((r) => {
                  const rModId = optionalNumber(r.module_id ?? r.moduleId ?? asRecord(r.module).id);
                  const rChkId = optionalNumber(
                      r.practical_checklist_id ?? r.practicalChecklistId ?? r.checklist_id
                  );
                  if (rModId && taggedModuleIds.includes(rModId)) return true;
                  if (rChkId && taggedChecklistIds.includes(rChkId)) return true;
                  return false;
              })
            : submittedPracticalRows;

    const effectivePracticalRows =
        taggedModuleIds.length > 0 || taggedChecklistIds.length > 0
            ? scopedSubmittedRows
            : submittedPracticalRows;

    const derivedPracticalPct = (() => {
        const directPct = optionalNumber(raw.practical_percentage ?? raw.practicalPercentage);
        if (directPct !== undefined) {
            return Math.round(directPct);
        }
        if (effectivePracticalRows.length === 1) {
            const singlePct = optionalNumber(
                effectivePracticalRows[0].practical_percentage ??
                    effectivePracticalRows[0].practicalPercentage
            );
            if (singlePct !== undefined) return Math.round(singlePct);
        }
        return null;
    })();

    const hasSubmittedPractical =
        effectivePracticalRows.length > 0 ||
        (derivedPracticalPct !== null && derivedPracticalPct !== undefined);

    return {
        id,
        menteeId,
        menteeName: resolvedMenteeName || (menteeId ? `Mentee #${menteeId}` : "Mentee"),
        mentorId: optionalId(raw.mentor_id ?? raw.mentorId ?? mentor.id),
        mentorName: resolvedMentorName || undefined,
        menteeTitle: String(
            mentee.highest_qualification ??
            mentee.training_status ??
            raw.mentee_title ??
            raw.menteeTitle ??
            "Resident Midwife"
        ),
        date,
        dueDate: typeof raw.due_date === "string" ? raw.due_date : undefined,
        type: String(thematicArea.name ?? raw.type ?? raw.title ?? "Assessment"),
        status: mapBackendStatus(String(raw.status ?? "")),
        scorePct: optionalNumber(raw.aggregate_score ?? raw.scorePct) ?? null,
        theoryScore: optionalNumber(raw.theory_score ?? raw.theoryScore) ?? null,
        preTestScore: optionalNumber(raw.pre_test_score ?? raw.preTestScore) ?? null,
        postTestScore: optionalNumber(raw.post_test_score ?? raw.postTestScore) ?? null,
        practicalScore: optionalNumber(raw.practical_score ?? raw.practicalScore) ?? null,
        practicalPercentage: derivedPracticalPct,
        hasSubmittedPractical,
        evaluatedModuleIds,
        evaluatedChecklistIds,
        instructions: rawInstructions,
        referenceLink: typeof raw.reference_link === "string" ? raw.reference_link : "",
        feedback: rawFeedback,
        attachmentNames: Array.isArray(raw.attachmentNames)
            ? raw.attachmentNames.filter((name): name is string => typeof name === "string")
            : normalizedEvidence.map((item) => item.title),
        createdAt: createdAt || undefined,
        facilityId: optionalId(raw.facility_id ?? raw.facilityId),
        facilityName: typeof asRecord(raw.facility).name === "string"
            ? String(asRecord(raw.facility).name)
            : undefined,
        cycleId: optionalId(raw.cycle_id ?? raw.cycleId),
        thematicAreaId: optionalId(raw.thematic_area_id ?? raw.thematicAreaId ?? thematicArea.id),
        thematicAreaName: typeof thematicArea.name === "string" ? thematicArea.name : undefined,
        criteriaScores,
        checklistItems,
        evidence: normalizedEvidence,
        prerequisitesMet:
            typeof (raw.prerequisites_met ?? raw.prerequisitesMet) === "boolean"
                ? Boolean(raw.prerequisites_met ?? raw.prerequisitesMet)
                : undefined,
    };
}

function isFallbackMenteeName(name: string): boolean {
    const trimmed = name.trim();
    return !trimmed || trimmed === "Mentee" || /^Mentee #\d+$/i.test(trimmed);
}

async function enrichAssessmentsWithMenteeNames(
    items: MentorAssessment[]
): Promise<MentorAssessment[]> {
    const needsEnrichment = items.some(
        (a) => a.menteeId && isFallbackMenteeName(a.menteeName)
    );
    if (!needsEnrichment) return items;

    const mentees = await getMyMentees().catch(() => []);
    const menteeMap = new Map(
        mentees.map((m) => [String(m.id), { name: m.name, title: m.title }])
    );

    const unresolvedIds = Array.from(
        new Set(
            items
                .filter(
                    (a) =>
                        a.menteeId &&
                        isFallbackMenteeName(a.menteeName) &&
                        !menteeMap.has(String(a.menteeId))
                )
                .map((a) => String(a.menteeId))
        )
    );

    if (unresolvedIds.length > 0) {
        const userOutcomes = await Promise.allSettled(
            unresolvedIds.map(async (uid) => {
                const userRes = await apiClient.get<unknown>(`/api/v1/users/${uid}`);
                const u = asRecord(unwrap(userRes));
                const fullName =
                    typeof u.full_name === "string" && u.full_name.trim()
                        ? u.full_name.trim()
                        : typeof u.name === "string" && u.name.trim()
                        ? u.name.trim()
                        : [
                              typeof u.first_name === "string" ? u.first_name.trim() : "",
                              typeof u.last_name === "string" ? u.last_name.trim() : "",
                          ]
                              .filter(Boolean)
                              .join(" ");
                const title =
                    typeof u.highest_qualification === "string"
                        ? u.highest_qualification
                        : typeof u.title === "string"
                        ? u.title
                        : "Resident Midwife";
                return fullName ? ([uid, { name: fullName, title }] as const) : null;
            })
        );
        for (const outcome of userOutcomes) {
            if (outcome.status === "fulfilled" && outcome.value) {
                menteeMap.set(outcome.value[0], outcome.value[1]);
            }
        }
    }

    return items.map((a) => {
        if (!isFallbackMenteeName(a.menteeName)) return a;
        const matched = menteeMap.get(String(a.menteeId));
        if (!matched?.name) return a;
        return {
            ...a,
            menteeName: matched.name,
            menteeTitle: matched.title || a.menteeTitle,
        };
    });
}

/**
 * True when an assessment is finalized/passed OR has a submitted practical evaluation
 * (either legacy practicalScore 1-5 or per-module practical_results / practical_percentage).
 */
export function isAssessmentEvaluatedOrSubmitted(a?: MentorAssessment | null): boolean {
    if (!a) return false;
    const hasPracticalScore =
        a.practicalScore !== null && a.practicalScore !== undefined && Number(a.practicalScore) > 0;
    const hasPracticalPct =
        a.practicalPercentage !== null && a.practicalPercentage !== undefined;
    const isFinalizedOrPassed = ["PASS", "FINALIZED", "REVIEWED"].includes(a.status);
    return Boolean(a.hasSubmittedPractical) || hasPracticalScore || hasPracticalPct || isFinalizedOrPassed;
}

/**
 * Returns all assessments, fetching from the backend API sorted newest-first with mentee names
 * and per-module practical submission state hydrated from GET /assessments/{id} when needed.
 */
export async function getAssessments(): Promise<MentorAssessment[]> {
    const res = await apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.BASE, {
        params: { limit: 100 },
    });
    const normalized = getApiList(res).map(normalizeAssessment);

    // Hydrate per-module practical_results from GET /assessments/{id} when the list endpoint
    // omitted practical results/percentage (including finalized/reviewed assessments).
    const needsPracticalHydration = normalized.filter(
        (a) =>
            !a.hasSubmittedPractical &&
            !(a.practicalScore !== null && a.practicalScore !== undefined && Number(a.practicalScore) > 0) &&
            !(a.practicalPercentage !== null && a.practicalPercentage !== undefined)
    );
    const hydratedById = new Map<string, MentorAssessment>();
    if (needsPracticalHydration.length > 0) {
        const detailOutcomes = await Promise.allSettled(
            needsPracticalHydration.map(async (item) => {
                const detailRes = await apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.DETAIL(item.id));
                const raw = asRecord(unwrap(detailRes));
                const detailAst = asRecord(raw.assessment ?? raw);
                if (detailAst.id === undefined) return null;
                return normalizeAssessment(detailAst);
            })
        );
        for (const outcome of detailOutcomes) {
            if (outcome.status === "fulfilled" && outcome.value) {
                hydratedById.set(outcome.value.id, outcome.value);
            }
        }
    }

    const merged = normalized.map((a) => {
        const d = hydratedById.get(a.id);
        if (!d) return a;
        return {
            ...a,
            status: d.status || a.status,
            practicalScore: d.practicalScore ?? a.practicalScore,
            practicalPercentage: d.practicalPercentage ?? a.practicalPercentage,
            hasSubmittedPractical: Boolean(d.hasSubmittedPractical || a.hasSubmittedPractical),
            evaluatedModuleIds:
                d.evaluatedModuleIds && d.evaluatedModuleIds.length > 0
                    ? d.evaluatedModuleIds
                    : a.evaluatedModuleIds,
            evaluatedChecklistIds:
                d.evaluatedChecklistIds && d.evaluatedChecklistIds.length > 0
                    ? d.evaluatedChecklistIds
                    : a.evaluatedChecklistIds,
            postTestScore: d.postTestScore ?? a.postTestScore,
            theoryScore: d.theoryScore ?? a.theoryScore,
        };
    });

    const enriched = await enrichAssessmentsWithMenteeNames(merged);
    return [...enriched].sort((a, b) => {
        const ta = new Date(a.createdAt || a.date || 0).getTime();
        const tb = new Date(b.createdAt || b.date || 0).getTime();
        return tb - ta;
    });
}

export async function getAssessmentById(id: string | number): Promise<MentorAssessment | null> {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId < 1) {
        throw new Error("Assessment ID must be a positive integer.");
    }
    const res = await apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.DETAIL(numericId));
    const raw = asRecord(unwrap(res));
    const assessment = asRecord(raw.assessment ?? raw);
    if (assessment.id === undefined) return null;
    const normalized = normalizeAssessment(assessment);
    const [enriched] = await enrichAssessmentsWithMenteeNames([normalized]);
    return enriched ?? normalized;
}

/**
 * Returns all assessments specifically assigned to a mentee.
 */
export async function getAssessmentsForMentee(menteeId: string): Promise<MentorAssessment[]> {
    const all = await getAssessments();
    return all.filter((a) => String(a.menteeId) === String(menteeId));
}

/**
 * Returns the active or latest assigned assessment for a mentee.
 */
export async function getLatestAssessmentForMentee(menteeId: string): Promise<MentorAssessment | null> {
    const forMentee = await getAssessmentsForMentee(menteeId);
    if (forMentee.length === 0) return null;

    const pending = forMentee.find((a) => a.status === "PENDING");
    if (pending) return pending;

    return forMentee[0] || null;
}

/**
 * Creates and persists a new assessment for a mentee, syncing with backend.
 */
export async function createAssessment(
    input: NewAssessmentInput,
    files: File[] = []
): Promise<MentorAssessment> {
    const mentees = await getMyMentees();
    const mentee = mentees.find((m) => String(m.id) === String(input.menteeId));
    if (!mentee) {
        throw new Error("Select a mentee assigned to your account.");
    }

    const menteeId = Number(input.menteeId);
    if (!Number.isInteger(menteeId) || menteeId < 1) {
        throw new Error("The selected mentee has an invalid backend ID.");
    }

    const currentUserResponse = await apiClient.get<unknown>("/api/v1/users/me");
    const userData = asRecord(unwrap(currentUserResponse));
    const currentUser = asRecord(userData.user ?? userData.profile ?? userData);
    const mentorId = Number(currentUser.id);
    if (!Number.isInteger(mentorId) || mentorId < 1) {
        throw new Error("The backend did not return a valid mentor ID for your account.");
    }

    const cycleId = Number(input.cycleId ?? mentee.cycleId);
    if (!Number.isInteger(cycleId) || cycleId < 1) {
        throw new Error("The selected mentee has no valid cycle assignment.");
    }

    const facilityId = Number(input.facilityId ?? mentee.facilityId);
    if (!Number.isInteger(facilityId) || facilityId < 1) {
        throw new Error("The selected mentee has no valid facility assignment.");
    }

    const thematicAreaId = Number(input.thematicAreaId);
    if (!Number.isInteger(thematicAreaId) || thematicAreaId < 1) {
        throw new Error("Select a valid thematic area for this assessment.");
    }

    const response = await apiClient.post<unknown>(ENDPOINTS.ASSESSMENTS.BASE, {
        mentee_id: menteeId,
        mentor_id: mentorId,
        facility_id: facilityId,
        cycle_id: cycleId,
        thematic_area_id: thematicAreaId,
        prerequisites_met: input.prerequisitesMet ?? true,
    });
    const createdData = asRecord(unwrap(response));
    const createdRaw = asRecord(createdData.assessment ?? createdData);
    if (!createdRaw.id) {
        throw new Error("The backend created no assessment record in its response.");
    }

    const created = normalizeAssessment({
        ...createdRaw,
        mentee_id: createdRaw.mentee_id ?? menteeId,
        mentee_name: createdRaw.mentee_name ?? mentee.name,
        mentee_title: createdRaw.mentee_title ?? mentee.title,
        facility_id: createdRaw.facility_id ?? facilityId,
        cycle_id: createdRaw.cycle_id ?? cycleId,
        thematic_area_id: createdRaw.thematic_area_id ?? thematicAreaId,
        thematic_area: createdRaw.thematic_area ?? {
            id: thematicAreaId,
            name: input.thematicAreaName,
        },
    });

    try {
        if (input.feedback?.trim()) {
            await apiClient.patch(ENDPOINTS.ASSESSMENTS.DETAIL(created.id), {
                feedback: input.feedback.trim(),
            });
        }

        for (const file of files) {
            const fileId = await uploadAssessmentEvidenceFile(file);
            await addAssessmentEvidence(created.id, file.name, fileId);
        }
    } catch (error) {
        if (error instanceof Error) {
            throw new Error(`Assessment ${created.id} was created, but a follow-up update failed: ${error.message}`);
        }
        throw error;
    }

    const updatedStored = [created, ...getStoredAssessments().filter((item) => item.id !== created.id)];
    saveStoredAssessments(updatedStored);
    return created;
}

function requireAssessmentId(id: string | number): number {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId < 1) {
        throw new Error("Assessment ID must be a positive integer.");
    }
    return numericId;
}

/**
 * Submits an official review and, when passed, finalizes the assessment.
 */
export async function updateAssessmentStatus(
    assessmentId: string,
    status: AssessmentStatus,
    scorePct: number | null = null,
    feedback?: string
): Promise<MentorAssessment | null> {
    const id = requireAssessmentId(assessmentId);
    const isAdminOnlyError = (err: unknown): boolean => {
        const httpStatus = (err as { status?: number })?.status;
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        return (
            httpStatus === 403 ||
            msg.includes("only administrators") ||
            msg.includes("must be reviewed")
        );
    };

    if (feedback !== undefined && feedback.trim()) {
        await patchAssessment(id, { feedback: feedback.trim() }).catch(() => undefined);
    }

    if (status === "PASS" || status === "FINALIZED") {
        try {
            await reviewAssessment(id, feedback ?? "", scorePct ?? undefined);
        } catch (err) {
            if (!isAdminOnlyError(err)) throw err;
        }
        try {
            await finalizeAssessment(id);
        } catch (err) {
            if (!isAdminOnlyError(err)) throw err;
        }
    } else if (status === "NEEDS_REVIEW" || status === "IN_REVIEW" || status === "REVIEWED") {
        try {
            await reviewAssessment(id, feedback ?? "", scorePct ?? undefined);
        } catch (err) {
            if (!isAdminOnlyError(err)) throw err;
        }
    }

    const updated = await getAssessmentById(id);
    if (updated) {
        saveStoredAssessments([
            updated,
            ...getStoredAssessments().filter((assessment) => assessment.id !== updated.id),
        ]);
    }
    return updated;
}

export async function setAssessmentCriteriaScores(
    assessmentId: string | number,
    scores: AssessmentCriterionScore[]
): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    await apiClient.post(ENDPOINTS.ASSESSMENTS.CRITERIA_SCORES(id), {
        criteria_scores: scores.map((score) => ({
            criterion: score.criterion,
            score: Number(score.score),
        })),
    });
}

export async function setAssessmentChecklistItems(
    assessmentId: string | number,
    items: AssessmentChecklistItem[]
): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    await apiClient.post(ENDPOINTS.ASSESSMENTS.CHECKLIST_ITEMS(id), {
        checklist_items: items.map((item) => ({
            item: item.item,
            checked: Boolean(item.checked),
        })),
    });
}

export async function setAssessmentTheoryScore(
    assessmentId: string | number,
    theoryScore: number
): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    if (!Number.isFinite(theoryScore) || theoryScore < 0 || theoryScore > 100) {
        throw new Error("Post-test score must be between 0 and 100.");
    }
    await apiClient.post(ENDPOINTS.ASSESSMENTS.POST_TEST_SCORE(id), {
        post_test_score: theoryScore,
    });
}

export async function setAssessmentPracticalResult(
    assessmentId: string | number,
    practicalScore: number,
    assessmentDate?: string,
    practicalFeedback?: string
): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    if (!Number.isInteger(practicalScore) || practicalScore < 1 || practicalScore > 5) {
        throw new Error("Practical score must be between 1 and 5.");
    }
    await apiClient.post(ENDPOINTS.ASSESSMENTS.PRACTICAL_RESULT(id), {
        practical_score: practicalScore,
        ...(assessmentDate ? { assessment_date: assessmentDate } : {}),
        ...(practicalFeedback ? { practical_feedback: practicalFeedback } : {}),
    });
}

export async function addAssessmentEvidence(
    assessmentId: string | number,
    title: string,
    fileId: number
): Promise<AssessmentEvidence> {
    const id = requireAssessmentId(assessmentId);
    if (!Number.isInteger(fileId) || fileId < 1) {
        throw new Error("Evidence file ID must be a positive integer.");
    }
    const res = await apiClient.post<unknown>(ENDPOINTS.ASSESSMENTS.EVIDENCE(id), {
        title,
        file_id: fileId,
    });
    const data = asRecord(unwrap(res));
    const evidence = asRecord(data.evidence ?? data);
    return {
        id: typeof evidence.id === "number" ? evidence.id : undefined,
        title: String(evidence.title ?? title),
        file_id: Number(evidence.file_id ?? fileId),
        fileId: Number(evidence.file_id ?? fileId),
        url: typeof evidence.url === "string" ? evidence.url : undefined,
        created_at: typeof evidence.created_at === "string" ? evidence.created_at : undefined,
    };
}

export async function uploadAssessmentEvidenceFile(file: File): Promise<number> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("context", "assessment");
    const response = await apiClient.post<unknown>(ENDPOINTS.UPLOADS.BASE, formData);
    const data = asRecord(unwrap(response));
    const uploaded = asRecord(data.file ?? data);
    const fileId = Number(uploaded.id);
    if (!Number.isInteger(fileId) || fileId < 1) {
        throw new Error(`The upload response did not include a valid file ID for "${file.name}".`);
    }
    return fileId;
}

export async function reviewAssessment(
    assessmentId: string | number,
    feedback: string,
    aggregateScore?: number
): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    await apiClient.post(ENDPOINTS.ASSESSMENTS.REVIEW(id), {
        feedback,
        ...(aggregateScore !== undefined ? { aggregate_score: aggregateScore } : {}),
    });
}

export async function finalizeAssessment(assessmentId: string | number): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    await apiClient.post(ENDPOINTS.ASSESSMENTS.FINALIZE(id));
}

export interface ParsedAssessmentSummary {
    title: string;
    courseName: string;
    topic: string | null;
    deliveryMode: "In-Person" | "Virtual" | null;
    notes: string | null;
}

/**
 * Extracts structured assessment title, topic, delivery format, and notes from
 * assessment metadata (supporting PracticalAssessmentFlow pipe-separated strings).
 */
export function parseAssessmentSummary(
    assessment: Pick<
        MentorAssessment,
        "type" | "feedback" | "instructions" | "thematicAreaName" | "status" | "evaluatedModuleIds"
    >
): ParsedAssessmentSummary {
    const courseName = (assessment.thematicAreaName || assessment.type || "Assessment").trim();
    const rawText = String(assessment.instructions || assessment.feedback || "")
        .replace(/\s*\|\s*\[(?:Checklist|Module)\s*#\d+\]/gi, "")
        .replace(/\[(?:Checklist|Module)\s*#\d+\]/gi, "")
        .trim();

    let title = "";
    let topic: string | null = null;
    let deliveryMode: "In-Person" | "Virtual" | null = null;
    let notes: string | null = null;

    if (rawText) {
        const parts = rawText.split("|").map((p) => p.trim()).filter(Boolean);
        for (const part of parts) {
            const lower = part.toLowerCase();
            if (lower.startsWith("practical assessment:")) {
                title = part.slice("practical assessment:".length).trim();
            } else if (lower.startsWith("practical osce:")) {
                title = part.slice("practical osce:".length).trim();
            } else if (lower.startsWith("topic:")) {
                topic = part.slice("topic:".length).trim() || null;
            } else if (lower.startsWith("format:") || lower.startsWith("delivery mode:")) {
                const val = part.split(":").slice(1).join(":").trim().toLowerCase();
                if (val.includes("virtual")) deliveryMode = "Virtual";
                else if (val.includes("in-person") || val.includes("in_person") || val.includes("person")) {
                    deliveryMode = "In-Person";
                }
            } else if (lower.startsWith("notes:")) {
                notes = part.slice("notes:".length).trim() || null;
            }
        }
    }

    if (!deliveryMode) {
        const typeLower = String(assessment.type || "").toLowerCase();
        if (typeLower.includes("(virtual)")) deliveryMode = "Virtual";
        else if (typeLower.includes("(in-person)")) deliveryMode = "In-Person";
    }

    const evalModCount = assessment.evaluatedModuleIds?.length ?? 0;
    const isCourseFinalized = ["FINALIZED", "REVIEWED", "PASS"].includes(
        String(assessment.status ?? "").toUpperCase()
    );
    if (assessment.thematicAreaName && (evalModCount > 1 || isCourseFinalized)) {
        title =
            evalModCount > 1
                ? `${assessment.thematicAreaName} (${evalModCount} Modules)`
                : `${assessment.thematicAreaName} — Course Assessment`;
        if (evalModCount > 1) {
            topic = `${evalModCount} Modules Evaluated`;
        }
    }

    if (!title) {
        const cleanedType = String(assessment.type || "")
            .replace(/\s*\((in-person|virtual)\)\s*$/i, "")
            .trim();
        title = cleanedType || courseName;
    }

    return {
        title,
        courseName,
        topic,
        deliveryMode,
        notes,
    };
}

export async function patchAssessment(
    assessmentId: string | number,
    data: { feedback?: string; prerequisites_met?: boolean }
): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    await apiClient.patch(ENDPOINTS.ASSESSMENTS.DETAIL(id), data);
}

/**
 * DELETE /api/v1/assessments/{id}
 * Permanently deletes a draft assessment (and its child records).
 */
export async function deleteAssessment(assessmentId: string | number): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    await apiClient.delete(ENDPOINTS.ASSESSMENTS.DETAIL(id));
}

/**
 * DELETE /api/v1/assessments/{id}/practical-results/{resultId}
 * Deletes a single per-module practical evaluation result so the module returns to pending.
 */
export async function deleteAssessmentPracticalResult(
    assessmentId: string | number,
    resultId: string | number
): Promise<void> {
    const id = requireAssessmentId(assessmentId);
    const numericResultId = Number(resultId);
    if (!Number.isInteger(numericResultId) || numericResultId < 1) {
        throw new Error("Practical result ID must be a positive integer.");
    }
    await apiClient.delete(ENDPOINTS.ASSESSMENTS.PRACTICAL_RESULT_DETAIL(id, numericResultId));
}

export async function syncAssessmentCriteria(assessmentId: string | number): Promise<unknown> {
    const id = requireAssessmentId(assessmentId);
    return apiClient.post<unknown>(ENDPOINTS.ASSESSMENTS.SYNC_CRITERIA(id));
}

export async function syncAssessmentTheory(assessmentId: string | number): Promise<unknown> {
    const id = requireAssessmentId(assessmentId);
    const results = await getAssessmentTheoreticalResults(id);
    const syncedPostScore = results?.postTest?.score;
    if (syncedPostScore !== null && syncedPostScore !== undefined && Number.isFinite(Number(syncedPostScore))) {
        await setAssessmentTheoryScore(
            id,
            Math.max(0, Math.min(100, Number(syncedPostScore)))
        );
    }
    return results;
}

export interface TheoreticalComponentResult {
    score: number | null;
    minimumScore: number | null;
    status: string;
    informational?: boolean;
    requiredForCertificate?: boolean;
    examTitle?: string;
    earnedMarks?: number | null;
    totalMarks?: number | null;
    percentage?: number | null;
    evaluatedAt?: string | null;
}

export interface PracticalProcedureEligibilityItem {
    procedure: string;
    checklistId: number | null;
    checklistVersion: number | null;
    practicalScore: number | null;
    practicalPassed: boolean | null;
    practicalPercentage: number | null;
    completed: boolean;
    status: string;
}

export interface PracticalModuleEligibilityItem {
    moduleId: number;
    moduleTitle: string | null;
    status: string;
    completed?: boolean;
    percentage?: number | null;
    totalEarnedPoints?: number | null;
    maximumPossiblePoints?: number | null;
    procedure: string | null;
    practicalScore: number | null;
    practicalPassed: boolean | null;
    procedures?: PracticalProcedureEligibilityItem[];
}

export interface AssessmentTheoreticalResults {
    eligibilityStatus: string;
    eligibleForCertificate: boolean;
    preTest: TheoreticalComponentResult;
    postTest: TheoreticalComponentResult;
    practicalScore: number | null;
    practicalPercentage?: number | null;
    practicalMinimum: number | null;
    practicalStatus: string;
    practicalRequiredModules?: number;
    practicalCompletedModules?: number;
    practicalPendingModules?: number;
    practicalAggregationMethod?: string | null;
    practicalModules?: PracticalModuleEligibilityItem[];
    unmetRequirements?: string[];
    lifecycleState?: string;
    prerequisitesMet?: boolean;
    noActivePassingRule?: boolean;
    errorReason?: string | null;
}

export async function getAssessmentTheoreticalResults(
    assessmentId: string | number
): Promise<AssessmentTheoreticalResults | null> {
    const id = requireAssessmentId(assessmentId);
    try {
        const res = await apiClient.get<unknown>(
            ENDPOINTS.ASSESSMENTS.CERTIFICATE_ELIGIBILITY(id)
        );
        const data = asRecord(unwrap(res));
        const components = asRecord(data.components);
        const passingRule = asRecord(data.passing_rule);
        const parseComp = (rawComp: unknown): TheoreticalComponentResult => {
            const c = asRecord(rawComp);
            const exam = asRecord(c.exam_result);
            return {
                score: optionalNumber(c.score ?? exam.percentage) ?? null,
                minimumScore: optionalNumber(c.minimum_score) ?? null,
                status: String(c.status ?? "pending"),
                informational: Boolean(c.informational),
                requiredForCertificate:
                    typeof c.required_for_certificate === "boolean"
                        ? c.required_for_certificate
                        : undefined,
                examTitle: typeof exam.exam_title === "string" ? exam.exam_title : undefined,
                earnedMarks: optionalNumber(exam.earned_marks) ?? null,
                totalMarks: optionalNumber(exam.total_marks) ?? null,
                percentage: optionalNumber(exam.percentage) ?? null,
                evaluatedAt: typeof exam.evaluated_at === "string" ? exam.evaluated_at : null,
            };
        };
        const prac = asRecord(components.practical);
        const rawModules = Array.isArray(prac.modules) ? prac.modules : [];
        const practicalModules: PracticalModuleEligibilityItem[] = rawModules
            .map((m): PracticalModuleEligibilityItem | null => {
                const mr = asRecord(m);
                const mId = Number(mr.module_id ?? mr.moduleId ?? 0);
                if (!Number.isFinite(mId) || mId <= 0) return null;
                const rawProcs = Array.isArray(mr.procedures) ? mr.procedures : [];
                const procedures: PracticalProcedureEligibilityItem[] = rawProcs.map((p) => {
                    const pr = asRecord(p);
                    return {
                        procedure: String(pr.procedure ?? "Procedure"),
                        checklistId: optionalNumber(pr.checklist_id ?? pr.checklistId) ?? null,
                        checklistVersion:
                            optionalNumber(pr.checklist_version ?? pr.checklistVersion) ?? null,
                        practicalScore: optionalNumber(pr.practical_score ?? pr.practicalScore) ?? null,
                        practicalPassed:
                            typeof pr.practical_passed === "boolean" ? pr.practical_passed : null,
                        practicalPercentage:
                            optionalNumber(pr.practical_percentage ?? pr.practicalPercentage) ?? null,
                        completed: Boolean(pr.completed),
                        status: String(pr.status ?? "pending"),
                    };
                });
                return {
                    moduleId: mId,
                    moduleTitle: typeof mr.module_title === "string" ? mr.module_title : null,
                    status: String(mr.status ?? "pending"),
                    completed: typeof mr.completed === "boolean" ? mr.completed : undefined,
                    percentage: optionalNumber(mr.percentage ?? mr.practical_percentage) ?? null,
                    totalEarnedPoints: optionalNumber(mr.total_earned_points) ?? null,
                    maximumPossiblePoints: optionalNumber(mr.maximum_possible_points) ?? null,
                    procedure: typeof mr.procedure === "string" ? mr.procedure : null,
                    practicalScore: optionalNumber(mr.practical_score) ?? null,
                    practicalPassed:
                        typeof mr.practical_passed === "boolean" ? mr.practical_passed : null,
                    procedures: procedures.length > 0 ? procedures : undefined,
                };
            })
            .filter((item): item is PracticalModuleEligibilityItem => item !== null);

        const unmetRequirements = Array.isArray(data.unmet_requirements)
            ? data.unmet_requirements.filter((r): r is string => typeof r === "string" && r.trim().length > 0)
            : [];

        const postComp = parseComp(components.post_test);
        if (postComp.minimumScore === null && optionalNumber(passingRule.post_test_threshold) !== undefined) {
            postComp.minimumScore = optionalNumber(passingRule.post_test_threshold) ?? null;
        }
        const pracMin =
            optionalNumber(prac.minimum_score) ??
            optionalNumber(passingRule.practical_threshold) ??
            null;

        return {
            eligibilityStatus: String(data.eligibility_status ?? "pending"),
            eligibleForCertificate: Boolean(data.eligible_for_certificate),
            preTest: {
                ...parseComp(components.pre_test),
                informational: true,
                requiredForCertificate: false,
            },
            postTest: postComp,
            practicalScore: optionalNumber(prac.score) ?? null,
            practicalPercentage:
                optionalNumber(prac.practical_percentage ?? prac.practicalPercentage) ?? null,
            practicalMinimum: pracMin,
            practicalStatus: String(prac.status ?? "pending"),
            practicalRequiredModules: optionalNumber(prac.required_modules),
            practicalCompletedModules: optionalNumber(prac.completed_modules),
            practicalPendingModules: optionalNumber(prac.pending_modules),
            practicalAggregationMethod:
                typeof prac.aggregation_method === "string" ? prac.aggregation_method : null,
            practicalModules,
            unmetRequirements,
            lifecycleState: typeof data.lifecycle_state === "string" ? data.lifecycle_state : undefined,
            prerequisitesMet:
                typeof data.prerequisites_met === "boolean" ? data.prerequisites_met : undefined,
        };
    } catch (err) {
        if (err instanceof ApiError && err.status === 422) {
            return {
                eligibilityStatus: "no_active_passing_rule",
                eligibleForCertificate: false,
                preTest: {
                    score: null,
                    minimumScore: null,
                    status: "diagnostic",
                    informational: true,
                    requiredForCertificate: false,
                },
                postTest: { score: null, minimumScore: null, status: "pending" },
                practicalScore: null,
                practicalMinimum: null,
                practicalStatus: "pending",
                unmetRequirements: [
                    err.message || "No active passing rule is configured for this cycle/thematic area.",
                ],
                noActivePassingRule: true,
                errorReason: err.message,
            };
        }
        return null;
    }
}

export {
    getAssessmentPassingRules,
    getAssessmentPassingRuleById,
    createAssessmentPassingRule,
    updateAssessmentPassingRule,
    deactivateAssessmentPassingRule,
    deleteAssessmentPassingRule,
    type AssessmentPassingRule,
    type AssessmentPassingRuleInput,
} from "@/services/assessment-passing-rules.service";
