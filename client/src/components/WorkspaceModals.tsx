import React, { useState } from 'react';
import { api, getApiErrorMessage } from '@/lib/api';
import { Channel, ChannelType, Workspace } from '@/types';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

export function CreateWorkspaceModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (workspace: Workspace) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<{ workspace: Workspace }>('/workspaces', { name, description });
      onCreated(res.data.workspace);
      setName('');
      setDescription('');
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
      title="Create a Workspace"
      subtitle="Workspaces organize your team channels, meetings, and shared files."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}
        <Input
          id="ws-name"
          label="Workspace Name"
          placeholder="e.g. CS Final Year Project"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Input
          id="ws-desc"
          label="Description (Optional)"
          placeholder="What is this workspace for?"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading}>
            {loading ? 'Creating...' : 'Create Workspace'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function JoinWorkspaceModal({
  open,
  onClose,
  onJoined,
}: {
  open: boolean;
  onClose: () => void;
  onJoined: (workspace: Workspace) => void;
}) {
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<{ workspace: Workspace }>('/workspaces/join', { inviteCode });
      onJoined(res.data.workspace);
      setInviteCode('');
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
      title="Join a Workspace"
      subtitle="Enter the invite code shared by your workspace owner or admin."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}
        <Input
          id="join-code"
          label="Invite Code"
          placeholder="e.g. CS-TEAM-2026"
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
          required
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading}>
            {loading ? 'Joining...' : 'Join Workspace'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CreateChannelModal({
  open,
  workspaceId,
  canCreateAnnouncement,
  onClose,
  onCreated,
}: {
  open: boolean;
  workspaceId: string;
  canCreateAnnouncement: boolean;
  onClose: () => void;
  onCreated: (channel: Channel) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<ChannelType>('PUBLIC');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<{ channel: Channel }>(`/workspaces/${workspaceId}/channels`, {
        name,
        description,
        type,
      });
      onCreated(res.data.channel);
      setName('');
      setDescription('');
      setType('PUBLIC');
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
      title="Create Channel"
      subtitle="Channels keep conversations organized by topic or team."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}
        <Input
          id="ch-name"
          label="Channel Name"
          placeholder="e.g. backend-api"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Input
          id="ch-desc"
          label="Description (Optional)"
          placeholder="Topic or purpose of this channel"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Channel Type
          </label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ChannelType)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          >
            <option value="PUBLIC">Public — Visible to all workspace members</option>
            <option value="PRIVATE">Private — Invite-only channel</option>
            {canCreateAnnouncement && (
              <option value="ANNOUNCEMENT">Announcement — Important broadcasts</option>
            )}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading}>
            {loading ? 'Creating...' : 'Create Channel'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function InviteMemberModal({
  open,
  workspaceId,
  inviteCode,
  onClose,
  onInvited,
}: {
  open: boolean;
  workspaceId: string;
  inviteCode: string;
  onClose: () => void;
  onInvited: () => void;
}) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'MEMBER' | 'ADMIN'>('MEMBER');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await api.post(`/workspaces/${workspaceId}/invite`, { email, role });
      setSuccess(`Invited ${email} successfully.`);
      setEmail('');
      onInvited();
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
      title="Invite Team Members"
      subtitle="Add registered ConnectSphere users by email or share your workspace invite code."
    >
      <div className="space-y-5">
        <div className="rounded-xl border border-teal-100 bg-teal-50/60 p-3.5">
          <p className="text-xs font-medium text-teal-800">Workspace Invite Code</p>
          <div className="mt-1 flex items-center justify-between">
            <code className="text-base font-bold tracking-wider text-teal-700">{inviteCode}</code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigator.clipboard.writeText(inviteCode)}
            >
              Copy Code
            </Button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
              {success}
            </div>
          )}
          <Input
            id="invite-email"
            type="email"
            label="User Email"
            placeholder="teammate@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Workspace Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'MEMBER' | 'ADMIN')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            >
              <option value="MEMBER">Member</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Done
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Inviting...' : 'Add Member'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
