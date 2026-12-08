import { MongoClient } from "mongodb";

const options = {
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
};

const RETRY_COOLDOWN_MS = 30_000;

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _mongoRetryAfter: number | undefined;
}

/**
 * Returns a connected MongoClient when MONGODB_URI is configured and reachable.
 * Returns null if MONGODB_URI is missing or connection is currently in cooldown.
 */
export async function getMongoClient(): Promise<MongoClient | null> {
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    return null;
  }

  if (global._mongoRetryAfter && Date.now() < global._mongoRetryAfter) {
    return null;
  }

  if (process.env.NODE_ENV === "development") {
    if (!global._mongoClientPromise) {
      const client = new MongoClient(uri, options);
      global._mongoClientPromise = client.connect().catch((error) => {
        global._mongoClientPromise = undefined;
        global._mongoRetryAfter = Date.now() + RETRY_COOLDOWN_MS;
        throw error;
      });
    }

    return global._mongoClientPromise;
  }

  const client = new MongoClient(uri, options);
  return client.connect();
}
