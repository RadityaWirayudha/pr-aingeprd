"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { marked } from "marked";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface Choices {
  question: string;
  options: string[];
  allowCustom: boolean;
}

interface Summary {
  title: string;
  description: string;
  targetUser: string;
  mainFeatures: string[];
  readyToGenerate: boolean;
}

interface PrdData {
  title: string;
  sections: { heading: string; content: string }[];
}

function localStorageKey(sessionId: string) {
  return `chat_${sessionId}`;
}

function loadCachedMessages(sessionId: string): Message[] {
  try {
    const raw = localStorage.getItem(localStorageKey(sessionId));
    if (raw) {
      const parsed = JSON.parse(raw) as Message[];
      if (parsed.length) return parsed;
    }
  } catch {}
  return [];
}

export default function ChatPanel({
  userId,
  sessionId,
  onPrdGenerated,
  onShowChoices,
  onShowSummary,
  isBlurred,
  pendingMessage,
  onMessageSent,
}: {
  userId: string | null;
  sessionId: string;
  onPrdGenerated: (prd: PrdData) => void;
  onShowChoices: (choices: Choices) => void;
  onShowSummary: (summary: Summary) => void;
  isBlurred: boolean;
  pendingMessage: string | null;
  onMessageSent: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sendMessageRef = useRef<(text: string) => void>(() => {});
  const hydratedRef = useRef(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const persistMessages = useCallback(
    async (msgs: Message[]) => {
      try {
        localStorage.setItem(localStorageKey(sessionId), JSON.stringify(msgs));
      } catch {}

      if (!userId || msgs.length === 0) return;

      try {
        await fetch("/api/chat/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, messages: msgs }),
        });
      } catch {}
    },
    [userId, sessionId]
  );

  const parseResponse = useCallback(
    (content: string) => {
      const choicesMatch = content.match(/```choices\n([\s\S]*?)\n```/);
      if (choicesMatch) {
        try {
          const choices = JSON.parse(choicesMatch[1]) as Choices;
          onShowChoices(choices);
        } catch (e) {
          console.error("Failed to parse choices:", e);
        }
      }

      const prdMatch = content.match(/```prd\n([\s\S]*?)\n```/);
      if (prdMatch) {
        try {
          const prd = JSON.parse(prdMatch[1]) as PrdData;
          onPrdGenerated(prd);
        } catch (e) {
          console.error("Failed to parse PRD:", e);
        }
      }

      const summaryMatch = content.match(/```summary\n([\s\S]*?)\n```/);
      if (summaryMatch) {
        try {
          const summary = JSON.parse(summaryMatch[1]) as Summary;
          onShowSummary(summary);
        } catch (e) {
          console.error("Failed to parse summary:", e);
        }
      }
    },
    [onShowChoices, onPrdGenerated, onShowSummary]
  );

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || isLoading) return;

      const userMessage: Message = { role: "user", content: text };
      const updated = [...messages, userMessage];
      setMessages(updated);
      setInput("");
      setIsLoading(true);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: updated.map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
        });

        const reader = response.body?.getReader();
        const decoder = new TextDecoder();
        let assistantContent = "";

        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value);
            const lines = chunk.split("\n");

            for (const line of lines) {
              if (line.startsWith("data: ")) {
                const data = line.slice(6);
                if (data === "[DONE]") continue;

                try {
                  const parsed = JSON.parse(data);
                  const content = parsed.choices?.[0]?.delta?.content;
                  if (content) {
                    assistantContent += content;
                    setMessages((prev) => {
                      const snapshot = [...prev];
                      const lastMsg = snapshot[snapshot.length - 1];
                      if (lastMsg?.role === "assistant") {
                        lastMsg.content = assistantContent;
                      } else {
                        snapshot.push({
                          role: "assistant",
                          content: assistantContent,
                        });
                      }
                      return snapshot;
                    });
                  }
                } catch {
                  // Skip invalid JSON
                }
              }
            }
          }

          if (assistantContent) {
            parseResponse(assistantContent);
          }

          setMessages((final) => {
            persistMessages(final);
            return final;
          });
        }
      } catch (error) {
        console.error("Failed to send message:", error);
      } finally {
        setIsLoading(false);
      }
    },
    [messages, isLoading, parseResponse, persistMessages]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  });

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    const cached = loadCachedMessages(sessionId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- post-hydration localStorage load
    if (cached.length) setMessages(cached);

    const key = localStorageKey(sessionId);

    async function loadFromServer() {
      try {
        const res = await fetch(
          `/api/chat/history?sessionId=${encodeURIComponent(sessionId)}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            messages: { role: string; content: string }[];
          };
          if (data.messages?.length) {
            const restored: Message[] = data.messages.map((m) => ({
              role: m.role as "user" | "assistant",
              content: m.content,
            }));
            setMessages(restored);
            localStorage.setItem(key, JSON.stringify(restored));
          }
        }
      } catch {}
    }

    if (userId) loadFromServer();
  }, [userId, sessionId]);

  useEffect(() => {
    if (pendingMessage) {
      sendMessageRef.current(pendingMessage);
      onMessageSent();
    }
  }, [pendingMessage, onMessageSent]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  return (
    <div
      className={`flex flex-col h-full transition-all duration-300 ${
        isBlurred ? "blur-sm pointer-events-none" : ""
      }`}
    >
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex items-center justify-center h-full text-zinc-500">
            <div className="text-center">
              <p className="text-lg mb-2">Halo braii!</p>
              <p className="text-sm">Ceritain ide product kamu, nanti gue bantu bikin PRD-nya</p>
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${
              msg.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`max-w-[80%] rounded-2xl px-4 py-3 ${
                msg.role === "user"
                  ? "bg-violet-600 text-white"
                  : "bg-zinc-800 text-zinc-100"
              }`}
            >
              {msg.role === "assistant" && (
                <span className="text-xs text-violet-400 block mb-1 font-medium">
                  AiNgePRD
                </span>
              )}
              {msg.role === "assistant" ? (
                <div
                  className="prose prose-invert prose-sm max-w-none leading-relaxed"
                  dangerouslySetInnerHTML={{
                    __html: marked.parse(
                      msg.content
                        .replace(/```choices\n[\s\S]*?\n```/g, "")
                        .replace(/```prd\n[\s\S]*?\n```/g, "")
                        .replace(/```summary\n[\s\S]*?\n```/g, "")
                        .trim()
                    ) as string,
                  }}
                />
              ) : (
                <div className="whitespace-pre-wrap text-sm leading-relaxed">
                  {msg.content}
                </div>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-zinc-800 rounded-2xl px-4 py-3">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-violet-400 rounded-full animate-pulse" />
                <div className="w-2 h-2 bg-violet-400 rounded-full animate-pulse delay-100" />
                <div className="w-2 h-2 bg-violet-400 rounded-full animate-pulse delay-200" />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="p-4 border-t border-zinc-800">
        <div className="flex gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ketik ide kamu..."
            className="flex-1 bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 text-sm resize-none focus:outline-none focus:border-violet-500 transition-colors"
            rows={1}
          />
          <button
            onClick={() => sendMessage(input)}
            disabled={!input.trim() || isLoading}
            className="px-4 py-3 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
