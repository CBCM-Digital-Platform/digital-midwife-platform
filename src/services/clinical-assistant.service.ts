import { apiClient } from "@/lib/api-client";
import type {
    AssistantConversation,
    AssistantData,
    AssistantReply,
    AssistantSource,
    AssistantStatus,
    ChatMessage,
} from "@/types/assistant";

const AI_API = "/api/v1/ai";

interface ApiResponse<T> {
    success: boolean;
    data: T;
    error?: {
        message?: string;
    };
}

interface BackendCitation {
    source?: string;
    title?: string;
    url?: string | null;
    version?: string | null;
    excerpt?: string;
    pageNumber?: number | null;
    page_number?: number | null;
    sectionHeading?: string | null;
    section_heading?: string | null;
}

interface BackendMessage {
    id: string | number;
    role: "user" | "assistant";
    content: string;
    createdAt?: string;
    citations?: BackendCitation[];
    sources?: BackendCitation[];
}

interface SendMessageResponse {
    conversationId: number;
    userMessageId: string | number;
    assistantMessage: BackendMessage;
}

const SUGGESTIONS: AssistantData["suggestions"] = [
    {
        id: "ctg",
        title: "How to assess CTG patterns?",
        subtitle: "Review fetal heart rate interpretation and monitoring guidance",
        icon: "ctg",
    },
    {
        id: "neonatal",
        title: "Guidelines for neonatal resuscitation",
        subtitle: "Ask about approved newborn resuscitation guidance",
        icon: "neonatal",
    },
    {
        id: "medication",
        title: "Magnesium sulfate guidance",
        subtitle: "Ask about protocols for pre-eclampsia management",
        icon: "medication",
    },
    {
        id: "literature",
        title: "Management of postpartum hemorrhage",
        subtitle: "Find approved postpartum hemorrhage references",
        icon: "literature",
    },
];

function unwrap<T>(response: ApiResponse<T>): T {
    if (!response?.success || response.data === undefined) {
        throw new Error(response?.error?.message || "The AI assistant API returned an invalid response.");
    }
    return response.data;
}

function normalizeSources(sources: BackendCitation[] = []): AssistantSource[] {
    return sources.map((source) => ({
        title: source.title || source.source || "Clinical reference",
        url: source.url || undefined,
        version: source.version,
        excerpt: source.excerpt,
        pageNumber: source.pageNumber ?? source.page_number,
        sectionHeading: source.sectionHeading ?? source.section_heading,
    }));
}

function normalizeMessage(message: BackendMessage): ChatMessage {
    if (message.role !== "user" && message.role !== "assistant") {
        throw new Error("The AI assistant API returned an invalid message role.");
    }
    return {
        id: String(message.id),
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
        sources: message.role === "assistant"
            ? normalizeSources(message.sources?.length ? message.sources : message.citations)
            : undefined,
    };
}

export async function getAssistantData(): Promise<AssistantData> {
    return { suggestions: SUGGESTIONS, recentQueries: [] };
}

export async function getAssistantStatus(accessToken: string): Promise<AssistantStatus> {
    return unwrap(
        await apiClient.get<ApiResponse<AssistantStatus>>(`${AI_API}/status`, { token: accessToken })
    );
}

export async function listAssistantConversations(accessToken: string): Promise<AssistantConversation[]> {
    const conversations = unwrap(
        await apiClient.get<ApiResponse<AssistantConversation[]>>(
            `${AI_API}/conversations`,
            { params: { limit: 20, status: "active" }, token: accessToken }
        )
    );
    if (!Array.isArray(conversations)) {
        throw new Error("The AI assistant API returned an invalid conversations list.");
    }
    return conversations;
}

export async function createAssistantConversation(
    title: string,
    accessToken: string
): Promise<AssistantConversation> {
    return unwrap(
        await apiClient.post<ApiResponse<AssistantConversation>>(
            `${AI_API}/conversations`,
            { title: title.slice(0, 200) },
            { token: accessToken }
        )
    );
}

export async function getAssistantMessages(
    conversationId: number,
    accessToken: string
): Promise<ChatMessage[]> {
    const messages = unwrap(
        await apiClient.get<ApiResponse<BackendMessage[]>>(
            `${AI_API}/conversations/${conversationId}/messages`,
            { params: { limit: 200 }, token: accessToken }
        )
    );
    return messages.map(normalizeMessage);
}

export async function askClinicalAssistant(
    conversationId: number,
    question: string,
    accessToken: string,
    attachment?: File | null
): Promise<AssistantReply> {
    let body: FormData | { content: string } = { content: question };
    if (attachment) {
        const formData = new FormData();
        formData.append("content", question);
        formData.append("file", attachment);
        body = formData;
    }
    const response = unwrap(
        await apiClient.post<ApiResponse<SendMessageResponse>>(
            `${AI_API}/conversations/${conversationId}/messages`,
            body,
            { token: accessToken }
        )
    );

    return {
        userMessage: {
            id: String(response.userMessageId),
            role: "user",
            content: question,
            attachments: attachment ? [attachment.name] : undefined,
        },
        assistantMessage: normalizeMessage(response.assistantMessage),
    };
}

export async function deleteAssistantConversation(
    conversationId: number,
    accessToken: string
): Promise<void> {
    await apiClient.delete(`${AI_API}/conversations/${conversationId}`, {
        token: accessToken,
    });
}
