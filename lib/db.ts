import { getMongoClient } from "@/lib/mongodb";

export async function getDatabase() {
  const client = await getMongoClient();

  if (!client) {
    return null;
  }

  return client.db("ai-chatbot");
}

export async function getChatsCollection() {
  const db = await getDatabase();

  if (!db) {
    return null;
  }

  return db.collection("chats");
}
