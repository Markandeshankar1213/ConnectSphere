import { Router, Response } from 'express';
import { Server } from 'socket.io';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(requireAuth);

const addTranscriptSchema = z.object({
  speakerName: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(4000),
  timestampMs: z.number().int().min(0).default(0),
});

function getIO(req: AuthenticatedRequest): Server | undefined {
  return req.app.locals.io as Server | undefined;
}

async function canAccessCall(callId: string, userId: string, userRole: string) {
  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: {
      participants: { select: { userId: true } },
      workspace: { include: { members: { where: { userId }, select: { id: true } } } },
      conversation: { include: { members: { where: { userId }, select: { id: true } } } },
    },
  });

  if (!call) return { call: null, allowed: false };
  const allowed =
    userRole === 'PLATFORM_ADMIN' ||
    call.hostId === userId ||
    call.participants.some((p) => p.userId === userId) ||
    (call.workspace?.members.length ?? 0) > 0 ||
    (call.conversation?.members.length ?? 0) > 0;

  return { call, allowed };
}

function buildExtractiveSummary(
  meetingTitle: string,
  transcripts: Array<{ speakerName: string; text: string }>,
) {
  const speakers = Array.from(new Set(transcripts.map((t) => t.speakerName)));
  const allSentences = transcripts.flatMap((t) =>
    t.text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 8)
      .map((s) => ({ speaker: t.speakerName, sentence: s })),
  );

  const actionKeywords =
    /\b(will|need to|should|must|todo|action|assign|complete|prepare|review|deploy|test|send|fix|create|schedule|by tomorrow|by friday|next week)\b/i;

  const actionItems = allSentences
    .filter((item) => actionKeywords.test(item.sentence))
    .slice(0, 6)
    .map((item) => `${item.speaker}: ${item.sentence}`);

  const keyPoints = allSentences
    .filter((item) => !actionKeywords.test(item.sentence))
    .slice(0, 5)
    .map((item) => `${item.speaker} noted: ${item.sentence}`);

  if (keyPoints.length === 0 && allSentences.length > 0) {
    keyPoints.push(
      ...allSentences.slice(0, 4).map((item) => `${item.speaker}: ${item.sentence}`),
    );
  }

  const summary =
    `Meeting "${meetingTitle}" included ${speakers.join(', ')} with ${transcripts.length} recorded transcript segment(s). ` +
    (keyPoints.length > 0
      ? `Primary discussion covered: ${keyPoints.slice(0, 2).join(' ')}`
      : 'Review the transcript segments below for full details.');

  return {
    summary,
    keyPoints,
    actionItems:
      actionItems.length > 0
        ? actionItems
        : ['No explicit action verbs detected — review key discussion points for follow-ups.'],
    modelUsed: 'local-extractive-nlp',
  };
}

async function generateSummaryWithOptionalAI(
  meetingTitle: string,
  transcripts: Array<{ speakerName: string; text: string }>,
) {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const prompt = `Summarize the following meeting "${meetingTitle}" in JSON with keys: "summary" (string), "keyPoints" (string[]), "actionItems" (string[]).\n\nTranscript:\n${transcripts
        .map((t) => `${t.speakerName}: ${t.text}`)
        .join('\n')}`;

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        },
      );

      if (response.ok) {
        const data = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText) as {
            summary?: string;
            keyPoints?: string[];
            actionItems?: string[];
          };
          if (parsed.summary) {
            return {
              summary: parsed.summary,
              keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
              actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
              modelUsed: 'gemini-2.0-flash',
            };
          }
        }
      }
    } catch {
      // Fall back to built-in extractive summarizer
    }
  }

  return buildExtractiveSummary(meetingTitle, transcripts);
}

router.get('/calls/:callId/notes', async (req: AuthenticatedRequest, res: Response) => {
  const callId = String(req.params.callId);
  const query = String(req.query.q ?? '').trim();

  const { call, allowed } = await canAccessCall(callId, req.user!.id, req.user!.role);
  if (!call) {
    res.status(404).json({ error: 'Meeting not found' });
    return;
  }
  if (!allowed) {
    res.status(403).json({ error: 'You do not have access to this meeting notes' });
    return;
  }

  const [transcripts, summaries] = await Promise.all([
    prisma.meetingTranscript.findMany({
      where: {
        callId,
        ...(query
          ? {
              OR: [
                { text: { contains: query } },
                { speakerName: { contains: query } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.meetingSummary.findMany({
      where: { callId },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  res.json({
    transcripts,
    summaries: summaries.map((s) => ({
      ...s,
      keyPoints: JSON.parse(s.keyPointsJson || '[]') as string[],
      actionItems: JSON.parse(s.actionItemsJson || '[]') as string[],
    })),
  });
});

router.post(
  '/calls/:callId/transcripts',
  validateBody(addTranscriptSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const callId = String(req.params.callId);
    const { speakerName, text, timestampMs } = req.body as z.infer<typeof addTranscriptSchema>;

    const { call, allowed } = await canAccessCall(callId, req.user!.id, req.user!.role);
    if (!call) {
      res.status(404).json({ error: 'Meeting not found' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'You do not have access to add transcripts' });
      return;
    }

    const transcript = await prisma.meetingTranscript.create({
      data: {
        callId,
        speakerName,
        text,
        timestampMs,
      },
    });

    getIO(req)?.to(`call:${call.roomCode}`).emit('call:transcript-added', { transcript });
    res.status(201).json({ transcript });
  },
);

router.post('/calls/:callId/summarize', async (req: AuthenticatedRequest, res: Response) => {
  const callId = String(req.params.callId);

  const { call, allowed } = await canAccessCall(callId, req.user!.id, req.user!.role);
  if (!call) {
    res.status(404).json({ error: 'Meeting not found' });
    return;
  }
  if (!allowed) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const transcripts = await prisma.meetingTranscript.findMany({
    where: { callId },
    orderBy: { createdAt: 'asc' },
  });

  if (transcripts.length === 0) {
    res.status(400).json({
      error: 'Add at least one transcript segment before generating an AI summary.',
    });
    return;
  }

  const generated = await generateSummaryWithOptionalAI(call.title, transcripts);

  const saved = await prisma.meetingSummary.create({
    data: {
      callId,
      summary: generated.summary,
      keyPointsJson: JSON.stringify(generated.keyPoints),
      actionItemsJson: JSON.stringify(generated.actionItems),
      modelUsed: generated.modelUsed,
    },
  });

  res.status(201).json({
    summary: {
      ...saved,
      keyPoints: generated.keyPoints,
      actionItems: generated.actionItems,
    },
  });
});

router.delete('/calls/:callId/notes', async (req: AuthenticatedRequest, res: Response) => {
  const callId = String(req.params.callId);
  const { call, allowed } = await canAccessCall(callId, req.user!.id, req.user!.role);
  if (!call) {
    res.status(404).json({ error: 'Meeting not found' });
    return;
  }
  if (!allowed || (call.hostId !== req.user!.id && req.user!.role !== 'PLATFORM_ADMIN')) {
    res.status(403).json({ error: 'Only the meeting host or admin can delete meeting notes' });
    return;
  }

  await prisma.$transaction([
    prisma.meetingTranscript.deleteMany({ where: { callId } }),
    prisma.meetingSummary.deleteMany({ where: { callId } }),
  ]);

  res.json({ message: 'Transcripts and summaries deleted for retention compliance' });
});

export default router;
