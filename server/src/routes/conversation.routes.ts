import { Router, Response } from 'express';
import { Server } from 'socket.io';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { publicUserSelect } from '../utils/jwt.js';

const router = Router();
router.use(requireAuth);

const directConversationSchema = z.object({
  targetUserId: z.string().min(1),
});

const groupConversationSchema = z.object({
  title: z.string().trim().min(2, 'Group name must be at least 2 characters').max(80),
  memberIds: z.array(z.string().min(1)).min(1, 'Select at least one member'),
});

const sendMessageSchema = z.object({
  content: z.string().trim().max(4000).default(''),
  replyToId: z.string().optional().nullable(),
  attachments: z
    .array(
      z.object({
        fileName: z.string().min(1),
        originalName: z.string().min(1),
        mimeType: z.string().min(1),
        sizeBytes: z.number().int().positive(),
      }),
    )
    .max(5)
    .optional(),
});

const editMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(4000),
});

const reactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

const messageInclude = {
  sender: { select: publicUserSelect },
  attachments: true,
  reads: {
    include: { user: { select: { id: true, name: true } } },
  },
  replyTo: {
    select: {
      id: true,
      content: true,
      deletedAt: true,
      sender: { select: { id: true, name: true } },
    },
  },
} as const;

async function ensureConversationMember(conversationId: string, userId: string) {
  return prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
}

function getSocketServer(req: AuthenticatedRequest): Server | undefined {
  return req.app.locals.io as Server | undefined;
}

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;

  const memberships = await prisma.conversationMember.findMany({
    where: {
      userId,
      conversation: { type: { in: ['DIRECT', 'GROUP'] } },
    },
    include: {
      conversation: {
        include: {
          members: {
            include: { user: { select: publicUserSelect } },
          },
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: {
              sender: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
    orderBy: { conversation: { updatedAt: 'desc' } },
  });

  const conversations = await Promise.all(
    memberships.map(async (m) => {
      const unreadCount = await prisma.message.count({
        where: {
          conversationId: m.conversationId,
          senderId: { not: userId },
          deletedAt: null,
          reads: { none: { userId } },
        },
      });
      return {
        ...m.conversation,
        lastMessage: m.conversation.messages[0] ?? null,
        unreadCount,
      };
    }),
  );

  res.json({ conversations });
});

router.post(
  '/direct',
  validateBody(directConversationSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const { targetUserId } = req.body as z.infer<typeof directConversationSchema>;

    if (targetUserId === userId) {
      res.status(400).json({ error: 'Cannot create a direct conversation with yourself' });
      return;
    }

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const existing = await prisma.conversation.findFirst({
      where: {
        type: 'DIRECT',
        AND: [
          { members: { some: { userId } } },
          { members: { some: { userId: targetUserId } } },
        ],
      },
      include: {
        members: { include: { user: { select: publicUserSelect } } },
      },
    });

    if (existing) {
      res.json({ conversation: existing });
      return;
    }

    const conversation = await prisma.conversation.create({
      data: {
        type: 'DIRECT',
        members: {
          create: [
            { userId, role: 'MEMBER' },
            { userId: targetUserId, role: 'MEMBER' },
          ],
        },
      },
      include: {
        members: { include: { user: { select: publicUserSelect } } },
      },
    });

    const io = getSocketServer(req);
    io?.to(`user:${targetUserId}`).emit('conversation:new', { conversation });

    res.status(201).json({ conversation });
  },
);

router.post(
  '/group',
  validateBody(groupConversationSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const { title, memberIds } = req.body as z.infer<typeof groupConversationSchema>;

    const uniqueMemberIds = Array.from(new Set([userId, ...memberIds]));

    const conversation = await prisma.conversation.create({
      data: {
        type: 'GROUP',
        title,
        members: {
          create: uniqueMemberIds.map((id) => ({
            userId: id,
            role: id === userId ? 'ADMIN' : 'MEMBER',
          })),
        },
      },
      include: {
        members: { include: { user: { select: publicUserSelect } } },
      },
    });

    const io = getSocketServer(req);
    for (const id of uniqueMemberIds) {
      if (id !== userId) {
        io?.to(`user:${id}`).emit('conversation:new', { conversation });
      }
    }

    res.status(201).json({ conversation });
  },
);

router.get('/:conversationId/messages', async (req: AuthenticatedRequest, res: Response) => {
  const conversationId = String(req.params.conversationId);
  const query = String(req.query.q ?? '').trim();

  const member = await ensureConversationMember(conversationId, req.user!.id);
  if (!member) {
    res.status(403).json({ error: 'You do not have access to this conversation' });
    return;
  }

  const messages = await prisma.message.findMany({
    where: {
      conversationId,
      ...(query ? { content: { contains: query }, deletedAt: null } : {}),
    },
    include: messageInclude,
    orderBy: { createdAt: 'asc' },
    take: 100,
  });

  res.json({ messages });
});

router.post(
  '/:conversationId/messages',
  validateBody(sendMessageSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const conversationId = String(req.params.conversationId);
    const userId = req.user!.id;
    const { content, replyToId, attachments } = req.body as z.infer<typeof sendMessageSchema>;

    if (!content && (!attachments || attachments.length === 0)) {
      res.status(400).json({ error: 'Message content or at least one attachment is required' });
      return;
    }

    const member = await ensureConversationMember(conversationId, userId);
    if (!member) {
      res.status(403).json({ error: 'You do not have access to this conversation' });
      return;
    }

    const messageType = attachments && attachments.length > 0 && !content ? 'FILE' : 'TEXT';

    const message = await prisma.message.create({
      data: {
        conversationId,
        senderId: userId,
        content: content || (attachments?.map((a) => a.originalName).join(', ') ?? ''),
        messageType,
        replyToId: replyToId || null,
        reads: {
          create: { userId },
        },
        ...(attachments && attachments.length > 0
          ? {
              attachments: {
                create: attachments.map((att) => ({
                  fileName: att.fileName,
                  originalName: att.originalName,
                  mimeType: att.mimeType,
                  sizeBytes: att.sizeBytes,
                  storagePath: att.fileName,
                })),
              },
            }
          : {}),
      },
      include: messageInclude,
    });

    await prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    const io = getSocketServer(req);
    io?.to(`conversation:${conversationId}`).emit('message:new', { message });

    // Generate real-time notifications for Direct Messages & @mentions
    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        members: { include: { user: { select: { id: true, name: true } } } },
      },
    });

    if (conversation) {
      const lowerContent = message.content.toLowerCase();
      for (const m of conversation.members) {
        if (m.userId === userId) continue;
        const firstName = m.user.name.split(' ')[0]?.toLowerCase() ?? '';
        const isMention =
          (firstName && lowerContent.includes(`@${firstName}`)) ||
          lowerContent.includes(`@${m.user.name.toLowerCase()}`);

        if (isMention || conversation.type === 'DIRECT') {
          const notif = await prisma.notification.create({
            data: {
              userId: m.userId,
              type: isMention ? 'MENTION' : 'MESSAGE',
              title: isMention
                ? `${req.user!.name} mentioned you`
                : `New message from ${req.user!.name}`,
              body: message.content.slice(0, 120),
            },
          });
          io?.to(`user:${m.userId}`).emit('notification:new', { notification: notif });
        }
      }
    }

    res.status(201).json({ message });
  },
);

router.patch(
  '/:conversationId/messages/:messageId',
  validateBody(editMessageSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const conversationId = String(req.params.conversationId);
    const messageId = String(req.params.messageId);
    const { content } = req.body as z.infer<typeof editMessageSchema>;

    const existing = await prisma.message.findUnique({ where: { id: messageId } });
    if (!existing || existing.conversationId !== conversationId) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    if (existing.senderId !== req.user!.id) {
      res.status(403).json({ error: 'You can only edit your own messages' });
      return;
    }
    if (existing.deletedAt) {
      res.status(400).json({ error: 'Cannot edit a deleted message' });
      return;
    }

    const message = await prisma.message.update({
      where: { id: messageId },
      data: { content, isEdited: true },
      include: messageInclude,
    });

    getSocketServer(req)?.to(`conversation:${conversationId}`).emit('message:updated', { message });
    res.json({ message });
  },
);

router.delete(
  '/:conversationId/messages/:messageId',
  async (req: AuthenticatedRequest, res: Response) => {
    const conversationId = String(req.params.conversationId);
    const messageId = String(req.params.messageId);

    const existing = await prisma.message.findUnique({ where: { id: messageId } });
    if (!existing || existing.conversationId !== conversationId) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }

    const convMember = await ensureConversationMember(conversationId, req.user!.id);
    const canDelete = existing.senderId === req.user!.id || convMember?.role === 'ADMIN';
    if (!canDelete) {
      res.status(403).json({ error: 'You do not have permission to delete this message' });
      return;
    }

    const message = await prisma.message.update({
      where: { id: messageId },
      data: {
        content: 'This message was deleted',
        deletedAt: new Date(),
      },
      include: messageInclude,
    });

    getSocketServer(req)?.to(`conversation:${conversationId}`).emit('message:deleted', { message });
    res.json({ message });
  },
);

router.post(
  '/:conversationId/messages/:messageId/reactions',
  validateBody(reactionSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const conversationId = String(req.params.conversationId);
    const messageId = String(req.params.messageId);
    const { emoji } = req.body as z.infer<typeof reactionSchema>;
    const userId = req.user!.id;

    const member = await ensureConversationMember(conversationId, userId);
    if (!member) {
      res.status(403).json({ error: 'Not a member of this conversation' });
      return;
    }

    const existing = await prisma.message.findUnique({ where: { id: messageId } });
    if (!existing || existing.conversationId !== conversationId || existing.deletedAt) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }

    let reactions: Record<string, string[]> = {};
    try {
      reactions = JSON.parse(existing.reactionsJson || '{}') as Record<string, string[]>;
    } catch {
      reactions = {};
    }

    const currentUsers = reactions[emoji] ?? [];
    if (currentUsers.includes(userId)) {
      const remaining = currentUsers.filter((id) => id !== userId);
      if (remaining.length === 0) {
        delete reactions[emoji];
      } else {
        reactions[emoji] = remaining;
      }
    } else {
      reactions[emoji] = [...currentUsers, userId];
    }

    const message = await prisma.message.update({
      where: { id: messageId },
      data: { reactionsJson: JSON.stringify(reactions) },
      include: messageInclude,
    });

    getSocketServer(req)?.to(`conversation:${conversationId}`).emit('message:updated', { message });
    res.json({ message });
  },
);

router.post('/:conversationId/read', async (req: AuthenticatedRequest, res: Response) => {
  const conversationId = String(req.params.conversationId);
  const userId = req.user!.id;

  const member = await ensureConversationMember(conversationId, userId);
  if (!member) {
    res.status(403).json({ error: 'Not a member of this conversation' });
    return;
  }

  const unreadMessages = await prisma.message.findMany({
    where: {
      conversationId,
      senderId: { not: userId },
      reads: { none: { userId } },
    },
    select: { id: true },
  });

  if (unreadMessages.length > 0) {
    for (const msg of unreadMessages) {
      await prisma.messageRead.upsert({
        where: { messageId_userId: { messageId: msg.id, userId } },
        update: {},
        create: { messageId: msg.id, userId },
      });
    }

    getSocketServer(req)?.to(`conversation:${conversationId}`).emit('messages:read', {
      conversationId,
      userId,
      userName: req.user!.name,
      messageIds: unreadMessages.map((m) => m.id),
    });
  }

  res.json({ markedCount: unreadMessages.length });
});

export default router;
