"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Plus } from "lucide-react";
import type { AssistantConversation, AssistantData, AssistantStatus, ChatMessage } from "@/types/assistant";
import {
    askClinicalAssistant,
    createAssistantConversation,
    deleteAssistantConversation,
    getAssistantMessages,
    getAssistantStatus,
    listAssistantConversations,
} from "@/services/clinical-assistant.service";
import { AssistantSidebar } from "./AssistantSidebar";
import { EmptyState } from "./EmptyState";
import { MessageList } from "./MessageList";
import { Composer } from "./Composer";

function messageFromError(error: unknown): string {
    return error instanceof Error ? error.message : "The assistant request could not be completed.";
}

export function AssistantChat({ data }: { data: AssistantData }) {
    const { data: session, status: sessionStatus } = useSession();
    const accessToken = session?.accessToken;
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [conversations, setConversations] = useState<AssistantConversation[]>([]);
    const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
    const [assistantStatus, setAssistantStatus] = useState<AssistantStatus | null>(null);
    const [initializing, setInitializing] = useState(true);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const lastId = useRef(0);
    const authError = sessionStatus !== "loading" && (sessionStatus !== "authenticated" || !accessToken)
        ? "Your session is missing an API access token. Please sign out and sign in again."
        : null;

    useEffect(() => {
        if (sessionStatus !== "authenticated" || !accessToken) return;
        let active = true;

        const loadAssistant = async () => {
            const [statusResult, conversationsResult] = await Promise.allSettled([
                getAssistantStatus(accessToken),
                listAssistantConversations(accessToken),
            ]);
            if (!active) return;

            const loadErrors: string[] = [];
            if (statusResult.status === "fulfilled") {
                setAssistantStatus(statusResult.value);
            } else {
                loadErrors.push(messageFromError(statusResult.reason));
            }

            if (conversationsResult.status === "fulfilled") {
                setConversations(conversationsResult.value);
            } else {
                loadErrors.push(messageFromError(conversationsResult.reason));
            }

            if (loadErrors.length > 0) setError(loadErrors.join(" "));
            setInitializing(false);
        };

        void loadAssistant();
        return () => {
            active = false;
        };
    }, [accessToken, sessionStatus]);

    const nextId = () => `pending-${++lastId.current}`;
    const disabled = initializing || pending || !accessToken || assistantStatus?.configured === false;
    const busy = initializing || pending || sessionStatus === "loading";

    const ask = async (text: string, attachment: File | null = null): Promise<boolean> => {
        const question = text.trim();
        if (!question || disabled || !accessToken) return false;

        setError(null);
        setPending(true);
        const temporaryId = nextId();
        setMessages((previous) => [
            ...previous,
            { id: temporaryId, role: "user", content: question },
        ]);

        try {
            let conversationId = activeConversationId;
            if (conversationId === null) {
                const conversation = await createAssistantConversation(question, accessToken);
                conversationId = conversation.id;
                setActiveConversationId(conversation.id);
                setConversations((previous) => [
                    conversation,
                    ...previous.filter((item) => item.id !== conversation.id),
                ]);
            }

            const reply = await askClinicalAssistant(conversationId, question, accessToken, attachment);
            setMessages((previous) => [
                ...previous.filter((message) => message.id !== temporaryId),
                reply.userMessage,
                reply.assistantMessage,
            ]);
            setConversations((previous) => previous.map((conversation) => (
                conversation.id === conversationId
                    ? {
                        ...conversation,
                        lastMessageAt: reply.assistantMessage.createdAt || new Date().toISOString(),
                    }
                    : conversation
            )));
            return true;
        } catch (requestError) {
            setError(messageFromError(requestError));
            return false;
        } finally {
            setPending(false);
        }
    };

    const selectConversation = async (conversationId: number) => {
        if (busy || !accessToken) return;
        setPending(true);
        setError(null);
        try {
            const history = await getAssistantMessages(conversationId, accessToken);
            setMessages(history);
            setActiveConversationId(conversationId);
        } catch (loadError) {
            setError(messageFromError(loadError));
        } finally {
            setPending(false);
        }
    };

    const newChat = () => {
        if (pending) return;
        setMessages([]);
        setActiveConversationId(null);
        setError(null);
    };

    const deleteConversation = async (conversationId: number) => {
        if (busy || !accessToken) return;
        setPending(true);
        setError(null);
        try {
            await deleteAssistantConversation(conversationId, accessToken);
            setConversations((prev) => prev.filter((c) => c.id !== conversationId));
            if (activeConversationId === conversationId) {
                setActiveConversationId(null);
                setMessages([]);
            }
        } catch (deleteError) {
            setError(messageFromError(deleteError));
        } finally {
            setPending(false);
        }
    };

    return (
        <div className="mx-auto grid h-[calc(100vh-9rem)] min-h-[560px] max-w-7xl gap-6 lg:grid-cols-[300px_1fr]">
            <AssistantSidebar
                conversations={conversations}
                activeConversationId={activeConversationId}
                onSelect={(conversationId) => void selectConversation(conversationId)}
                onDelete={(conversationId) => void deleteConversation(conversationId)}
                disabled={busy || !accessToken}
            />

            <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xs">
                {messages.length > 0 && (
                    <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
                        <p className="text-sm font-semibold text-gray-900">Conversation</p>
                        <button
                            type="button"
                            onClick={newChat}
                            disabled={pending}
                            className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-[#194611] hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            <Plus className="h-3.5 w-3.5" />
                            New chat
                        </button>
                    </div>
                )}

                {assistantStatus?.configured === false && (
                    <p className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900" role="alert">
                        The AI assistant service is not configured. Please contact an administrator.
                    </p>
                )}
                {(error || authError) && messages.length === 0 && (
                    <p className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800" role="alert">
                        {error || authError}
                    </p>
                )}

                {messages.length === 0 ? (
                    <EmptyState
                        suggestions={data.suggestions}
                        onPick={(question) => void ask(question)}
                        disabled={disabled}
                    />
                ) : (
                    <MessageList messages={messages} pending={pending} error={error || authError} />
                )}

                <Composer disabled={disabled} onSend={ask} />
            </section>
        </div>
    );
}
