import { Router, Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { publicUserSelect } from '../utils/jwt.js';

const router = Router();
router.use(requireAuth);

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(60),
  description: z.string().trim().max(240).optional(),
});

const joinWorkspaceSchema = z.object({
  inviteCode: z.string().trim().min(4).max(32),
});

const inviteMemberSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  role: z.enum(['ADMIN', 'MEMBER']).default('MEMBER'),
});

const updateMemberRoleSchema = z.object({
  role: z.enum(['ADMIN', 'MEMBER']),
});

const createChannelSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-zA-Z0-9-_ ]+$/, 'Channel name can only contain letters, numbers, spaces, - and _'),
  description: z.string().trim().max(200).optional(),
  type: z.enum(['PUBLIC', 'PRIVATE', 'ANNOUNCEMENT']).default('PUBLIC'),
});

function generateInviteCode(): string {
  return `CS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base || 'workspace'}-${suffix}`;
}

async function getMembership(workspaceId: string, userId: string) {
  return prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
}

function isAdminRole(role?: string | null): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

async function addUserToPublicWorkspaceChannels(workspaceId: string, userId: string) {
  const publicChannels = await prisma.channel.findMany({
    where: {
      workspaceId,
      type: { in: ['PUBLIC', 'ANNOUNCEMENT'] },
    },
    include: { conversation: true },
  });

  for (const channel of publicChannels) {
    if (!channel.conversation) continue;
    await prisma.conversationMember.upsert({
      where: {
        conversationId_userId: {
          conversationId: channel.conversation.id,
          userId,
        },
      },
      update: {},
      create: {
        conversationId: channel.conversation.id,
        userId,
        role: 'MEMBER',
      },
    });
  }
}

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId: req.user!.id },
    include: {
      workspace: {
        include: {
          channels: {
            include: { conversation: { select: { id: true } } },
            orderBy: { createdAt: 'asc' },
          },
          _count: { select: { members: true, channels: true } },
        },
      },
    },
    orderBy: { joinedAt: 'asc' },
  });

  const workspaces = memberships.map((m) => ({
    ...m.workspace,
    myRole: m.role,
  }));

  res.json({ workspaces });
});

router.post('/', validateBody(createWorkspaceSchema), async (req: AuthenticatedRequest, res: Response) => {
  const { name, description } = req.body as z.infer<typeof createWorkspaceSchema>;
  const userId = req.user!.id;

  const workspace = await prisma.workspace.create({
    data: {
      name,
      slug: slugify(name),
      description: description || null,
      inviteCode: generateInviteCode(),
      ownerId: userId,
      members: {
        create: { userId, role: 'OWNER' },
      },
    },
  });

  const defaultChannels = [
    { name: 'general', description: 'General team discussions', type: 'PUBLIC' },
    { name: 'announcements', description: 'Team updates and announcements', type: 'ANNOUNCEMENT' },
  ];

  for (const ch of defaultChannels) {
    await prisma.channel.create({
      data: {
        workspaceId: workspace.id,
        name: ch.name,
        description: ch.description,
        type: ch.type,
        createdById: userId,
        conversation: {
          create: {
            type: 'CHANNEL',
            title: `#${ch.name}`,
            members: {
              create: { userId, role: 'ADMIN' },
            },
          },
        },
      },
    });
  }

  const fullWorkspace = await prisma.workspace.findUnique({
    where: { id: workspace.id },
    include: {
      channels: {
        include: { conversation: { select: { id: true } } },
        orderBy: { createdAt: 'asc' },
      },
      _count: { select: { members: true, channels: true } },
    },
  });

  res.status(201).json({ workspace: { ...fullWorkspace, myRole: 'OWNER' } });
});

router.post('/join', validateBody(joinWorkspaceSchema), async (req: AuthenticatedRequest, res: Response) => {
  const { inviteCode } = req.body as z.infer<typeof joinWorkspaceSchema>;
  const userId = req.user!.id;

  const workspace = await prisma.workspace.findUnique({
    where: { inviteCode: inviteCode.toUpperCase() },
  });
  if (!workspace) {
    res.status(404).json({ error: 'Invalid workspace invite code' });
    return;
  }

  const existing = await getMembership(workspace.id, userId);
  if (existing) {
    res.status(409).json({ error: 'You are already a member of this workspace' });
    return;
  }

  await prisma.workspaceMember.create({
    data: { workspaceId: workspace.id, userId, role: 'MEMBER' },
  });
  await addUserToPublicWorkspaceChannels(workspace.id, userId);

  const fullWorkspace = await prisma.workspace.findUnique({
    where: { id: workspace.id },
    include: {
      channels: {
        include: { conversation: { select: { id: true } } },
        orderBy: { createdAt: 'asc' },
      },
      _count: { select: { members: true, channels: true } },
    },
  });

  res.json({ workspace: { ...fullWorkspace, myRole: 'MEMBER' } });
});

router.get('/:workspaceId', async (req: AuthenticatedRequest, res: Response) => {
  const workspaceId = String(req.params.workspaceId);
  const userId = req.user!.id;

  const membership = await getMembership(workspaceId, userId);
  if (!membership) {
    res.status(403).json({ error: 'You do not have access to this workspace' });
    return;
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    include: {
      members: {
        include: { user: { select: publicUserSelect } },
        orderBy: { joinedAt: 'asc' },
      },
      channels: {
        include: {
          conversation: {
            select: {
              id: true,
              members: { where: { userId }, select: { id: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const visibleChannels = workspace.channels
    .filter(
      (ch) =>
        ch.type !== 'PRIVATE' ||
        isAdminRole(membership.role) ||
        (ch.conversation?.members.length ?? 0) > 0,
    )
    .map(({ conversation, ...rest }) => ({
      ...rest,
      conversationId: conversation?.id ?? null,
    }));

  res.json({
    workspace: {
      ...workspace,
      channels: visibleChannels,
      myRole: membership.role,
    },
  });
});

router.post(
  '/:workspaceId/invite',
  validateBody(inviteMemberSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const { email, role } = req.body as z.infer<typeof inviteMemberSchema>;

    const actorMembership = await getMembership(workspaceId, req.user!.id);
    if (!actorMembership || !isAdminRole(actorMembership.role)) {
      res.status(403).json({ error: 'Only workspace owners or admins can invite members' });
      return;
    }

    const targetUser = await prisma.user.findUnique({
      where: { email },
      select: publicUserSelect,
    });
    if (!targetUser) {
      res.status(404).json({ error: 'No registered user found with that email' });
      return;
    }

    const existing = await getMembership(workspaceId, targetUser.id);
    if (existing) {
      res.status(409).json({ error: 'User is already a member of this workspace' });
      return;
    }

    const member = await prisma.workspaceMember.create({
      data: { workspaceId, userId: targetUser.id, role },
      include: { user: { select: publicUserSelect } },
    });
    await addUserToPublicWorkspaceChannels(workspaceId, targetUser.id);

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { name: true },
    });

    await prisma.notification.create({
      data: {
        userId: targetUser.id,
        type: 'WORKSPACE',
        title: `Added to ${workspace?.name ?? 'Workspace'}`,
        body: `${req.user!.name} added you as ${role}.`,
      },
    });

    res.status(201).json({ member });
  },
);

router.patch(
  '/:workspaceId/members/:memberUserId',
  validateBody(updateMemberRoleSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const memberUserId = String(req.params.memberUserId);
    const { role } = req.body as z.infer<typeof updateMemberRoleSchema>;

    const actorMembership = await getMembership(workspaceId, req.user!.id);
    if (!actorMembership || !isAdminRole(actorMembership.role)) {
      res.status(403).json({ error: 'Only workspace owners or admins can change roles' });
      return;
    }

    const targetMembership = await getMembership(workspaceId, memberUserId);
    if (!targetMembership) {
      res.status(404).json({ error: 'Workspace member not found' });
      return;
    }

    if (targetMembership.role === 'OWNER') {
      res.status(400).json({ error: 'Workspace owner role cannot be modified' });
      return;
    }

    const updated = await prisma.workspaceMember.update({
      where: { id: targetMembership.id },
      data: { role },
      include: { user: { select: publicUserSelect } },
    });

    res.json({ member: updated });
  },
);

router.post(
  '/:workspaceId/channels',
  validateBody(createChannelSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const { name, description, type } = req.body as z.infer<typeof createChannelSchema>;
    const normalizedName = name.toLowerCase().replace(/\s+/g, '-');

    const actorMembership = await getMembership(workspaceId, req.user!.id);
    if (!actorMembership) {
      res.status(403).json({ error: 'Not a member of this workspace' });
      return;
    }

    if (type === 'ANNOUNCEMENT' && !isAdminRole(actorMembership.role)) {
      res.status(403).json({ error: 'Only owners or admins can create announcement channels' });
      return;
    }

    const existingChannel = await prisma.channel.findUnique({
      where: { workspaceId_name: { workspaceId, name: normalizedName } },
    });
    if (existingChannel) {
      res.status(409).json({ error: `Channel #${normalizedName} already exists` });
      return;
    }

    const workspaceMembers =
      type === 'PRIVATE'
        ? [{ userId: req.user!.id }]
        : await prisma.workspaceMember.findMany({
            where: { workspaceId },
            select: { userId: true },
          });

    const channel = await prisma.channel.create({
      data: {
        workspaceId,
        name: normalizedName,
        description: description || null,
        type,
        createdById: req.user!.id,
        conversation: {
          create: {
            type: 'CHANNEL',
            title: `#${normalizedName}`,
            members: {
              create: workspaceMembers.map((m) => ({
                userId: m.userId,
                role: m.userId === req.user!.id ? 'ADMIN' : 'MEMBER',
              })),
            },
          },
        },
      },
      include: { conversation: { select: { id: true } } },
    });

    res.status(201).json({
      channel: {
        ...channel,
        conversationId: channel.conversation?.id ?? null,
      },
    });
  },
);

export default router;
