import { Bell, CheckCheck, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { AppNotification } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

interface NotificationsDrawerProps {
  open: boolean;
  notifications: AppNotification[];
  muteCallAlerts: boolean;
  onToggleMuteCallAlerts: () => void;
  onClose: () => void;
  onRefresh: () => void;
  onOpenRoomLink?: (roomCode: string) => void;
}

export function NotificationsDrawer({
  open,
  notifications,
  muteCallAlerts,
  onToggleMuteCallAlerts,
  onClose,
  onRefresh,
  onOpenRoomLink,
}: NotificationsDrawerProps) {
  if (!open) return null;

  async function markRead(id: string) {
    await api.patch(`/notifications/${id}/read`);
    onRefresh();
  }

  async function markAllRead() {
    await api.post('/notifications/read-all');
    onRefresh();
  }

  async function removeNotification(id: string) {
    await api.delete(`/notifications/${id}`);
    onRefresh();
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-teal-600" />
            <h2 className="text-base font-bold text-slate-900">Notifications</h2>
          </div>
          <div className="flex items-center gap-2">
            {notifications.some((n) => !n.isRead) && (
              <Button size="sm" variant="ghost" onClick={markAllRead}>
                <CheckCheck className="h-3.5 w-3.5" />
                Read All
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-2.5 text-xs">
          <span className="text-slate-600">Mute incoming call popups</span>
          <input
            type="checkbox"
            checked={muteCallAlerts}
            onChange={onToggleMuteCallAlerts}
            className="h-4 w-4 accent-teal-600"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
              <Bell className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">All caught up!</p>
              <p className="text-xs text-slate-500">
                Mentions, messages, calls, and workspace alerts appear here.
              </p>
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  n.isRead
                    ? 'border-slate-200 bg-slate-50/70 opacity-75'
                    : 'border-teal-200 bg-teal-50/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={n.type === 'CALL' ? 'emerald' : 'blue'}>{n.type}</Badge>
                      <span className="text-xs font-bold text-slate-900">{n.title}</span>
                    </div>
                    <p className="text-xs text-slate-600">{n.body}</p>
                    <p className="text-[10px] text-slate-400">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        title="Mark as read"
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-emerald-600"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeNotification(n.id)}
                      title="Delete"
                      className="rounded p-1 text-slate-400 hover:bg-white hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {n.link?.startsWith('?room=') && onOpenRoomLink && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-2"
                    onClick={() => {
                      const code = n.link!.replace('?room=', '');
                      onOpenRoomLink(code);
                      onClose();
                    }}
                  >
                    Join Room {n.link.replace('?room=', '')}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
