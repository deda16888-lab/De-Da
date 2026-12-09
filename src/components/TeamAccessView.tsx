import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetchJson } from '../lib/apiClient';
import { AuthorizedEmailEntry, TeamUser } from '../shared/cvTypes';

export const TeamAccessView: React.FC = () => {
  const { getToken, dbUser } = useAuth();
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [emails, setEmails] = useState<AuthorizedEmailEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<'hr' | 'admin'>('hr');
  const [submitting, setSubmitting] = useState(false);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetchJson<{
        users: TeamUser[];
        authorizedEmails: AuthorizedEmailEntry[];
      }>('/api/team', getToken);
      setUsers(res.users);
      setEmails(res.authorizedEmails);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team list.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetchJson('/api/team/emails', getToken, {
        method: 'POST',
        body: JSON.stringify({ email: newEmail.trim(), role: newRole }),
      });
      setNewEmail('');
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to authorize email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleUser = async (user: TeamUser) => {
    setError(null);
    try {
      await apiFetchJson(`/api/team/users/${user.id}`, getToken, {
        method: 'PATCH',
        body: JSON.stringify({
          authorized: !user.authorized,
          role: user.role,
        }),
      });
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user access.');
    }
  };

  const handleRoleChange = async (user: TeamUser, role: 'admin' | 'hr') => {
    setError(null);
    try {
      await apiFetchJson(`/api/team/users/${user.id}`, getToken, {
        method: 'PATCH',
        body: JSON.stringify({
          authorized: user.authorized,
          role,
        }),
      });
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user role.');
    }
  };

  const handleRemoveEmail = async (entryId: number) => {
    setError(null);
    try {
      await apiFetchJson(`/api/team/emails/${entryId}`, getToken, {
        method: 'DELETE',
      });
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove authorized email.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">HR Team Access</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Only authorized HR users can view candidate profiles, export Excel reports, or delete records.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Add Authorized Email */}
      <form
        onSubmit={handleInvite}
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[240px]">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Authorize HR Email (Google Account)
          </label>
          <input
            type="email"
            required
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="recruiter@company.com"
            className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="w-40">
          <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as 'hr' | 'admin')}
            className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="hr">HR Recruiter</option>
            <option value="admin">Admin HR</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          {submitting ? 'Authorizing...' : 'Authorize Email'}
        </button>
      </form>

      {/* Signed-in Users */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <h2 className="text-sm font-semibold text-slate-900">
            Registered HR Accounts ({users.length})
          </h2>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading team accounts...</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {users.map((u) => {
              const isSelf = dbUser?.id === u.id;
              return (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {u.displayName || u.email}
                      {isSelf ? ' (You)' : ''}
                    </div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <select
                      value={u.role}
                      disabled={isSelf}
                      onChange={(e) =>
                        handleRoleChange(u, e.target.value as 'admin' | 'hr')
                      }
                      className="px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg disabled:opacity-60"
                    >
                      <option value="hr">HR Recruiter</option>
                      <option value="admin">Admin HR</option>
                    </select>
                    <button
                      type="button"
                      disabled={isSelf}
                      onClick={() => handleToggleUser(u)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                        u.authorized
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      {u.authorized ? 'Authorized' : 'Approve Access'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Authorized Allowlist */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <h2 className="text-sm font-semibold text-slate-900">
            Pre-Authorized Email Allowlist ({emails.length})
          </h2>
        </div>
        <div className="divide-y divide-slate-200">
          {emails.map((entry) => {
            const isOwnEmail =
              dbUser?.email.toLowerCase() === entry.email.toLowerCase();
            return (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-4 px-5 py-3 text-sm"
              >
                <div className="flex items-center gap-2 text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{entry.email}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-xs text-slate-500">
                    {entry.role === 'admin' ? 'Admin HR' : 'HR Recruiter'}
                  </span>
                </div>
                {!isOwnEmail && (
                  <button
                    type="button"
                    onClick={() => handleRemoveEmail(entry.id)}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                    title="Remove authorized email"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
