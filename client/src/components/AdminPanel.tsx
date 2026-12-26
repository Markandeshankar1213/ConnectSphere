import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Download,
  FileText,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import { api, getApiErrorMessage } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

interface AdminOverview {
  stats: {
    usersCount: number;
    onlineUsersCount: number;
    workspacesCount: number;
    channelsCount: number;
    messagesCount: number;
    attachmentsCount: number;
    callsCount: number;
    activeCallsCount: number;
    transcriptsCount: number;
    summariesCount: number;
  };
  health: {
    status: string;
    uptimeSeconds: number;
    memoryRssMb: number;
    heapUsedMb: number;
    nodeVersion: string;
    database: string;
    timestamp: string;
  };
}

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'PLATFORM_ADMIN';
  status: string;
  createdAt: string;
  _count: {
    workspaceMembers: number;
    messages: number;
    initiatedCalls: number;
  };
}

interface AdminWorkspace {
  id: string;
  name: string;
  inviteCode: string;
  owner: { name: string; email: string };
  _count: { members: number; channels: number; calls: number };
}

export function AdminPanel() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [workspaces, setWorkspaces] = useState<AdminWorkspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, usersRes, wsRes] = await Promise.all([
        api.get<AdminOverview>('/admin/overview'),
        api.get<{ users: AdminUser[] }>('/admin/users'),
        api.get<{ workspaces: AdminWorkspace[] }>('/admin/workspaces'),
      ]);
      setOverview(ovRes.data);
      setUsers(usersRes.data.users);
      setWorkspaces(wsRes.data.workspaces);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  async function handleRoleChange(userId: string, role: 'USER' | 'PLATFORM_ADMIN') {
    try {
      await api.patch(`/admin/users/${userId}/role`, { role });
      await loadAdminData();
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }

  async function exportReport(format: 'json' | 'csv') {
    const res = await api.get<{
      generatedAt: string;
      totals: Record<string, number>;
      users: Array<{ name: string; email: string; role: string; status: string }>;
      workspaces: Array<{ name: string; inviteCode: string }>;
    }>('/admin/report');

    let blob: Blob;
    let filename: string;
    if (format === 'json') {
      blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      filename = 'connectsphere-admin-report.json';
    } else {
      const rows = [
        ['Type', 'Name', 'Email / Code', 'Role / Info', 'Status'],
        ...res.data.users.map((u) => ['User', u.name, u.email, u.role, u.status]),
        ...res.data.workspaces.map((w) => ['Workspace', w.name, w.inviteCode, '-', 'ACTIVE']),
      ];
      const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
      blob = new Blob([csv], { type: 'text/csv' });
      filename = 'connectsphere-admin-report.csv';
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-teal-600" />
              Administration & Platform Analytics
            </h2>
            <p className="text-xs text-slate-500">
              System health monitoring, usage metrics, user management, and report exports
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => exportReport('csv')}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => exportReport('json')}>
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </Button>
            <Button size="sm" variant="secondary" onClick={loadAdminData}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {loading || !overview ? (
          <p className="text-sm text-slate-400">Loading analytics...</p>
        ) : (
          <>
            {/* KPI Grid */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                icon={<Users className="h-5 w-5 text-teal-600" />}
                label="Registered Users"
                value={overview.stats.usersCount}
                sub={`${overview.stats.onlineUsersCount} online right now`}
              />
              <StatCard
                icon={<Building2 className="h-5 w-5 text-purple-600" />}
                label="Workspaces & Channels"
                value={overview.stats.workspacesCount}
                sub={`${overview.stats.channelsCount} total channels`}
              />
              <StatCard
                icon={<MessageSquare className="h-5 w-5 text-emerald-600" />}
                label="Messages & Files"
                value={overview.stats.messagesCount}
                sub={`${overview.stats.attachmentsCount} shared attachments`}
              />
              <StatCard
                icon={<Video className="h-5 w-5 text-amber-600" />}
                label="Meetings & AI Notes"
                value={overview.stats.callsCount}
                sub={`${overview.stats.activeCallsCount} active • ${overview.stats.summariesCount} AI summaries`}
              />
            </div>

            {/* Operational Health */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Activity className="h-5 w-5 text-emerald-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Operational Health</h3>
                    <p className="text-xs text-slate-500">
                      Node {overview.health.nodeVersion} • Database: {overview.health.database}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <Badge variant="emerald">{overview.health.status}</Badge>
                  <span className="text-slate-600">Uptime: {overview.health.uptimeSeconds}s</span>
                  <span className="text-slate-600">RSS: {overview.health.memoryRssMb} MB</span>
                  <span className="text-slate-600">Heap: {overview.health.heapUsedMb} MB</span>
                </div>
              </div>
            </section>

            {/* Users Table */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-4 text-sm font-bold text-slate-900">
                Platform Users ({users.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="pb-2.5">Name</th>
                      <th className="pb-2.5">Email</th>
                      <th className="pb-2.5">Status</th>
                      <th className="pb-2.5">Activity</th>
                      <th className="pb-2.5">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 font-semibold text-slate-900">{u.name}</td>
                        <td className="py-3 text-slate-500">{u.email}</td>
                        <td className="py-3">
                          <Badge variant={u.status === 'ONLINE' ? 'emerald' : 'default'}>
                            {u.status}
                          </Badge>
                        </td>
                        <td className="py-3 text-slate-500">
                          {u._count.workspaceMembers} ws • {u._count.messages} msgs •{' '}
                          {u._count.initiatedCalls} calls
                        </td>
                        <td className="py-3">
                          <select
                            value={u.role}
                            onChange={(e) =>
                              handleRoleChange(u.id, e.target.value as 'USER' | 'PLATFORM_ADMIN')
                            }
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800"
                          >
                            <option value="USER">USER</option>
                            <option value="PLATFORM_ADMIN">PLATFORM_ADMIN</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Workspaces Table */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileText className="h-4 w-4 text-teal-600" />
                Workspaces Overview ({workspaces.length})
              </h3>
              <div className="divide-y divide-slate-100">
                {workspaces.map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{w.name}</p>
                      <p className="text-slate-500">
                        Owner: {w.owner.name} ({w.owner.email}) • Code: {w.inviteCode}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Badge variant="blue">{w._count.members} members</Badge>
                      <Badge variant="default">{w._count.channels} channels</Badge>
                      <Badge variant="emerald">{w._count.calls} meetings</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">{icon}</div>
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
      <p className="mt-1 text-[11px] text-slate-500">{sub}</p>
    </div>
  );
}
