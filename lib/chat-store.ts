import fs from "fs";
import os from "os";
import path from "path";
import { ObjectId, type Collection, type Document } from "mongodb";

import { getChatsCollection } from "@/lib/db";
import type { Message } from "@/types/chat";

export type ChatRecord = {
  _id: string;
  userId: string;
  title: string;
  messages: Message[];
  createdAt: Date | string;
  updatedAt: Date | string;
};

type ChatUpdateInput = {
  title?: string;
  messages?: Message[];
};

const FALLBACK_FILE = path.join(os.tmpdir(), "ai-chatbot-dev-chats.json");

declare global {
  var _localChatsFallback: ChatRecord[] | undefined;
  var _warnedMongoFallback: boolean | undefined;
}

function loadFallbackChats(): ChatRecord[] {
  if (global._localChatsFallback) {
    return global._localChatsFallback;
  }

  try {
    if (fs.existsSync(FALLBACK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FALLBACK_FILE, "utf8"));
      if (Array.isArray(parsed)) {
        global._localChatsFallback = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore unreadable temp cache and start with an empty in-memory list.
  }

  global._localChatsFallback = [];
  return global._localChatsFallback;
}

function saveFallbackChats(chats: ChatRecord[]): void {
  global._localChatsFallback = chats;
  try {
    fs.writeFileSync(FALLBACK_FILE, JSON.stringify(chats), "utf8");
  } catch {
    // Keep operating in memory if temp directory write fails.
  }
}

function warnFallbackOnce(error?: unknown): void {
  if (global._warnedMongoFallback) {
    return;
  }
  global._warnedMongoFallback = true;
  const reason =
    error instanceof Error ? error.message : "MONGODB_URI is not configured";
  console.warn(
    `[chat-store] MongoDB unavailable (${reason}); using local dev fallback storage.`
  );
}

function serializeMongoChat(doc: Document): ChatRecord {
  return {
    _id: String(doc._id),
    userId: String(doc.userId ?? ""),
    title: String(doc.title ?? "New Chat"),
    messages: Array.isArray(doc.messages) ? (doc.messages as Message[]) : [],
    createdAt: doc.createdAt instanceof Date ? doc.createdAt : String(doc.createdAt ?? ""),
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt : String(doc.updatedAt ?? ""),
  };
}

/**
 * Runs a MongoDB operation when available; in non-production environments,
 * falls back to local dev storage if MongoDB is unconfigured or unreachable.
 */
async function withStorage<T>(
  mongoOp: (collection: Collection<Document>) => Promise<T>,
  fallbackOp: () => T
): Promise<T> {
  const canFallback = process.env.NODE_ENV !== "production";

  try {
    const collection = await getChatsCollection();
    if (collection) {
      return await mongoOp(collection);
    }

    if (!canFallback) {
      throw new Error("MongoDB is not configured");
    }

    warnFallbackOnce();
    return fallbackOp();
  } catch (error) {
    if (!canFallback) {
      throw error;
    }

    warnFallbackOnce(error);
    return fallbackOp();
  }
}

export async function listChats(userId: string): Promise<ChatRecord[]> {
  return withStorage(
    async (chats) => {
      const results = await chats
        .find({ userId })
        .sort({ updatedAt: -1 })
        .toArray();
      return results.map(serializeMongoChat);
    },
    () =>
      loadFallbackChats()
        .filter((chat) => chat.userId === userId)
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        )
  );
}

export async function createChat(
  userId: string,
  title = "New Chat"
): Promise<ChatRecord> {
  const now = new Date();

  return withStorage(
    async (chats) => {
      const chat = {
        userId,
        title,
        messages: [] as Message[],
        createdAt: now,
        updatedAt: now,
      };
      const result = await chats.insertOne(chat);
      return {
        ...chat,
        _id: result.insertedId.toHexString(),
      };
    },
    () => {
      const chats = loadFallbackChats();
      const chat: ChatRecord = {
        _id: new ObjectId().toHexString(),
        userId,
        title,
        messages: [],
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };
      saveFallbackChats([chat, ...chats]);
      return chat;
    }
  );
}

export async function deleteAllChats(userId: string): Promise<void> {
  return withStorage(
    async (chats) => {
      await chats.deleteMany({ userId });
    },
    () => {
      const chats = loadFallbackChats();
      saveFallbackChats(chats.filter((chat) => chat.userId !== userId));
    }
  );
}

export async function getChatById(
  userId: string,
  id: string
): Promise<ChatRecord | null> {
  return withStorage(
    async (chats) => {
      const chat = await chats.findOne({ _id: new ObjectId(id), userId });
      return chat ? serializeMongoChat(chat) : null;
    },
    () =>
      loadFallbackChats().find(
        (chat) => chat._id === id && chat.userId === userId
      ) ?? null
  );
}

export async function updateChatById(
  userId: string,
  id: string,
  updates: ChatUpdateInput
): Promise<ChatRecord | null> {
  const now = new Date();

  return withStorage(
    async (chats) => {
      const updateData: Record<string, unknown> = { updatedAt: now };

      if (typeof updates.title === "string") {
        updateData.title = updates.title;
      }

      if (Array.isArray(updates.messages)) {
        updateData.messages = updates.messages;
      }

      const result = await chats.findOneAndUpdate(
        { _id: new ObjectId(id), userId },
        { $set: updateData },
        { returnDocument: "after" }
      );

      return result ? serializeMongoChat(result) : null;
    },
    () => {
      const chats = loadFallbackChats();
      const index = chats.findIndex(
        (chat) => chat._id === id && chat.userId === userId
      );

      if (index === -1) {
        return null;
      }

      const updated: ChatRecord = {
        ...chats[index],
        ...(typeof updates.title === "string" ? { title: updates.title } : {}),
        ...(Array.isArray(updates.messages)
          ? { messages: updates.messages }
          : {}),
        updatedAt: now.toISOString(),
      };

      const nextChats = [...chats];
      nextChats[index] = updated;
      saveFallbackChats(nextChats);
      return updated;
    }
  );
}

export async function deleteChatById(
  userId: string,
  id: string
): Promise<boolean> {
  return withStorage(
    async (chats) => {
      const result = await chats.deleteOne({ _id: new ObjectId(id), userId });
      return result.deletedCount > 0;
    },
    () => {
      const chats = loadFallbackChats();
      const remaining = chats.filter(
        (chat) => !(chat._id === id && chat.userId === userId)
      );

      if (remaining.length === chats.length) {
        return false;
      }

      saveFallbackChats(remaining);
      return true;
    }
  );
}
