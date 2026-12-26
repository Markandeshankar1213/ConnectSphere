import React, { useEffect, useState } from 'react';
import { api, getApiErrorMessage } from '@/lib/api';
import { Conversation, User } from '@/types';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';

export function NewDirectMessageModal({
  open,
  onClose,
  onStarted,
}: {
  open: boolean;
  onClose: () => void;
  onStarted: (conversation: Conversation) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setError(null);
      return;
    }
    const timer = setTimeout(async () => {
      if (!query.trim()) {
        setResults([]);
        return;
      }
      setSearching(true);
      try {
        const res = await api.get<{ users: User[] }>('/users/search', { params: { q: query } });
        setResults(res.data.users);
      } catch (err) {
        setError(getApiErrorMessage(err));
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, open]);

  async function startDm(targetUserId: string) {
    setError(null);
    try {
      const res = await api.post<{ conversation: Conversation }>('/conversations/direct', {
        targetUserId,
      });
      onStarted(res.data.conversation);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Direct Message"
      subtitle="Search registered users by name or email to start a 1-on-1 chat."
    >
      <div className="space-y-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}
        <Input
          id="dm-search"
          label="Find User"
          placeholder="Type name or email (e.g. priya or rohan)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />

        <div className="max-h-60 space-y-1.5 overflow-y-auto">
          {searching ? (
            <p className="text-xs text-slate-500">Searching...</p>
          ) : results.length === 0 ? (
            <p className="text-xs text-slate-500">
              {query.trim() ? 'No users found.' : 'Start typing to search teammates.'}
            </p>
          ) : (
            results.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => startDm(u.id)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left hover:border-teal-300 hover:bg-teal-50/50"
              >
                <div className="flex items-center gap-2.5">
                  <Avatar name={u.name} status={u.status} size="sm" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{u.name}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </div>
                </div>
                <span className="text-xs font-semibold text-teal-600">Chat →</span>
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}

export function NewGroupChatModal({
  open,
  availableUsers,
  onClose,
  onCreated,
}: {
  open: boolean;
  availableUsers: User[];
  onClose: () => void;
  onCreated: (conversation: Conversation) => void;
}) {
  const [title, setTitle] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function toggleUser(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedIds.length === 0) {
      setError('Please select at least one teammate.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<{ conversation: Conversation }>('/conversations/group', {
        title,
        memberIds: selectedIds,
      });
      onCreated(res.data.conversation);
      setTitle('');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Group Conversation"
      subtitle="Start a dedicated group chat with selected teammates."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}
        <Input
          id="group-title"
          label="Group Name"
          placeholder="e.g. Frontend Sprint Team"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Select Members ({selectedIds.length})
          </label>
          <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2">
            {availableUsers.length === 0 ? (
              <p className="p-2 text-xs text-slate-500">
                Invite more members to your workspace first.
              </p>
            ) : (
              availableUsers.map((u) => {
                const checked = selectedIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 hover:bg-white"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name} status={u.status} size="sm" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900">{u.name}</p>
                        <p className="text-[11px] text-slate-500">{u.email}</p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleUser(u.id)}
                      className="h-4 w-4 accent-teal-600"
                    />
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading}>
            {loading ? 'Creating...' : 'Create Group'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
