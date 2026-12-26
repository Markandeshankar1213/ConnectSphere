import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding ConnectSphere database...');

  const passwordHash = await bcrypt.hash('Password@123', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@connectsphere.dev' },
    update: {},
    create: {
      name: 'Aarav Sharma',
      email: 'admin@connectsphere.dev',
      passwordHash,
      bio: 'Project Lead & Full-Stack Developer',
      role: 'PLATFORM_ADMIN',
      status: 'ONLINE',
    },
  });

  const priya = await prisma.user.upsert({
    where: { email: 'priya@connectsphere.dev' },
    update: {},
    create: {
      name: 'Priya Verma',
      email: 'priya@connectsphere.dev',
      passwordHash,
      bio: 'UI/UX & Frontend Engineer',
      role: 'USER',
      status: 'ONLINE',
    },
  });

  const rohan = await prisma.user.upsert({
    where: { email: 'rohan@connectsphere.dev' },
    update: {},
    create: {
      name: 'Rohan Mehta',
      email: 'rohan@connectsphere.dev',
      passwordHash,
      bio: 'WebRTC & Backend Developer',
      role: 'USER',
      status: 'AWAY',
    },
  });

  const existingWorkspace = await prisma.workspace.findUnique({
    where: { slug: 'btech-it-major-project' },
  });

  if (!existingWorkspace) {
    const workspace = await prisma.workspace.create({
      data: {
        name: 'B.Tech IT Major Project',
        slug: 'btech-it-major-project',
        description: 'Central collaboration workspace for ConnectSphere team',
        inviteCode: 'CS-TEAM-2026',
        ownerId: admin.id,
        members: {
          create: [
            { userId: admin.id, role: 'OWNER' },
            { userId: priya.id, role: 'ADMIN' },
            { userId: rohan.id, role: 'MEMBER' },
          ],
        },
      },
    });

    const generalChannel = await prisma.channel.create({
      data: {
        workspaceId: workspace.id,
        name: 'general',
        description: 'General project discussion and daily standups',
        type: 'PUBLIC',
        createdById: admin.id,
        conversation: {
          create: {
            type: 'CHANNEL',
            title: '#general',
            members: {
              create: [
                { userId: admin.id, role: 'ADMIN' },
                { userId: priya.id, role: 'MEMBER' },
                { userId: rohan.id, role: 'MEMBER' },
              ],
            },
          },
        },
      },
      include: { conversation: true },
    });

    await prisma.channel.create({
      data: {
        workspaceId: workspace.id,
        name: 'announcements',
        description: 'Important milestones, deadlines, and release notes',
        type: 'ANNOUNCEMENT',
        createdById: admin.id,
        conversation: {
          create: {
            type: 'CHANNEL',
            title: '#announcements',
            members: {
              create: [
                { userId: admin.id, role: 'ADMIN' },
                { userId: priya.id, role: 'MEMBER' },
                { userId: rohan.id, role: 'MEMBER' },
              ],
            },
          },
        },
      },
    });

    if (generalChannel.conversation) {
      await prisma.message.create({
        data: {
          conversationId: generalChannel.conversation.id,
          senderId: admin.id,
          content: 'Welcome to ConnectSphere! Phase 1 foundation is ready for collaboration.',
          messageType: 'TEXT',
        },
      });
    }

    await prisma.notification.create({
      data: {
        userId: priya.id,
        type: 'WORKSPACE',
        title: 'Welcome to B.Tech IT Major Project',
        body: 'Aarav Sharma added you as Admin in B.Tech IT Major Project.',
      },
    });
  }

  console.log('Seed completed! Demo login: admin@connectsphere.dev / Password@123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
