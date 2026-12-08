import { createChat, deleteAllChats, listChats } from "@/lib/chat-store";
import { getOrCreateUserId } from "@/lib/session";

export async function GET() {
  try {
    const userId = await getOrCreateUserId();
    const results = await listChats(userId);

    return Response.json(results);
  } catch (error) {
    console.error("Failed to fetch chats:", error);

    return Response.json(
      {
        error: "Failed to fetch chats",
      },
      {
        status: 500,
      }
    );
  }
}

export async function POST(request: Request) {
  try {
    const userId = await getOrCreateUserId();
    const body = await request.json();
    const title =
      typeof body?.title === "string" && body.title.trim()
        ? body.title
        : "New Chat";

    const chat = await createChat(userId, title);

    return Response.json(
      {
        id: chat._id,
        ...chat,
      },
      {
        status: 201,
      }
    );
  } catch (error) {
    console.error("Failed to create chat:", error);

    return Response.json(
      {
        error: "Failed to create chat",
      },
      {
        status: 500,
      }
    );
  }
}

export async function DELETE() {
  try {
    const userId = await getOrCreateUserId();
    await deleteAllChats(userId);

    return Response.json({
      message: "All chats deleted successfully",
    });
  } catch (error) {
    console.error("Failed to delete all chats:", error);

    return Response.json(
      {
        error: "Failed to delete all chats",
      },
      {
        status: 500,
      }
    );
  }
}
