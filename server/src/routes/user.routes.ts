import { Router, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { publicUserSelect } from '../utils/jwt.js';

const router = Router();
router.use(requireAuth);

router.get('/search', async (req: AuthenticatedRequest, res: Response) => {
  const query = String(req.query.q ?? '').trim();
  if (!query) {
    res.json({ users: [] });
    return;
  }

  const users = await prisma.user.findMany({
    where: {
      AND: [
        { id: { not: req.user!.id } },
        {
          OR: [
            { name: { contains: query } },
            { email: { contains: query } },
          ],
        },
      ],
    },
    select: publicUserSelect,
    take: 15,
  });

  res.json({ users });
});

export default router;
