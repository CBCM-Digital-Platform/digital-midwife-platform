import Link from "next/link";
import { BookOpen, Brain, FlaskConical, History, Library, Trash2 } from "lucide-react";
import type { AssistantConversation } from "@/types/assistant";

const TAGS = [
    { label: "Guidelines", style: "bg-[#E3EBDD] text-[#3D5A37]" },
    { label: "Diagnostics", style: "bg-[#E8E4C8] text-[#6B5E1F]" },
    { label: "Literature", style: "bg-[#F1E1EA] text-[#8B2F5C]" },
];

// TODO: point these at real library collections once they exist
const LIBRARY = [
    { label: "WHO Guidelines", icon: BookOpen, href: "/resources" },
    { label: "Cochrane Reviews", icon: FlaskConical, href: "/resources" },
];

interface Props {
    conversations: AssistantConversation[];
    activeConversationId: number | null;
    onSelect: (conversationId: number) => void;
    onDelete?: (conversationId: number) => void;
    disabled: boolean;
}

export function AssistantSidebar({
    conversations = [],
    activeConversationId,
    onSelect,
    onDelete,
    disabled,
}: Props) {
    return (
        <aside className="hidden min-h-0 flex-col gap-5 rounded-2xl border border-gray-200 bg-[#EEF0E6] p-4 lg:flex">
            <div className="rounded-xl bg-white p-5 text-center shadow-xs">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#2F5D2A] text-white">
                    <Brain className="h-6 w-6" />
                </span>
                <h2 className="mt-3 text-lg font-semibold text-[#194611]">Clinical Assistant</h2>
                <p className="text-xs text-gray-600">Evidence-based clinical support</p>
                <ul className="mt-3 flex flex-wrap justify-center gap-1.5">
                    {TAGS.map((tag) => (
                        <li
                            key={tag.label}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${tag.style}`}
                        >
                            {tag.label}
                        </li>
                    ))}
                </ul>
            </div>

            <section className="min-h-0 flex-1 overflow-y-auto">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900">
                    <History className="h-4 w-4" />
                    Recent Conversations
                </h3>
                {conversations.length === 0 ? (
                    <p className="text-xs text-gray-500">Your conversations will appear here.</p>
                ) : (
                    <ul className="space-y-0.5">
                        {conversations.map((conversation) => (
                            <li
                                key={conversation.id}
                                className={`group flex items-center gap-1 rounded-md pr-1 hover:bg-white ${
                                    activeConversationId === conversation.id ? "bg-white" : ""
                                }`}
                            >
                                <button
                                    type="button"
                                    disabled={disabled}
                                    aria-current={activeConversationId === conversation.id ? "page" : undefined}
                                    onClick={() => onSelect(conversation.id)}
                                    className={`min-w-0 flex-1 truncate rounded-md px-2 py-2 text-left text-sm text-gray-700 disabled:cursor-not-allowed disabled:opacity-60 ${
                                        activeConversationId === conversation.id ? "font-semibold text-[#194611]" : ""
                                    }`}
                                >
                                    {conversation.title || "New conversation"}
                                </button>
                                {onDelete && (
                                    <button
                                        type="button"
                                        disabled={disabled}
                                        onClick={() => onDelete(conversation.id)}
                                        title="Delete conversation"
                                        aria-label="Delete conversation"
                                        className="shrink-0 rounded p-1 text-gray-400 opacity-0 group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 transition disabled:opacity-40 cursor-pointer"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900">
                    <Library className="h-4 w-4" />
                    Clinical Resource Library
                </h3>
                <ul className="space-y-2">
                    {LIBRARY.map((item) => {
                        const Icon = item.icon;
                        return (
                            <li key={item.label}>
                                <Link
                                    href={item.href}
                                    className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-green-50"
                                >
                                    <Icon className="h-4 w-4 text-[#194611]" />
                                    {item.label}
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            </section>
        </aside>
    );
}