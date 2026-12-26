import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  AuthenticatedRequest,
  requireAuth,
  requirePlatformAdmin,
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { publicUserSelect } from '../utils/jwt.js';

const router = Router();
router.use(requireAuth, requirePlatformAdmin);

const updateUserRoleSchema = z.object({
  role: z.enum(['USER', 'PLATFORM_ADMIN']),
});

router.get('/overview', async (_req: AuthenticatedRequest, res: Response) => {
  const [
    usersCount,
    onlineUsersCount,
    workspacesCount,
    channelsCount,
    messagesCount,
    attachmentsCount,
    callsCount,
    activeCallsCount,
    transcriptsCount,
    summariesCount,
    recentCalls,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { status: 'ONLINE' } }),
    prisma.workspace.count(),
    prisma.channel.count(),
    prisma.message.count({ where: { deletedAt: null } }),
    prisma.attachment.count(),
    prisma.call.count(),
    prisma.call.count({ where: { status: 'ACTIVE' } }),
    prisma.meetingTranscript.count(),
    prisma.meetingSummary.count(),
    prisma.call.findMany({
      include: {
        host: { select: { id: true, name: true, email: true } },
        _count: { select: { participants: true, transcripts: true, summaries: true } },
      },
      orderBy: { startedAt: 'desc' },
      take: 10,
    }),
  ]);

  const mem = process.memoryUsage();

  res.json({
    stats: {
      usersCount,
      onlineUsersCount,
      workspacesCount,
      channelsCount,
      messagesCount,
      attachmentsCount,
      callsCount,
      activeCallsCount,
      transcriptsCount,
      summariesCount,
    },
    health: {
      status: 'HEALTHY',
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      nodeVersion: process.version,
      database: 'CONNECTED',
      timestamp: new Date().toISOString(),
    },
    recentCalls,
  });
});

router.get('/users', async (_req: AuthenticatedRequest, res: Response) => {
  const users = await prisma.user.findMany({
    select: {
      ...publicUserSelect,
      _count: {
        select: {
          workspaceMembers: true,
          messages: true,
          initiatedCalls: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ users });
});

router.patch(
  '/users/:userId/role',
  validateBody(updateUserRoleSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = String(req.params.userId);
    const { role } = req.body as z.infer<typeof updateUserRoleSchema>;

    if (userId === req.user!.id && role !== 'PLATFORM_ADMIN') {
      res.status(400).json({ error: 'You cannot remove your own platform admin role' });
      return;
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { role },
      select: publicUserSelect,
    });

    res.json({ user });
  },
);

router.get('/workspaces', async (_req: AuthenticatedRequest, res: Response) => {
  const workspaces = await prisma.workspace.findMany({
    include: {
      owner: { select: { id: true, name: true, email: true } },
      _count: { select: { members: true, channels: true, calls: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ workspaces });
});

router.get('/report', async (_req: AuthenticatedRequest, res: Response) => {
  const [users, workspaces, calls] = await Promise.all([
    prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, status: true, createdAt: true },
    }),
    prisma.workspace.findMany({
      include: { _count: { select: { members: true, channels: true, calls: true } } },
    }),
    prisma.call.findMany({
      include: {
        host: { select: { name: true } },
        _count: { select: { participants: true, transcripts: true, summaries: true } },
      },
      orderBy: { startedAt: 'desc' },
    }),
  ]);

  res.json({
    generatedAt: new Date().toISOString(),
    totals: {
      users: users.length,
      workspaces: workspaces.length,
      meetings: calls.length,
    },
    users,
    workspaces,
    calls,
  });
});

export default router;
