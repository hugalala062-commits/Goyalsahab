import { Router } from "express";
import { db } from "@workspace/db";
import { messageStats, voiceSessionLogs, memberEvents } from "@workspace/db";
import { eq, and, gte, desc, sum, count, sql } from "drizzle-orm";

const router = Router();

// ── Overview ──────────────────────────────────────────────────────────────────
// GET /api/stats/overview/:guildId
router.get("/overview/:guildId", async (req, res) => {
  const { guildId } = req.params;
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const sinceStr = since.toISOString().slice(0, 10);

  const [msgs, voice, members] = await Promise.all([
    db
      .select({ total: sum(messageStats.count) })
      .from(messageStats)
      .where(and(eq(messageStats.guildId, guildId), gte(messageStats.date, sinceStr))),
    db
      .select({ total: sum(voiceSessionLogs.durationMinutes) })
      .from(voiceSessionLogs)
      .where(eq(voiceSessionLogs.guildId, guildId)),
    db
      .select({
        joins: count(sql`CASE WHEN ${memberEvents.type} = 'join' THEN 1 END`),
        leaves: count(sql`CASE WHEN ${memberEvents.type} = 'leave' THEN 1 END`),
      })
      .from(memberEvents)
      .where(and(eq(memberEvents.guildId, guildId), gte(memberEvents.createdAt, since))),
  ]);

  res.json({
    messages30d: Number(msgs[0]?.total ?? 0),
    voiceMinutesTotal: Number(voice[0]?.total ?? 0),
    joins30d: Number(members[0]?.joins ?? 0),
    leaves30d: Number(members[0]?.leaves ?? 0),
  });
});

// ── Messages per day ───────────────────────────────────────────────────────────
// GET /api/stats/messages/daily/:guildId?days=30
router.get("/messages/daily/:guildId", async (req, res) => {
  const { guildId } = req.params;
  const days = Math.min(Number(req.query["days"] ?? 30), 90);
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceStr = since.toISOString().slice(0, 10);

  const rows = await db
    .select({
      date: messageStats.date,
      total: sum(messageStats.count),
    })
    .from(messageStats)
    .where(and(eq(messageStats.guildId, guildId), gte(messageStats.date, sinceStr)))
    .groupBy(messageStats.date)
    .orderBy(messageStats.date);

  res.json(rows.map((r) => ({ date: r.date, messages: Number(r.total ?? 0) })));
});

// ── Top channels by messages ───────────────────────────────────────────────────
// GET /api/stats/messages/channels/:guildId?limit=10&days=30
router.get("/messages/channels/:guildId", async (req, res) => {
  const { guildId } = req.params;
  const limit = Math.min(Number(req.query["limit"] ?? 10), 25);
  const days = Math.min(Number(req.query["days"] ?? 30), 90);
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceStr = since.toISOString().slice(0, 10);

  const rows = await db
    .select({
      channelId: messageStats.channelId,
      total: sum(messageStats.count),
    })
    .from(messageStats)
    .where(and(eq(messageStats.guildId, guildId), gte(messageStats.date, sinceStr)))
    .groupBy(messageStats.channelId)
    .orderBy(desc(sum(messageStats.count)))
    .limit(limit);

  res.json(rows.map((r) => ({ channelId: r.channelId, messages: Number(r.total ?? 0) })));
});

// ── Top users by messages ─────────────────────────────────────────────────────
// GET /api/stats/messages/users/:guildId?limit=10&days=30
router.get("/messages/users/:guildId", async (req, res) => {
  const { guildId } = req.params;
  const limit = Math.min(Number(req.query["limit"] ?? 10), 25);
  const days = Math.min(Number(req.query["days"] ?? 30), 90);
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceStr = since.toISOString().slice(0, 10);

  const rows = await db
    .select({
      userId: messageStats.userId,
      total: sum(messageStats.count),
    })
    .from(messageStats)
    .where(and(eq(messageStats.guildId, guildId), gte(messageStats.date, sinceStr)))
    .groupBy(messageStats.userId)
    .orderBy(desc(sum(messageStats.count)))
    .limit(limit);

  res.json(rows.map((r) => ({ userId: r.userId, messages: Number(r.total ?? 0) })));
});

// ── Voice leaderboard ─────────────────────────────────────────────────────────
// GET /api/stats/voice/:guildId?limit=10
router.get("/voice/:guildId", async (req, res) => {
  const { guildId } = req.params;
  const limit = Math.min(Number(req.query["limit"] ?? 10), 25);

  const rows = await db
    .select({
      userId: voiceSessionLogs.userId,
      totalMinutes: sum(voiceSessionLogs.durationMinutes),
    })
    .from(voiceSessionLogs)
    .where(eq(voiceSessionLogs.guildId, guildId))
    .groupBy(voiceSessionLogs.userId)
    .orderBy(desc(sum(voiceSessionLogs.durationMinutes)))
    .limit(limit);

  res.json(rows.map((r) => ({ userId: r.userId, minutes: Number(r.totalMinutes ?? 0) })));
});

// ── Member growth ─────────────────────────────────────────────────────────────
// GET /api/stats/members/growth/:guildId?days=30
router.get("/members/growth/:guildId", async (req, res) => {
  const { guildId } = req.params;
  const days = Math.min(Number(req.query["days"] ?? 30), 90);
  const since = new Date();
  since.setDate(since.getDate() - days);

  const rows = await db
    .select({
      date: sql<string>`DATE(${memberEvents.createdAt})`,
      type: memberEvents.type,
      total: count(),
    })
    .from(memberEvents)
    .where(and(eq(memberEvents.guildId, guildId), gte(memberEvents.createdAt, since)))
    .groupBy(sql`DATE(${memberEvents.createdAt})`, memberEvents.type)
    .orderBy(sql`DATE(${memberEvents.createdAt})`);

  // Pivot joins vs leaves by date
  const byDate = new Map<string, { date: string; joins: number; leaves: number }>();
  for (const row of rows) {
    const entry = byDate.get(row.date) ?? { date: row.date, joins: 0, leaves: 0 };
    if (row.type === "join") entry.joins = Number(row.total);
    else entry.leaves = Number(row.total);
    byDate.set(row.date, entry);
  }

  res.json([...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)));
});

// ── Per-user stats ─────────────────────────────────────────────────────────────
// GET /api/stats/user/:guildId/:userId
router.get("/user/:guildId/:userId", async (req, res) => {
  const { guildId, userId } = req.params;

  const [msgs, voice, msgPerDay] = await Promise.all([
    db
      .select({ total: sum(messageStats.count) })
      .from(messageStats)
      .where(and(eq(messageStats.guildId, guildId), eq(messageStats.userId, userId))),
    db
      .select({ total: sum(voiceSessionLogs.durationMinutes) })
      .from(voiceSessionLogs)
      .where(and(eq(voiceSessionLogs.guildId, guildId), eq(voiceSessionLogs.userId, userId))),
    db
      .select({ date: messageStats.date, total: sum(messageStats.count) })
      .from(messageStats)
      .where(and(eq(messageStats.guildId, guildId), eq(messageStats.userId, userId)))
      .groupBy(messageStats.date)
      .orderBy(messageStats.date)
      .limit(30),
  ]);

  res.json({
    userId,
    totalMessages: Number(msgs[0]?.total ?? 0),
    totalVoiceMinutes: Number(voice[0]?.total ?? 0),
    msgPerDay: msgPerDay.map((r) => ({ date: r.date, messages: Number(r.total ?? 0) })),
  });
});

export default router;
