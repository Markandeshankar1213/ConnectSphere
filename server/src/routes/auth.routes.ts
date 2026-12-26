import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { publicUserSelect, signAuthToken } from '../utils/jwt.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  bio: z.string().trim().max(240).nullable().optional(),
  avatarUrl: z.string().trim().url().nullable().or(z.literal('')).optional(),
  status: z.enum(['ONLINE', 'AWAY', 'BUSY', 'OFFLINE']).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

router.post('/register', validateBody(registerSchema), async (req, res: Response) => {
  const { name, email, password } = req.body as z.infer<typeof registerSchema>;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      status: 'ONLINE',
    },
    select: publicUserSelect,
  });

  const token = signAuthToken({ userId: user.id, email: user.email, role: user.role });
  res.status(201).json({ token, user });
});

router.post('/login', validateBody(loginSchema), async (req, res: Response) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;

  const userRecord = await prisma.user.findUnique({ where: { email } });
  if (!userRecord) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const passwordMatches = await bcrypt.compare(password, userRecord.passwordHash);
  if (!passwordMatches) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const user = await prisma.user.update({
    where: { id: userRecord.id },
    data: { status: 'ONLINE' },
    select: publicUserSelect,
  });

  const token = signAuthToken({ userId: user.id, email: user.email, role: user.role });
  res.json({ token, user });
});

router.post('/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (req.user) {
    await prisma.user.update({
      where: { id: req.user.id },
      data: { status: 'OFFLINE' },
    });
  }
  res.json({ message: 'Logged out successfully' });
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: publicUserSelect,
  });
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user });
});

router.patch(
  '/profile',
  requireAuth,
  validateBody(updateProfileSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const { name, bio, avatarUrl, status } = req.body as z.infer<typeof updateProfileSchema>;

    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(bio !== undefined ? { bio } : {}),
        ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl || null } : {}),
        ...(status !== undefined ? { status } : {}),
      },
      select: publicUserSelect,
    });

    res.json({ user });
  },
);

router.post(
  '/change-password',
  requireAuth,
  validateBody(changePasswordSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;

    const userRecord = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!userRecord) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const matches = await bcrypt.compare(currentPassword, userRecord.passwordHash);
    if (!matches) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: userRecord.id },
      data: { passwordHash },
    });

    res.json({ message: 'Password updated successfully' });
  },
);

export default router;
