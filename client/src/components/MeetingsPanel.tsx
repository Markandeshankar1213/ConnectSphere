import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Copy, PhoneCall, Plus, Sparkles, Users, Video } from 'lucide-react';
import { api, getApiErrorMessage } from '@/lib/api';
import { Call, CallType } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { MeetingNotesModal } from '@/components/MeetingNotesModal';

export function MeetingsPanel({
  workspaceId,
  onJoinCall,
}: {
  workspaceId?: string;
  onJoinCall: (call: Call) => void;
}) {
  const [calls, setCalls] = useState<Call[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [callType, setCallType] = useState<CallType>('VIDEO');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [notesCall, setNotesCall] = useState<Call | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const loadCalls = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ calls: Call[] }>('/calls');
      setCalls(res.data.calls);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCalls();
  }, [loadCalls]);

  async function handleStartMeeting(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await api.post<{ call: Call }>('/calls', {
        title: title.trim(),
        callType,
        workspaceId: workspaceId ?? null,
      });
      setTitle('');
      onJoinCall(res.data.call);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    if (!roomCodeInput.trim()) return;
    setError(null);
    try {
      const res = await api.get<{ call: Call }>(`/calls/${roomCodeInput.trim().toUpperCase()}`);
      if (res.data.call.status === 'ENDED') {
        setError('That meeting has already ended.');
        return;
      }
      onJoinCall(res.data.call);
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Start or Join Cards */}
        <div className="grid gap-6 md:grid-cols-2">
          <form
            onSubmit={handleStartMeeting}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <Video className="h-5 w-5 text-teal-600" />
              <h3 className="text-base font-bold text-slate-900">Start New Meeting</h3>
            </div>
            <Input
              id="meeting-title"
              label="Meeting Title"
              placeholder="e.g. Sprint Review & Demo"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Meeting Mode
              </label>
              <select
                value={callType}
                onChange={(e) => setCallType(e.target.value as CallType)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
              >
                <option value="VIDEO">Video Meeting (HD Video + Audio + Screen Share)</option>
                <option value="GROUP">Group Conference</option>
                <option value="AUDIO">Audio Only Call</option>
              </select>
            </div>
            <Button type="submit" disabled={creating}>
              <Plus className="h-4 w-4" />
              {creating ? 'Starting...' : 'Start Instant Meeting'}
            </Button>
          </form>

          <form
            onSubmit={handleJoinByCode}
            className="flex flex-col justify-between space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <PhoneCall className="h-5 w-5 text-teal-600" />
                <h3 className="text-base font-bold text-slate-900">Join with Room Code</h3>
              </div>
              <p className="text-xs text-slate-500">
                Enter a room code (e.g. MEET-A1B2C3) shared by your host or paste a meeting link code.
              </p>
              <Input
                id="room-code"
                label="Meeting Room Code"
                placeholder="MEET-XXXXXX"
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                required
              />
            </div>
            <Button type="submit" variant="secondary">
              Join Meeting Room
            </Button>
          </form>
        </div>

        {/* Meeting History */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <CalendarClock className="h-4 w-4 text-teal-600" />
              Active & Past Meetings
            </h3>
            <Button size="sm" variant="ghost" onClick={loadCalls}>
              Refresh
            </Button>
          </div>

          {loading ? (
            <p className="text-xs text-slate-400">Loading meeting history...</p>
          ) : calls.length === 0 ? (
            <p className="text-xs text-slate-500">
              No meetings recorded yet. Start a new meeting above or from any chat header.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {calls.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{c.title}</span>
                      <Badge variant={c.status === 'ACTIVE' ? 'emerald' : 'default'}>
                        {c.status}
                      </Badge>
                      <Badge variant="blue">{c.callType}</Badge>
                      <code className="text-xs text-slate-500">{c.roomCode}</code>
                    </div>
                    <p className="flex items-center gap-3 text-xs text-slate-500">
                      <span>Host: {c.host.name}</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {c.participants.length} participant{c.participants.length === 1 ? '' : 's'}
                      </span>
                      <span>{new Date(c.startedAt).toLocaleString()}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setNotesCall(c)}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-purple-600" />
                      AI Notes{(c._count?.summaries ?? 0) > 0 ? ` (${c._count?.summaries})` : ''}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        navigator.clipboard.writeText(`${window.location.origin}/?room=${c.roomCode}`)
                      }
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy Link
                    </Button>
                    {c.status === 'ACTIVE' && (
                      <Button size="sm" onClick={() => onJoinCall(c)}>
                        Join Now
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <MeetingNotesModal
        open={Boolean(notesCall)}
        call={notesCall}
        onClose={() => {
          setNotesCall(null);
          loadCalls();
        }}
      />
    </div>
  );
}
