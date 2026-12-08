"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2, RotateCcw, X } from "lucide-react";
import { motion } from "framer-motion";

import Header from "@/components/Header";
import MessageList from "@/components/chat/MessageList";
import ChatInput from "@/components/chat/ChatInput";
import Sidebar from "@/components/sidebar/Sidebar";
import { ThemeProvider } from "@/context/ThemeContext";

import type { Chat, Message } from "@/types/chat";

function ChatWindowInner() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isChatsLoading, setIsChatsLoading] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const [abortController, setAbortController] =
    useState<AbortController | null>(null);

  const readErrorMessage = async (
    response: Response,
    fallback: string
  ): Promise<string> => {
    try {
      const data = await response.json();
      if (typeof data?.error === "string" && data.error.trim()) {
        return data.error;
      }
    } catch {
      // Ignore non-JSON error responses.
    }
    return fallback;
  };

  const loadChats = useCallback(async (isCancelled?: () => boolean) => {
    setIsChatsLoading(true);
    try {
      const response = await fetch("/api/chats");

      if (!response.ok) {
        const message = await readErrorMessage(
          response,
          "Failed to load chats"
        );
        if (!isCancelled?.()) {
          setErrorBanner(message);
          setLoadFailed(true);
        }
        console.warn("Failed to load chats:", message);
        return;
      }

      const data = await response.json();
      if (isCancelled?.()) return;

      setChats(data);
      setErrorBanner(null);
      setLoadFailed(false);

      if (data.length > 0) {
        setActiveChatId(data[0]._id);
      }
    } catch (error) {
      if (!isCancelled?.()) {
        setErrorBanner("Failed to load chats. Please try again.");
        setLoadFailed(true);
      }
      console.warn("Failed to load chats:", error);
    } finally {
      if (!isCancelled?.()) {
        setIsChatsLoading(false);
      }
    }
  }, []);

  // Load chats from backend
  useEffect(() => {
    let cancelled = false;
    loadChats(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadChats]);

  const activeChat = chats.find((chat) => chat._id === activeChatId);
  const messages = activeChat?.messages ?? [];

  // Create new chat
  const handleNewChat = async () => {
    if (isLoading) return;

    try {
      const response = await fetch("/api/chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New Chat" }),
      });

      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, "Failed to create chat")
        );
      }

      const newChat = await response.json();

      setChats((currentChats) => [newChat, ...currentChats]);
      setActiveChatId(newChat._id);
      setIsSidebarOpen(false);
      setErrorBanner(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to create chat";
      setErrorBanner(message);
      console.warn("Failed to create chat:", error);
    }
  };

  // Select chat
  const handleSelectChat = (chatId: string) => {
    if (isLoading) return;

    setActiveChatId(chatId);
    setIsSidebarOpen(false);
  };

  // Update chat in MongoDB
  const updateChat = async (
    chatId: string,
    updates: { title?: string; messages?: Message[] }
  ) => {
    const response = await fetch(`/api/chats/${chatId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });

    if (!response.ok) {
      throw new Error("Failed to update chat");
    }

    const updatedChat = await response.json();

    setChats((currentChats) =>
      currentChats.map((chat) => (chat._id === chatId ? updatedChat : chat))
    );

    return updatedChat;
  };

  // Delete chat
  const handleDeleteChat = async (chatId: string) => {
    if (isLoading) return;

    try {
      const response = await fetch(`/api/chats/${chatId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, "Failed to delete chat")
        );
      }

      setChats((currentChats) =>
        currentChats.filter((chat) => chat._id !== chatId)
      );

      if (activeChatId === chatId) {
        const remainingChats = chats.filter((chat) => chat._id !== chatId);

        setActiveChatId(
          remainingChats.length > 0 ? remainingChats[0]._id : null
        );
      }
      setErrorBanner(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to delete chat";
      setErrorBanner(message);
      console.warn("Failed to delete chat:", error);
    }
  };

  // Rename chat
  const handleRenameChat = async (chatId: string, title: string) => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    try {
      await updateChat(chatId, { title: trimmedTitle });
      setErrorBanner(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to rename chat";
      setErrorBanner(message);
      console.warn("Failed to rename chat:", error);
    }
  };

  // Send message
  const handleSend = async (content: string) => {
    if (isLoading) return;

    setErrorBanner(null);
    let chatId = activeChatId;

    try {
      // Create chat if none exists
      if (!chatId) {
        const createResponse = await fetch("/api/chats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: content.slice(0, 40) }),
        });

        if (!createResponse.ok) {
          throw new Error(
            await readErrorMessage(createResponse, "Failed to create chat")
          );
        }

        const newChat = await createResponse.json();

        setChats((currentChats) => [newChat, ...currentChats]);
        setActiveChatId(newChat._id);

        chatId = newChat._id;
      }

      if (!chatId) return;

      const currentChat = chats.find((chat) => chat._id === chatId);
      const currentMessages = currentChat?.messages ?? [];

      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content,
      };

      const updatedMessages = [...currentMessages, userMessage];

      // Save user message
      await updateChat(chatId, { messages: updatedMessages });

      setIsLoading(true);

      const controller = new AbortController();
      setAbortController(controller);

      // Send message to AI backend
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: updatedMessages }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, "Failed to get AI response")
        );
      }

      const data = await response.json();

      if (!data.message || typeof data.message !== "string") {
        throw new Error("Invalid AI response");
      }

      const assistantMessage: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.message,
      };

      const finalMessages = [...updatedMessages, assistantMessage];

      // Save complete conversation
      await updateChat(chatId, { messages: finalMessages });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }

      const message =
        error instanceof Error ? error.message : "Failed to send message";
      console.warn("Chat error:", error);

      if (error instanceof Error && error.message === "TOKEN_EXPIRED") {
        if (chatId) {
          try {
            const latestResponse = await fetch(`/api/chats/${chatId}`);
            const latestChat = await latestResponse.json();

            await updateChat(chatId, {
              messages: [
                ...latestChat.messages,
                {
                  id: crypto.randomUUID(),
                  role: "assistant",
                  content: "Your session has expired. Please log in again.",
                },
              ],
            });
          } catch (saveError) {
            console.warn("Failed to save token expiry message:", saveError);
          }
        }

        return;
      }

      setErrorBanner(message);
    } finally {
      setIsLoading(false);
      setAbortController(null);
    }
  };

  const handleStop = () => {
    abortController?.abort();
  };

  const handleClearChats = async () => {
    if (isLoading) return;

    const confirmed = window.confirm("Delete all chats?");
    if (!confirmed) return;

    try {
      const response = await fetch("/api/chats", { method: "DELETE" });

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("TOKEN_EXPIRED");
        }

        throw new Error(
          await readErrorMessage(response, "Failed to clear chats")
        );
      }

      setChats([]);
      setActiveChatId(null);
      setErrorBanner(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to clear chats";
      setErrorBanner(message);
      console.warn("Failed to clear chats:", error);
    }
  };

  if (isChatsLoading) {
    return (
      <div
        className="flex h-screen items-center justify-center text-[var(--text-primary)]"
        style={{ backgroundColor: "var(--bg-solid)" }}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center gap-3"
        >
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-solid)]" />
          <p className="text-xs font-medium tracking-wide text-[var(--text-muted)]">
            Loading conversations...
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div
      className="flex h-screen overflow-hidden text-[var(--text-primary)] antialiased"
      style={{ backgroundColor: "var(--bg-solid)" }}
    >
      <Sidebar
        chats={chats}
        activeChatId={activeChatId}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
        onRenameChat={handleRenameChat}
        onClearChats={handleClearChats}
      />

      <main
        className="relative flex min-w-0 flex-1 flex-col"
        style={{
          background: `linear-gradient(to bottom, var(--bg-app-from), var(--bg-app-via), var(--bg-app-to))`,
        }}
      >
        <Header onOpenSidebar={() => setIsSidebarOpen(true)} />

        {errorBanner && (
          <div
            role="alert"
            className="mx-3 mt-2 flex items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger)] sm:mx-6"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span className="truncate">{errorBanner}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {loadFailed && (
                <button
                  type="button"
                  onClick={() => loadChats()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)]/30 px-2 py-1 font-medium transition hover:bg-[var(--danger)]/10"
                >
                  <RotateCcw size={12} />
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                aria-label="Dismiss error"
                className="rounded-lg p-1 transition hover:bg-[var(--danger)]/10"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        <MessageList
          messages={messages}
          isLoading={isLoading}
          onSuggestionClick={(text) => handleSend(text)}
        />

        <ChatInput onSend={handleSend} disabled={isLoading} onStop={handleStop} />
      </main>
    </div>
  );
}

export default function ChatWindow() {
  return (
    <ThemeProvider>
      <ChatWindowInner />
    </ThemeProvider>
  );
}