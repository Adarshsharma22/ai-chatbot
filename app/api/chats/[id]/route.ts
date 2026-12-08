import { ObjectId } from "mongodb";

import {
  deleteChatById,
  getChatById,
  updateChatById,
} from "@/lib/chat-store";
import { getOrCreateUserId } from "@/lib/session";
import type { Message } from "@/types/chat";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;

    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Invalid chat ID" }, { status: 400 });
    }

    const userId = await getOrCreateUserId();
    const chat = await getChatById(userId, id);

    if (!chat) {
      return Response.json({ error: "Chat not found" }, { status: 404 });
    }

    return Response.json(chat);
  } catch (error) {
    console.error("Failed to fetch chat:", error);

    return Response.json(
      { error: "Failed to fetch chat" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request, { params }: Params) {
  try {
    const { id } = await params;

    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Invalid chat ID" }, { status: 400 });
    }

    const userId = await getOrCreateUserId();
    const body = await request.json();

    const updates: { title?: string; messages?: Message[] } = {};
    if (typeof body?.title === "string") {
      updates.title = body.title;
    }
    if (Array.isArray(body?.messages)) {
      updates.messages = body.messages as Message[];
    }

    const result = await updateChatById(userId, id, updates);

    if (!result) {
      return Response.json({ error: "Chat not found" }, { status: 404 });
    }

    return Response.json(result);
  } catch (error) {
    console.error("Failed to update chat:", error);

    return Response.json(
      { error: "Failed to update chat" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const { id } = await params;

    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Invalid chat ID" }, { status: 400 });
    }

    const userId = await getOrCreateUserId();
    const deleted = await deleteChatById(userId, id);

    if (!deleted) {
      return Response.json({ error: "Chat not found" }, { status: 404 });
    }

    return Response.json({
      message: "Chat deleted successfully",
    });
  } catch (error) {
    console.error("Failed to delete chat:", error);

    return Response.json(
      { error: "Failed to delete chat" },
      { status: 500 }
    );
  }
}
