import { Server as HttpServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { verifyAuthToken } from '../utils/jwt.js';

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userName?: string;
}

interface CallPeerInfo {
  socketId: string;
  userId: string;
  userName: string;
  audioMuted: boolean;
  videoOff: boolean;
  screenSharing: boolean;
  handRaised: boolean;
}

const onlineUsers = new Map<string, Set<string>>();
const callRooms = new Map<string, Map<string, CallPeerInfo>>();

export function createSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.clientUrl,
      credentials: true,
    },
  });

  io.use(async (socket: AuthenticatedSocket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      next(new Error('Authentication required'));
      return;
    }

    try {
      const payload = verifyAuthToken(token);
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, name: true },
      });
      if (!user) {
        next(new Error('Invalid session'));
        return;
      }
      socket.userId = user.id;
      socket.userName = user.name;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  function leaveAllCallRooms(socket: AuthenticatedSocket) {
    for (const [roomCode, peers] of callRooms.entries()) {
      if (peers.has(socket.id)) {
        peers.delete(socket.id);
        socket.leave(`call:${roomCode}`);
        socket.to(`call:${roomCode}`).emit('call:peer-left', {
          socketId: socket.id,
          userId: socket.userId,
        });
        if (peers.size === 0) {
          callRooms.delete(roomCode);
        }
      }
    }
  }

  io.on('connection', async (socket: AuthenticatedSocket) => {
    const userId = socket.userId;
    if (!userId) return;

    const existingSockets = onlineUsers.get(userId) ?? new Set<string>();
    existingSockets.add(socket.id);
    onlineUsers.set(userId, existingSockets);

    socket.join(`user:${userId}`);
    await prisma.user
      .update({
        where: { id: userId },
        data: { status: 'ONLINE' },
      })
      .catch(() => undefined);

    io.emit('presence:update', { userId, status: 'ONLINE' });

    socket.on('workspace:join', (workspaceId: string) => {
      if (workspaceId) socket.join(`workspace:${workspaceId}`);
    });

    socket.on('conversation:join', async (conversationId: string) => {
      if (!conversationId) return;
      const member = await prisma.conversationMember.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
      });
      if (member) socket.join(`conversation:${conversationId}`);
    });

    socket.on('conversation:leave', (conversationId: string) => {
      if (conversationId) socket.leave(`conversation:${conversationId}`);
    });

    socket.on('typing:start', (conversationId: string) => {
      if (conversationId) {
        socket.to(`conversation:${conversationId}`).emit('typing:update', {
          conversationId,
          userId,
          userName: socket.userName ?? 'Someone',
          isTyping: true,
        });
      }
    });

    socket.on('typing:stop', (conversationId: string) => {
      if (conversationId) {
        socket.to(`conversation:${conversationId}`).emit('typing:update', {
          conversationId,
          userId,
          userName: socket.userName ?? 'Someone',
          isTyping: false,
        });
      }
    });

    // --- WebRTC Call Signaling ---
    socket.on(
      'call:join-room',
      (payload: { roomCode: string; audioMuted?: boolean; videoOff?: boolean }) => {
        const roomCode = payload.roomCode?.toUpperCase();
        if (!roomCode) return;

        leaveAllCallRooms(socket);
        socket.join(`call:${roomCode}`);

        const roomPeers = callRooms.get(roomCode) ?? new Map<string, CallPeerInfo>();
        const existingPeers = Array.from(roomPeers.values());

        const peerInfo: CallPeerInfo = {
          socketId: socket.id,
          userId,
          userName: socket.userName ?? 'Participant',
          audioMuted: Boolean(payload.audioMuted),
          videoOff: Boolean(payload.videoOff),
          screenSharing: false,
          handRaised: false,
        };
        roomPeers.set(socket.id, peerInfo);
        callRooms.set(roomCode, roomPeers);

        socket.emit('call:existing-peers', { peers: existingPeers });
        socket.to(`call:${roomCode}`).emit('call:peer-joined', { peer: peerInfo });
      },
    );

    socket.on('call:leave-room', () => {
      leaveAllCallRooms(socket);
    });

    socket.on(
      'webrtc:offer',
      (payload: { targetSocketId: string; offer: unknown; roomCode: string }) => {
        io.to(payload.targetSocketId).emit('webrtc:offer', {
          fromSocketId: socket.id,
          fromUserId: userId,
          fromUserName: socket.userName ?? 'Participant',
          offer: payload.offer,
          roomCode: payload.roomCode,
        });
      },
    );

    socket.on('webrtc:answer', (payload: { targetSocketId: string; answer: unknown }) => {
      io.to(payload.targetSocketId).emit('webrtc:answer', {
        fromSocketId: socket.id,
        answer: payload.answer,
      });
    });

    socket.on(
      'webrtc:ice-candidate',
      (payload: { targetSocketId: string; candidate: unknown }) => {
        io.to(payload.targetSocketId).emit('webrtc:ice-candidate', {
          fromSocketId: socket.id,
          candidate: payload.candidate,
        });
      },
    );

    socket.on(
      'call:media-state',
      async (payload: {
        roomCode: string;
        audioMuted?: boolean;
        videoOff?: boolean;
        screenSharing?: boolean;
        handRaised?: boolean;
      }) => {
        const roomCode = payload.roomCode?.toUpperCase();
        const roomPeers = roomCode ? callRooms.get(roomCode) : undefined;
        const peer = roomPeers?.get(socket.id);
        if (!peer) return;

        if (payload.audioMuted !== undefined) peer.audioMuted = payload.audioMuted;
        if (payload.videoOff !== undefined) peer.videoOff = payload.videoOff;
        if (payload.screenSharing !== undefined) peer.screenSharing = payload.screenSharing;
        if (payload.handRaised !== undefined) peer.handRaised = payload.handRaised;

        io.to(`call:${roomCode}`).emit('call:peer-media-updated', { peer });
      },
    );

    socket.on(
      'call:host-action',
      async (payload: {
        roomCode: string;
        targetSocketId: string;
        action: 'MUTE' | 'REMOVE';
      }) => {
        const roomCode = payload.roomCode?.toUpperCase();
        if (!roomCode) return;
        const call = await prisma.call.findUnique({ where: { roomCode } });
        if (!call || call.hostId !== userId) return;

        io.to(payload.targetSocketId).emit('call:host-command', {
          action: payload.action,
          byName: socket.userName ?? 'Host',
        });
      },
    );

    socket.on(
      'call:recording-state',
      (payload: { roomCode: string; isRecording: boolean }) => {
        const roomCode = payload.roomCode?.toUpperCase();
        if (!roomCode) return;
        io.to(`call:${roomCode}`).emit('call:recording-updated', {
          isRecording: payload.isRecording,
          byName: socket.userName ?? 'Participant',
        });
      },
    );

    socket.on(
      'call:transcription-state',
      (payload: { roomCode: string; isTranscribing: boolean }) => {
        const roomCode = payload.roomCode?.toUpperCase();
        if (!roomCode) return;
        io.to(`call:${roomCode}`).emit('call:transcription-updated', {
          isTranscribing: payload.isTranscribing,
          byName: socket.userName ?? 'Participant',
        });
      },
    );

    socket.on('disconnect', async () => {
      leaveAllCallRooms(socket);

      const sockets = onlineUsers.get(userId);
      if (!sockets) return;
      sockets.delete(socket.id);

      if (sockets.size === 0) {
        onlineUsers.delete(userId);
        await prisma.user
          .update({
            where: { id: userId },
            data: { status: 'OFFLINE' },
          })
          .catch(() => undefined);
        io.emit('presence:update', { userId, status: 'OFFLINE' });
      }
    });
  });

  return io;
}
