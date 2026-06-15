import fs from "fs";
import path from "path";
import { logger } from "./logger.js";

type DocWithId = { id: string };

let mongoClient: import("mongodb").MongoClient | null = null;
let mongoDb: import("mongodb").Db | null = null;

async function getMongoDB(): Promise<import("mongodb").Db | null> {
  const mongoUrl = process.env.MONGODB_URI || process.env.MONGODB_URL;
  if (!mongoUrl) return null;
  if (mongoDb) return mongoDb;

  try {
    const { MongoClient } = await import("mongodb");
    mongoClient = new MongoClient(mongoUrl);
    await mongoClient.connect();
    mongoDb = mongoClient.db("telegram_publisher");
    logger.info("Connected to MongoDB");
    return mongoDb;
  } catch (err) {
    logger.error({ err }, "Failed to connect to MongoDB — falling back to JSON store");
    mongoDb = null;
    mongoClient = null;
    return null;
  }
}

getMongoDB().catch(() => {});

const workspaceRoot = process.cwd().endsWith(path.join("artifacts", "api-server"))
  ? path.resolve(process.cwd(), "../..")
  : process.cwd();

const DATA_DIR = path.resolve(workspaceRoot, "artifacts/api-server/data");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function filePath(collection: string): string {
  return path.join(DATA_DIR, `${collection}.json`);
}

function readJson<T extends DocWithId>(collection: string): T[] {
  const fp = filePath(collection);
  if (!fs.existsSync(fp)) return [];
  try {
    return JSON.parse(fs.readFileSync(fp, "utf-8")) as T[];
  } catch {
    return [];
  }
}

function writeJson<T>(collection: string, data: T[]): void {
  fs.writeFileSync(filePath(collection), JSON.stringify(data, null, 2), "utf-8");
}

export function findAll<T extends DocWithId>(collection: string): T[] {
  return readJson<T>(collection);
}

export function findById<T extends DocWithId>(collection: string, id: string): T | undefined {
  return readJson<T>(collection).find((item) => item.id === id);
}

export function insertOne<T extends DocWithId>(collection: string, doc: T): T {
  const items = readJson<T>(collection);
  items.push(doc);
  writeJson(collection, items);
  getMongoDB().then((db) => {
    if (!db) return;
    const { _id, ...rest } = doc as Record<string, unknown>;
    void _id;
    db.collection(collection).replaceOne({ id: doc.id }, rest, { upsert: true }).catch(() => {});
  });
  return doc;
}

export function updateOne<T extends DocWithId>(
  collection: string,
  id: string,
  updates: Partial<T>
): T | null {
  const items = readJson<T>(collection);
  const idx = items.findIndex((item) => item.id === id);
  if (idx === -1) return null;
  items[idx] = { ...items[idx], ...updates };
  writeJson(collection, items);
  getMongoDB().then((db) => {
    if (!db) return;
    db.collection(collection).updateOne({ id }, { $set: updates }).catch(() => {});
  });
  return items[idx];
}

export function deleteOne(collection: string, id: string): boolean {
  const items = readJson<DocWithId>(collection);
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return false;
  writeJson(collection, next);
  getMongoDB().then((db) => {
    if (!db) return;
    db.collection(collection).deleteOne({ id }).catch(() => {});
  });
  return true;
}

export async function syncFromMongoDB(): Promise<void> {
  const db = await getMongoDB();
  if (!db) return;

  const collections = ["sessions", "groups", "bots", "ads", "publish_logs", "ai_messages", "scout_reports", "ai_keys"];
  for (const col of collections) {
    try {
      const docs = await db.collection(col).find({}, { projection: { _id: 0 } }).toArray();
      if (docs.length > 0) {
        writeJson(col, docs);
        logger.info({ collection: col, count: docs.length }, "Synced from MongoDB to JSON");
      }
    } catch (err) {
      logger.warn({ col, err }, "Failed to sync collection from MongoDB");
    }
  }
}

export function generateId(): string {
  return crypto.randomUUID();
}

export function now(): string {
  return new Date().toISOString();
}

const mongoUrl = process.env.MONGODB_URI || process.env.MONGODB_URL;
logger.info({ dataDir: DATA_DIR, mongoEnabled: !!mongoUrl }, "Store initialized");
