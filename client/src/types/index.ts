export type UserStatus = 'ONLINE' | 'AWAY' | 'BUSY' | 'OFFLINE';
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type ChannelType = 'PUBLIC' | 'PRIVATE' | 'ANNOUNCEMENT';
export type ConversationType = 'DIRECT' | 'GROUP' | 'CHANNEL';
export type CallType = 'AUDIO' | 'VIDEO' | 'GROUP';

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  bio: string | null;
  role: string;
  status: UserStatus;
  isVerified: boolean;
  createdAt: string;
}

export interface Channel {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  type: ChannelType;
  conversationId: string | null;
  createdAt: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  joinedAt: string;
  user: User;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  inviteCode: string;
  ownerId: string;
  myRole: WorkspaceRole;
  channels: Channel[];
  members?: WorkspaceMember[];
  _count?: {
    members: number;
    channels: number;
  };
}

export interface Attachment {
  id: string;
  messageId: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  createdAt: string;
}

export interface MessageRead {
  id: string;
  messageId: string;
  userId: string;
  readAt: string;
  user: {
    id: string;
    name: string;
  };
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  messageType: 'TEXT' | 'FILE' | 'SYSTEM' | 'CALL_EVENT';
  replyToId: string | null;
  reactionsJson: string;
  isEdited: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sender: User;
  attachments: Attachment[];
  reads: MessageRead[];
  replyTo?: {
    id: string;
    content: string;
    deletedAt: string | null;
    sender: { id: string; name: string };
  } | null;
}

export interface ConversationMember {
  id: string;
  conversationId: string;
  userId: string;
  role: string;
  user: User;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  title: string | null;
  channelId: string | null;
  updatedAt: string;
  members: ConversationMember[];
  lastMessage?: {
    id: string;
    content: string;
    createdAt: string;
    sender: { id: string; name: string };
  } | null;
  unreadCount?: number;
}

export interface CallParticipant {
  id: string;
  callId: string;
  userId: string;
  role: string;
  isAudioMuted: boolean;
  isVideoOff: boolean;
  joinedAt: string;
  leftAt: string | null;
  user: User;
}

export interface Call {
  id: string;
  roomCode: string;
  title: string;
  callType: CallType;
  status: 'SCHEDULED' | 'ACTIVE' | 'ENDED';
  hostId: string;
  workspaceId: string | null;
  conversationId: string | null;
  startedAt: string;
  endedAt: string | null;
  host: User;
  participants: CallParticipant[];
  _count?: {
    transcripts: number;
    summaries: number;
  };
}

export interface AppNotification {
  id: string;
  userId: string;
  type: 'MESSAGE' | 'MENTION' | 'CALL' | 'WORKSPACE' | 'SYSTEM';
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface MeetingTranscript {
  id: string;
  callId: string;
  speakerName: string;
  text: string;
  timestampMs: number;
  createdAt: string;
}

export interface MeetingSummary {
  id: string;
  callId: string;
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  modelUsed: string;
  createdAt: string;
}
