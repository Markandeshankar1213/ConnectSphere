import { Router, Response } from 'express';
import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { publicUserSelect } from '../utils/jwt.js';

const router = Router();
router.use(requireAuth);

const createCallSchema = z.object({
  title: z.string().trim().min(2).max(100),
  callType: z.enum(['AUDIO', 'VIDEO', 'GROUP']).default('VIDEO'),
  workspaceId: z.string().optional().nullable(),
  conversationId: z.string().optional().nullable(),
});

function generateRoomCode(): string {
  return `MEET-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function getIO(req: AuthenticatedRequest): Server | undefined {
  return req.app.locals.io as Server | undefined;
}

const callInclude = {
  host: { select: publicUserSelect },
  participants: {
    include: { user: { select: publicUserSelect } },
    orderBy: { joinedAt: 'asc' as const },
  },
  _count: {
    select: { transcripts: true, summaries: true },
  },
};

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;

  const calls = await prisma.call.findMany({
    where: {
      OR: [
        { hostId: userId },
        { participants: { some: { userId } } },
        { workspace: { members: { some: { userId } } } },
        { conversation: { members: { some: { userId } } } },
      ],
    },
    include: callInclude,
    orderBy: { startedAt: 'desc' },
    take: 40,
  });

  res.json({ calls });
});

router.post('/', validateBody(createCallSchema), async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { title, callType, workspaceId, conversationId } = req.body as z.infer<
    typeof createCallSchema
  >;

  const roomCode = generateRoomCode();
  const call = await prisma.call.create({
    data: {
      roomCode,
      title,
      callType,
      status: 'ACTIVE',
      hostId: userId,
      workspaceId: workspaceId || null,
      conversationId: conversationId || null,
      participants: {
        create: {
          userId,
          role: 'HOST',
        },
      },
    },
    include: callInclude,
  });

  const io = getIO(req);

  if (conversationId) {
    const members = await prisma.conversationMember.findMany({
      where: { conversationId },
      select: { userId: true },
    });

    const sysMessage = await prisma.message.create({
      data: {
        conversationId,
        senderId: userId,
        content: `Started a ${callType.toLowerCase()} meeting: "${title}" (Room: ${roomCode})`,
        messageType: 'CALL_EVENT',
      },
      include: {
        sender: { select: publicUserSelect },
        attachments: true,
        reads: { include: { user: { select: { id: true, name: true } } } },
      },
    });

    io?.to(`conversation:${conversationId}`).emit('message:new', { message: sysMessage });

    for (const m of members) {
      if (m.userId === userId) continue;
      await prisma.notification.create({
        data: {
          userId: m.userId,
          type: 'CALL',
          title: `Incoming ${callType} Call`,
          body: `${req.user!.name} started "${title}"`,
          link: `?room=${roomCode}`,
        },
      });
      io?.to(`user:${m.userId}`).emit('call:incoming', {
        call,
        callerName: req.user!.name,
      });
    }
  }

  res.status(201).json({ call });
});

router.get('/:roomCode', async (req: AuthenticatedRequest, res: Response) => {
  const roomCode = String(req.params.roomCode).toUpperCase();
  const call = await prisma.call.findUnique({
    where: { roomCode },
    include: callInclude,
  });

  if (!call) {
    res.status(404).json({ error: 'Meeting room not found' });
    return;
  }

  res.json({ call });
});

router.post('/:roomCode/join', async (req: AuthenticatedRequest, res: Response) => {
  const roomCode = String(req.params.roomCode).toUpperCase();
  const userId = req.user!.id;

  const existingCall = await prisma.call.findUnique({ where: { roomCode } });
  if (!existingCall) {
    res.status(404).json({ error: 'Meeting room not found' });
    return;
  }
  if (existingCall.status === 'ENDED') {
    res.status(400).json({ error: 'This meeting has already ended' });
    return;
  }

  await prisma.callParticipant.upsert({
    where: { callId_userId: { callId: existingCall.id, userId } },
    update: { leftAt: null, joinedAt: new Date() },
    create: {
      callId: existingCall.id,
      userId,
      role: existingCall.hostId === userId ? 'HOST' : 'PARTICIPANT',
    },
  });

  const call = await prisma.call.findUnique({
    where: { id: existingCall.id },
    include: callInclude,
  });

  res.json({ call });
});

router.post('/:roomCode/leave', async (req: AuthenticatedRequest, res: Response) => {
  const roomCode = String(req.params.roomCode).toUpperCase();
  const userId = req.user!.id;

  const existingCall = await prisma.call.findUnique({ where: { roomCode } });
  if (!existingCall) {
    res.status(404).json({ error: 'Meeting room not found' });
    return;
  }

  await prisma.callParticipant
    .update({
      where: { callId_userId: { callId: existingCall.id, userId } },
      data: { leftAt: new Date() },
    })
    .catch(() => undefined);

  res.json({ message: 'Left meeting' });
});

router.post('/:roomCode/end', async (req: AuthenticatedRequest, res: Response) => {
  const roomCode = String(req.params.roomCode).toUpperCase();
  const userId = req.user!.id;

  const existingCall = await prisma.call.findUnique({ where: { roomCode } });
  if (!existingCall) {
    res.status(404).json({ error: 'Meeting room not found' });
    return;
  }
  if (existingCall.hostId !== userId && req.user!.role !== 'PLATFORM_ADMIN') {
    res.status(403).json({ error: 'Only the meeting host can end the meeting for everyone' });
    return;
  }

  const call = await prisma.call.update({
    where: { id: existingCall.id },
    data: { status: 'ENDED', endedAt: new Date() },
    include: callInclude,
  });

  await prisma.callParticipant.updateMany({
    where: { callId: existingCall.id, leftAt: null },
    data: { leftAt: new Date() },
  });

  getIO(req)?.to(`call:${roomCode}`).emit('call:ended', { roomCode });
  res.json({ call });
});

export default router;
