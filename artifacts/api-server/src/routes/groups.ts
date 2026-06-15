import { Router, type IRouter } from "express";
import { findAll, findById, insertOne, deleteOne, generateId, now } from "../lib/store.js";
import { AddGroupBody, DeleteGroupParams } from "@workspace/api-zod";

const router: IRouter = Router();

export interface Group {
  id: string;
  telegramId?: string;
  groupId: string | null;
  groupName: string;
  groupUsername: string | null;
  canSendMessages: boolean;
  adminBots: string[];
  memberSessions: string[];
  membersCount: number | null;
  lastScanned: string | null;
  lastPosted: string | null;
  postCountToday: number;
  createdAt: string;
}

router.get("/groups", async (req, res): Promise<void> => {
  let groups = findAll<Group>("groups");

  // Filter by session if requested
  const sessionId = req.query.sessionId as string | undefined;
  if (sessionId) {
    groups = groups.filter(g => (g.memberSessions ?? []).includes(sessionId));
  }

  res.json(groups);
});

router.get("/groups/stats", async (req, res): Promise<void> => {
  const groups = findAll<Group>("groups");
  const activeSessions = new Set(groups.flatMap(g => g.memberSessions ?? []));
  res.json({
    total: groups.length,
    active: groups.filter((g) => g.canSendMessages).length,
    totalPostsToday: groups.reduce((sum, g) => sum + g.postCountToday, 0),
    uniqueSessions: activeSessions.size,
  });
});

router.post("/groups", async (req, res): Promise<void> => {
  const parsed = AddGroupBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const group: Group = {
    id: generateId(),
    telegramId: parsed.data.groupId ?? undefined,
    groupId: parsed.data.groupId ?? null,
    groupName: parsed.data.groupName,
    groupUsername: parsed.data.groupUsername ?? null,
    canSendMessages: true,
    adminBots: [],
    memberSessions: [],
    membersCount: null,
    lastScanned: null,
    lastPosted: null,
    postCountToday: 0,
    createdAt: now(),
  };

  insertOne("groups", group);
  req.log.info({ groupName: group.groupName }, "Group added manually");
  res.status(201).json(group);
});

router.delete("/groups/:id", async (req, res): Promise<void> => {
  const params = DeleteGroupParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const deleted = deleteOne("groups", params.data.id);
  if (!deleted) {
    res.status(404).json({ error: "المجموعة غير موجودة" });
    return;
  }

  res.sendStatus(204);
});

export default router;
