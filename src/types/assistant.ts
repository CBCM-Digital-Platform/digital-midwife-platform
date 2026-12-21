export type SuggestionIcon = "ctg" | "neonatal" | "medication" | "literature";

export interface Suggestion {
    id: string;
    title: string;
    subtitle: string;
    icon: SuggestionIcon;
}

export interface AssistantSource {
    title: string;
    url?: string;
    version?: string | null;
    excerpt?: string;
    pageNumber?: number | null;
    sectionHeading?: string | null;
}

export interface ChatMessage {
    id: string;
    role: "user" | "assistant";
    content: string;
    createdAt?: string;
    attachments?: string[];
    sources?: AssistantSource[];
}

export interface AssistantReply {
    userMessage: ChatMessage;
    assistantMessage: ChatMessage;
}

export interface AssistantData {
    suggestions: Suggestion[];
    recentQueries: string[];
}

export interface AssistantConversation {
    id: number;
    title: string | null;
    status: "active" | "archived";
    lastMessageAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface AssistantStatus {
    configured: boolean;
    model: string;
    embeddingModel: string;
    embeddingDimensions: number;
    privacyGate: {
        userContextSharing: boolean;
    };
}