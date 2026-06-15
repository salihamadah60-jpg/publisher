import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import sessionsRouter from "./sessions.js";
import groupsRouter from "./groups.js";
import botsRouter from "./bots.js";
import adsRouter from "./ads.js";
import publishRouter from "./publish.js";
import aiRouter from "./ai.js";
import aiKeysRouter from "./ai-keys.js";
import scoutRouter from "./scout.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(sessionsRouter);
router.use(groupsRouter);
router.use(botsRouter);
router.use(adsRouter);
router.use(publishRouter);
router.use(aiRouter);
router.use(aiKeysRouter);
router.use(scoutRouter);

export default router;
