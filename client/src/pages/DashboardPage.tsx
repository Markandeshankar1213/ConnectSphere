import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Copy,
  Hash,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  Phone,
  PhoneIncoming,
  Plus,
  Settings,
  Shield,
  ShieldCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, getApiErrorMessage } from '@/lib/api';
import { getInitials } from '@/lib/utils';
import {
  AppNotification,
  Call,
  CallType,
  Channel,
  Conversation,
  UserStatus,
  Workspace,
  WorkspaceRole,
} from '@/types';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ProfileModal } from '@/components/ProfileModal';
import { ChatPanel } from '@/components/ChatPanel';
import { MeetingsPanel } from '@/components/MeetingsPanel';
import { VideoMeetingRoom } from '@/components/VideoMeetingRoom';
import { NotificationsDrawer } from '@/components/NotificationsDrawer';
import { AdminPanel } from '@/components/AdminPanel';
import {
  NewDirectMessageModal,
  NewGroupChatModal,
} from '@/components/ConversationModals';
import {
  CreateChannelModal,
  CreateWorkspaceModal,
  InviteMemberModal,
  JoinWorkspaceModal,
} from '@/components/WorkspaceModals';

type ActiveView =
  | { kind: 'channel'; channel: Channel }
  | { kind: 'conversation'; conversation: Conversation }
  | { kind: 'members' }
  | { kind: 'meetings' }
  | { kind: 'admin' };

export function DashboardPage() {
  const { user, socket, logout } = useAuth();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeView, setActiveView] = useState<ActiveView | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  const [activeCall, setActiveCall] = useState<Call | null>(null);
  const [incomingCall, setIncomingCall] = useState<{ call: Call; callerName: string } | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [muteCallAlerts, setMuteCallAlerts] = useState(
    () => localStorage.getItem('cs_mute_call_alerts') === '1',
  );

  const [showCreateWs, setShowCreateWs] = useState(false);
  const [showJoinWs, setShowJoinWs] = useState(false);
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [showInviteMember, setShowInviteMember] = useState(false);
  const [showNewDm, setShowNewDm] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ notifications: AppNotification[]; unreadCount: number }>(
        '/notifications',
      );
      setNotifications(res.data.notifications);
      setUnreadNotifications(res.data.unreadCount);
    } catch {
      // Ignore transient errors
    }
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.get<{ conversations: Conversation[] }>('/conversations');
      setConversations(res.data.conversations);
    } catch {
      // Ignore transient errors
    }
  }, []);

  const loadWorkspaceDetail = useCallback(async (workspaceId: string) => {
    const res = await api.get<{ workspace: Workspace }>(`/workspaces/${workspaceId}`);
    setActiveWorkspace(res.data.workspace);
    setActiveView((prev) => {
      if (prev?.kind === 'conversation' || prev?.kind === 'meetings') return prev;
      const firstChannel = res.data.workspace.channels[0];
      if (!firstChannel) return { kind: 'members' };
      if (prev?.kind === 'channel') {
        const match = res.data.workspace.channels.find((c) => c.id === prev.channel.id);
        return { kind: 'channel', channel: match ?? firstChannel };
      }
      return { kind: 'channel', channel: firstChannel };
    });
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    try {
      const [wsRes] = await Promise.all([
        api.get<{ workspaces: Workspace[] }>('/workspaces'),
        loadConversations(),
        loadNotifications(),
      ]);
      setWorkspaces(wsRes.data.workspaces);
      if (wsRes.data.workspaces.length > 0) {
        await loadWorkspaceDetail(wsRes.data.workspaces[0].id);
      } else {
        setActiveWorkspace(null);
      }
    } finally {
      setLoading(false);
    }
  }, [loadConversations, loadNotifications, loadWorkspaceDetail]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (!roomParam) return;

    api
      .get<{ call: Call }>(`/calls/${roomParam.toUpperCase()}`)
      .then((res) => {
        if (res.data.call.status === 'ACTIVE') {
          setActiveCall(res.data.call);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!socket) return;

    if (activeWorkspace) {
      socket.emit('workspace:join', activeWorkspace.id);
    }

    const handlePresence = ({ userId, status }: { userId: string; status: UserStatus }) => {
      setActiveWorkspace((prev) => {
        if (!prev?.members) return prev;
        return {
          ...prev,
          members: prev.members.map((m) =>
            m.userId === userId ? { ...m, user: { ...m.user, status } } : m,
          ),
        };
      });
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          members: c.members.map((m) =>
            m.userId === userId ? { ...m, user: { ...m.user, status } } : m,
          ),
        })),
      );
    };

    const handleNewConversation = () => {
      loadConversations();
    };

    const handleIncomingCall = (payload: { call: Call; callerName: string }) => {
      loadNotifications();
      if (payload.call.hostId !== user?.id && !muteCallAlerts) {
        setIncomingCall(payload);
      }
    };

    const handleNewNotification = () => {
      loadNotifications();
    };

    socket.on('presence:update', handlePresence);
    socket.on('conversation:new', handleNewConversation);
    socket.on('call:incoming', handleIncomingCall);
    socket.on('notification:new', handleNewNotification);
    return () => {
      socket.off('presence:update', handlePresence);
      socket.off('conversation:new', handleNewConversation);
      socket.off('call:incoming', handleIncomingCall);
      socket.off('notification:new', handleNewNotification);
    };
  }, [socket, activeWorkspace?.id, user?.id, muteCallAlerts, loadConversations, loadNotifications]);

  async function handleRoleChange(memberUserId: string, role: 'ADMIN' | 'MEMBER') {
    if (!activeWorkspace) return;
    try {
      await api.patch(`/workspaces/${activeWorkspace.id}/members/${memberUserId}`, { role });
      await loadWorkspaceDetail(activeWorkspace.id);
    } catch (err) {
      alert(getApiErrorMessage(err));
    }
  }

  async function handleQuickDm(targetUserId: string) {
    if (targetUserId === user?.id) return;
    try {
      const res = await api.post<{ conversation: Conversation }>('/conversations/direct', {
        targetUserId,
      });
      await loadConversations();
      setActiveView({ kind: 'conversation', conversation: res.data.conversation });
    } catch (err) {
      alert(getApiErrorMessage(err));
    }
  }

  async function handleStartQuickCall(callType: CallType) {
    const conversationId =
      activeView?.kind === 'channel'
        ? activeView.channel.conversationId
        : activeView?.kind === 'conversation'
          ? activeView.conversation.id
          : null;

    const title =
      activeView?.kind === 'channel'
        ? `#${activeView.channel.name} Meeting`
        : activeView?.kind === 'conversation'
          ? `${getConversationDisplayName(activeView.conversation)} Call`
          : 'ConnectSphere Meeting';

    try {
      const res = await api.post<{ call: Call }>('/calls', {
        title,
        callType,
        workspaceId: activeWorkspace?.id ?? null,
        conversationId,
      });
      setActiveCall(res.data.call);
    } catch (err) {
      alert(getApiErrorMessage(err));
    }
  }

  function copyInviteCode() {
    if (!activeWorkspace) return;
    navigator.clipboard.writeText(activeWorkspace.inviteCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  function getConversationDisplayName(conv: Conversation): string {
    if (conv.type === 'GROUP') return conv.title || 'Group Chat';
    const other = conv.members.find((m) => m.userId !== user?.id);
    return other?.user.name ?? 'Direct Message';
  }

  const isWsAdmin =
    activeWorkspace?.myRole === 'OWNER' || activeWorkspace?.myRole === 'ADMIN';

  const otherWorkspaceUsers =
    activeWorkspace?.members
      ?.map((m) => m.user)
      .filter((u) => u.id !== user?.id) ?? [];

  const activeConversationId =
    activeView?.kind === 'channel'
      ? activeView.channel.conversationId
      : activeView?.kind === 'conversation'
        ? activeView.conversation.id
        : null;

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 text-slate-900">
      {/* Far-left Workspace Rail */}
      <aside className="flex w-16 shrink-0 flex-col items-center border-r border-slate-200 bg-white py-3">
        <div
          className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm"
          title="ConnectSphere"
        >
          <Video className="h-5 w-5" />
        </div>

        <div className="flex flex-1 flex-col items-center gap-2.5 overflow-y-auto px-2">
          {workspaces.map((ws) => {
            const selected = ws.id === activeWorkspace?.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => loadWorkspaceDetail(ws.id)}
                title={ws.name}
                className={`flex h-11 w-11 items-center justify-center rounded-xl text-sm font-bold transition-all ${
                  selected
                    ? 'bg-teal-600 text-white shadow-sm ring-2 ring-teal-500/30'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {getInitials(ws.name)}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowCreateWs(true)}
            title="Create Workspace"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-slate-300 text-slate-500 hover:border-teal-600 hover:text-teal-600"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 flex flex-col items-center gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            title="Profile & Settings"
            className="rounded-full hover:ring-2 hover:ring-teal-500"
          >
            <Avatar name={user?.name ?? 'User'} status={user?.status} size="md" />
          </button>
          <button
            type="button"
            onClick={logout}
            title="Log Out"
            className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Channel, DM & Member Sidebar */}
      <aside className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50/90">
        {activeWorkspace ? (
          <>
            <div className="border-b border-slate-200 bg-white px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="truncate text-sm font-bold text-slate-900">
                  {activeWorkspace.name}
                </h2>
                <Badge variant="blue">{activeWorkspace.myRole}</Badge>
              </div>
              <button
                type="button"
                onClick={copyInviteCode}
                className="mt-2 flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 hover:border-teal-300 hover:text-teal-700"
              >
                <span>Invite: {activeWorkspace.inviteCode}</span>
                {copiedCode ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
              {/* Channels Section */}
              <div>
                <div className="mb-2 flex items-center justify-between px-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Channels ({activeWorkspace.channels.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCreateChannel(true)}
                    title="Create Channel"
                    className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1">
                  {activeWorkspace.channels.map((ch) => {
                    const isSelected =
                      activeView?.kind === 'channel' && activeView.channel.id === ch.id;
                    const Icon =
                      ch.type === 'PRIVATE'
                        ? Lock
                        : ch.type === 'ANNOUNCEMENT'
                          ? Megaphone
                          : Hash;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setActiveView({ kind: 'channel', channel: ch })}
                        className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${
                          isSelected
                            ? 'bg-teal-50 font-semibold text-teal-800 border border-teal-200/80'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isSelected ? 'text-teal-600' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{ch.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Direct Messages & Group Chats */}
              <div>
                <div className="mb-2 flex items-center justify-between px-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Direct & Groups ({conversations.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowNewDm(true)}
                      title="New Direct Message"
                      className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewGroup(true)}
                      title="New Group Chat"
                      className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  {conversations.length === 0 ? (
                    <p className="px-2 text-xs text-slate-400">
                      Click a teammate below or + to start chatting.
                    </p>
                  ) : (
                    conversations.map((conv) => {
                      const isSelected =
                        activeView?.kind === 'conversation' && activeView.conversation.id === conv.id;
                      const other = conv.members.find((m) => m.userId !== user?.id);
                      const displayName = getConversationDisplayName(conv);
                      return (
                        <button
                          key={conv.id}
                          type="button"
                          onClick={() =>
                            setActiveView({ kind: 'conversation', conversation: conv })
                          }
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${
                            isSelected
                              ? 'bg-teal-50 font-semibold text-teal-800 border border-teal-200/80'
                              : 'text-slate-600 hover:bg-white hover:text-slate-900'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {conv.type === 'GROUP' ? (
                              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700">
                                <Users className="h-3.5 w-3.5" />
                              </div>
                            ) : (
                              <Avatar
                                name={displayName}
                                status={other?.user.status}
                                size="sm"
                              />
                            )}
                            <span className="truncate text-xs">{displayName}</span>
                          </div>
                          {(conv.unreadCount ?? 0) > 0 && (
                            <span className="rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {conv.unreadCount}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Members Section (click to DM) */}
              <div>
                <div className="mb-2 flex items-center justify-between px-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Team ({activeWorkspace.members?.length ?? 0})
                  </span>
                  {isWsAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowInviteMember(true)}
                      title="Invite Member"
                      className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-1">
                  {activeWorkspace.members?.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => handleQuickDm(member.userId)}
                      disabled={member.userId === user?.id}
                      title={member.userId === user?.id ? 'You' : `Message ${member.user.name}`}
                      className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-left hover:bg-white disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          name={member.user.name}
                          status={member.user.status}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-800">
                            {member.user.name}
                            {member.userId === user?.id && (
                              <span className="ml-1 text-[10px] text-slate-400">(you)</span>
                            )}
                          </p>
                          <p className="truncate text-[10px] text-slate-400">{member.role}</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 bg-white p-3">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setShowJoinWs(true)}
              >
                Join Another Workspace
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-5 text-center">
            <Users className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-semibold text-slate-700">No Workspaces Yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Create your own team workspace or join one using an invite code.
            </p>
            <div className="mt-4 flex w-full flex-col gap-2">
              <Button size="sm" onClick={() => setShowCreateWs(true)}>
                Create Workspace
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowJoinWs(true)}>
                Join with Code
              </Button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <main className="flex flex-1 flex-col overflow-hidden bg-white">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
          <div className="flex items-center gap-3 min-w-0">
            {activeView?.kind === 'channel' ? (
              <>
                <Hash className="h-5 w-5 shrink-0 text-teal-600" />
                <div className="min-w-0">
                  <h1 className="truncate text-sm font-bold text-slate-900">
                    {activeView.channel.name}
                  </h1>
                  {activeView.channel.description && (
                    <p className="truncate text-xs text-slate-500">
                      {activeView.channel.description}
                    </p>
                  )}
                </div>
                <Badge variant="default">{activeView.channel.type}</Badge>
              </>
            ) : activeView?.kind === 'conversation' ? (
              <>
                <MessageCircle className="h-5 w-5 shrink-0 text-teal-600" />
                <div>
                  <h1 className="text-sm font-bold text-slate-900">
                    {getConversationDisplayName(activeView.conversation)}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {activeView.conversation.type === 'GROUP'
                      ? `${activeView.conversation.members.length} participants`
                      : 'Direct Message'}
                  </p>
                </div>
              </>
            ) : activeView?.kind === 'meetings' ? (
              <>
                <Video className="h-5 w-5 shrink-0 text-teal-600" />
                <h1 className="text-sm font-bold text-slate-900">
                  Meetings & Video Conferencing
                </h1>
              </>
            ) : activeView?.kind === 'admin' ? (
              <>
                <ShieldCheck className="h-5 w-5 shrink-0 text-teal-600" />
                <h1 className="text-sm font-bold text-slate-900">
                  Administration & Analytics
                </h1>
              </>
            ) : (
              <h1 className="text-sm font-bold text-slate-900">
                {activeWorkspace ? `${activeWorkspace.name} — Members & Roles` : 'ConnectSphere'}
              </h1>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeConversationId && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleStartQuickCall('AUDIO')}
                  title="Start Audio Call"
                >
                  <Phone className="h-3.5 w-3.5 text-teal-600" />
                  Audio
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleStartQuickCall('VIDEO')}
                  title="Start Video Meeting"
                >
                  <Video className="h-3.5 w-3.5" />
                  Meet
                </Button>
              </>
            )}

            <Button
              size="sm"
              variant={activeView?.kind === 'meetings' ? 'primary' : 'outline'}
              onClick={() =>
                setActiveView((prev) =>
                  prev?.kind === 'meetings' && activeWorkspace?.channels[0]
                    ? { kind: 'channel', channel: activeWorkspace.channels[0] }
                    : { kind: 'meetings' },
                )
              }
            >
              <Video className="h-3.5 w-3.5" />
              Meetings
            </Button>

            {activeWorkspace && (
              <Button
                size="sm"
                variant={activeView?.kind === 'members' ? 'primary' : 'outline'}
                onClick={() =>
                  setActiveView((prev) =>
                    prev?.kind === 'members' && activeWorkspace.channels[0]
                      ? { kind: 'channel', channel: activeWorkspace.channels[0] }
                      : { kind: 'members' },
                  )
                }
              >
                <Shield className="h-3.5 w-3.5" />
                Members
              </Button>
            )}
            {isWsAdmin && activeWorkspace && (
              <Button size="sm" variant="secondary" onClick={() => setShowInviteMember(true)}>
                <UserPlus className="h-3.5 w-3.5" />
                Invite
              </Button>
            )}
            {user?.role === 'PLATFORM_ADMIN' && (
              <Button
                size="sm"
                variant={activeView?.kind === 'admin' ? 'primary' : 'outline'}
                onClick={() =>
                  setActiveView((prev) =>
                    prev?.kind === 'admin' && activeWorkspace?.channels[0]
                      ? { kind: 'channel', channel: activeWorkspace.channels[0] }
                      : { kind: 'admin' },
                  )
                }
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin
              </Button>
            )}
            <button
              type="button"
              onClick={() => setShowNotifications(true)}
              title="Notifications"
              className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unreadNotifications}
                </span>
              )}
            </button>
            <Button size="sm" variant="ghost" onClick={() => setShowProfile(true)}>
              <Settings className="h-4 w-4" />
              Profile
            </Button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-hidden bg-slate-50/40">
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              Loading ConnectSphere...
            </div>
          ) : activeView?.kind === 'meetings' ? (
            <MeetingsPanel
              workspaceId={activeWorkspace?.id}
              onJoinCall={(call) => setActiveCall(call)}
            />
          ) : activeView?.kind === 'admin' ? (
            <AdminPanel />
          ) : activeView?.kind === 'members' && activeWorkspace ? (
            <div className="h-full overflow-y-auto p-6">
              <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                      <Shield className="h-4 w-4 text-teal-600" />
                      Workspace Members & Role-Based Access
                    </h3>
                    <p className="text-xs text-slate-500">
                      Real-time online presence + OWNER / ADMIN / MEMBER role controls
                    </p>
                  </div>
                  {isWsAdmin && (
                    <Button size="sm" onClick={() => setShowInviteMember(true)}>
                      <UserPlus className="h-3.5 w-3.5" />
                      Add Member
                    </Button>
                  )}
                </div>

                <div className="divide-y divide-slate-100">
                  {activeWorkspace.members?.map((member) => (
                    <div
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <Avatar name={member.user.name} status={member.user.status} size="md" />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{member.user.name}</p>
                          <p className="text-xs text-slate-500">{member.user.email}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <RoleBadge role={member.role} />
                        {isWsAdmin && member.role !== 'OWNER' && member.userId !== user?.id && (
                          <select
                            value={member.role}
                            onChange={(e) =>
                              handleRoleChange(member.userId, e.target.value as 'ADMIN' | 'MEMBER')
                            }
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800"
                          >
                            <option value="MEMBER">Member</option>
                            <option value="ADMIN">Admin</option>
                          </select>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : activeConversationId ? (
            <ChatPanel
              conversationId={activeConversationId}
              title={
                activeView?.kind === 'channel'
                  ? `#${activeView.channel.name}`
                  : activeView?.kind === 'conversation'
                    ? getConversationDisplayName(activeView.conversation)
                    : 'Chat'
              }
              subtitle={
                activeView?.kind === 'channel'
                  ? activeView.channel.description ?? undefined
                  : undefined
              }
              onMessagesRead={loadConversations}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-500">
              <MessageCircle className="h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Select a channel or start a Direct Message
              </p>
              <div className="mt-4 flex gap-2">
                <Button size="sm" onClick={() => setShowNewDm(true)}>
                  New Direct Message
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowCreateWs(true)}>
                  Create Workspace
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Incoming Call Toast */}
      {incomingCall && !activeCall && (
        <div className="fixed bottom-5 right-5 z-40 w-80 rounded-2xl border border-teal-200 bg-white p-4 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-50 text-teal-600">
                <PhoneIncoming className="h-5 w-5 animate-bounce" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">{incomingCall.callerName}</p>
                <p className="text-xs text-slate-500">
                  Started {incomingCall.call.title} ({incomingCall.call.callType})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIncomingCall(null)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => {
                setActiveCall(incomingCall.call);
                setIncomingCall(null);
              }}
            >
              Join Call
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setIncomingCall(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Active WebRTC Meeting Room */}
      {activeCall && (
        <VideoMeetingRoom
          call={activeCall}
          onLeave={() => {
            setActiveCall(null);
          }}
        />
      )}

      {/* Modals */}
      <CreateWorkspaceModal
        open={showCreateWs}
        onClose={() => setShowCreateWs(false)}
        onCreated={async (ws) => {
          await loadInitialData();
          await loadWorkspaceDetail(ws.id);
        }}
      />
      <JoinWorkspaceModal
        open={showJoinWs}
        onClose={() => setShowJoinWs(false)}
        onJoined={async (ws) => {
          await loadInitialData();
          await loadWorkspaceDetail(ws.id);
        }}
      />
      {activeWorkspace && (
        <>
          <CreateChannelModal
            open={showCreateChannel}
            workspaceId={activeWorkspace.id}
            canCreateAnnouncement={isWsAdmin}
            onClose={() => setShowCreateChannel(false)}
            onCreated={async (ch) => {
              await loadWorkspaceDetail(activeWorkspace.id);
              setActiveView({ kind: 'channel', channel: ch });
            }}
          />
          <InviteMemberModal
            open={showInviteMember}
            workspaceId={activeWorkspace.id}
            inviteCode={activeWorkspace.inviteCode}
            onClose={() => setShowInviteMember(false)}
            onInvited={() => loadWorkspaceDetail(activeWorkspace.id)}
          />
        </>
      )}
      <NewDirectMessageModal
        open={showNewDm}
        onClose={() => setShowNewDm(false)}
        onStarted={async (conv) => {
          await loadConversations();
          setActiveView({ kind: 'conversation', conversation: conv });
        }}
      />
      <NewGroupChatModal
        open={showNewGroup}
        availableUsers={otherWorkspaceUsers}
        onClose={() => setShowNewGroup(false)}
        onCreated={async (conv) => {
          await loadConversations();
          setActiveView({ kind: 'conversation', conversation: conv });
        }}
      />
      <NotificationsDrawer
        open={showNotifications}
        notifications={notifications}
        muteCallAlerts={muteCallAlerts}
        onToggleMuteCallAlerts={() => {
          const next = !muteCallAlerts;
          setMuteCallAlerts(next);
          localStorage.setItem('cs_mute_call_alerts', next ? '1' : '0');
        }}
        onClose={() => setShowNotifications(false)}
        onRefresh={loadNotifications}
        onOpenRoomLink={async (roomCode) => {
          const res = await api.get<{ call: Call }>(`/calls/${roomCode}`).catch(() => null);
          if (res?.data.call && res.data.call.status === 'ACTIVE') {
            setActiveCall(res.data.call);
          }
        }}
      />
      <ProfileModal open={showProfile} onClose={() => setShowProfile(false)} />
    </div>
  );
}

function RoleBadge({ role }: { role: WorkspaceRole }) {
  if (role === 'OWNER') return <Badge variant="purple">OWNER</Badge>;
  if (role === 'ADMIN') return <Badge variant="blue">ADMIN</Badge>;
  return <Badge variant="default">MEMBER</Badge>;
}
