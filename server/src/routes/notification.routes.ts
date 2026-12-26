import { Router, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;

  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    prisma.notification.count({
      where: { userId, isRead: false },
    }),
  ]);

  res.json({ notifications, unreadCount });
});

router.patch('/:id/read', async (req: AuthenticatedRequest, res: Response) => {
  const id = String(req.params.id);
  const existing = await prisma.notification.findUnique({ where: { id } });
  if (!existing || existing.userId !== req.user!.id) {
    res.status(404).json({ error: 'Notification not found' });
    return;
  }

  const notification = await prisma.notification.update({
    where: { id },
    data: { isRead: true },
  });

  res.json({ notification });
});

router.post('/read-all', async (req: AuthenticatedRequest, res: Response) => {
  await prisma.notification.updateMany({
    where: { userId: req.user!.id, isRead: false },
    data: { isRead: true },
  });
  res.json({ message: 'All notifications marked as read' });
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const id = String(req.params.id);
  const existing = await prisma.notification.findUnique({ where: { id } });
  if (!existing || existing.userId !== req.user!.id) {
    res.status(404).json({ error: 'Notification not found' });
    return;
  }

  await prisma.notification.delete({ where: { id } });
  res.json({ message: 'Notification deleted' });
});

export default router;
