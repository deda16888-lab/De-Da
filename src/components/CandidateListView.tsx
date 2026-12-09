import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Filter,
  Search,
  Trash2,
  Upload,
  X,
  Eye,
} from 'lucide-react';
import { CandidateRecord } from '../shared/cvTypes';
import { useAuth } from '../contexts/AuthContext';
import { apiFetchBlob } from '../lib/apiClient';

export interface CandidateFilterState {
  q: string;
  name: string;
  phone: string;
  skill: string;
  school: string;
  company: string;
  position: string;
  gender: string;
}

export const EMPTY_FILTERS: CandidateFilterState = {
  q: '',
  name: '',
  phone: '',
  skill: '',
  school: '',
  company: '',
  position: '',
  gender: '',
};

interface CandidateListViewProps {
  candidates: CandidateRecord[];
  loading: boolean;
  error: string | null;
  filters: CandidateFilterState;
  onChangeFilters: (next: CandidateFilterState) => void;
  onOpenCandidate: (id: number) => void;
  onDeleteCandidate: (id: number) => Promise<void>;
  onGoUpload: () => void;
}

export const CandidateListView: React.FC<CandidateListViewProps> = ({
  candidates,
  loading,
  error,
  filters,
  onChangeFilters,
  onOpenCandidate,
  onDeleteCandidate,
  onGoUpload,
}) => {
  const { getToken } = useAuth();
  const [showFilters, setShowFilters] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CandidateRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const visibleIdSet = useMemo(() => new Set(candidates.map((c) => c.id)), [candidates]);
  const effectiveSelected = useMemo(
    () => selectedIds.filter((id) => visibleIdSet.has(id)),
    [selectedIds, visibleIdSet]
  );

  const allSelected =
    candidates.length > 0 && effectiveSelected.length === candidates.length;

  const activeFilterCount = useMemo(() => {
    return [
      filters.name,
      filters.phone,
      filters.skill,
      filters.school,
      filters.company,
      filters.position,
      filters.gender,
    ].filter((v) => v.trim().length > 0).length;
  }, [filters]);

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(candidates.map((c) => c.id));
    }
  };

  const toggleOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleExportExcel = async (mode: 'selected' | 'all') => {
    setExporting(true);
    setExportError(null);
    try {
      const body =
        mode === 'selected' && effectiveSelected.length > 0
          ? { candidateIds: effectiveSelected }
          : { filters };

      const { blob } = await apiFetchBlob('/api/candidates/export', getToken, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `candidates_export_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Excel export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadOriginalCv = async (c: CandidateRecord) => {
    try {
      const { blob } = await apiFetchBlob(
        `/api/candidates/${c.id}/file?download=1`,
        getToken
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = c.file?.fileName || `candidate_${c.id}_cv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to download original CV.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteCandidate(deleteTarget.id);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Candidates</h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            {candidates.length} {candidates.length === 1 ? 'candidate' : 'candidates'} stored in shared HR database
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {effectiveSelected.length > 0 && (
            <button
              type="button"
              disabled={exporting}
              onClick={() => handleExportExcel('selected')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Selected ({effectiveSelected.length})
            </button>
          )}
          <button
            type="button"
            disabled={exporting || candidates.length === 0}
            onClick={() => handleExportExcel('all')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            {exporting ? 'Exporting...' : 'Export All to Excel'}
          </button>
          <button
            type="button"
            onClick={onGoUpload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            Upload CVs
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.q}
              onChange={(e) => onChangeFilters({ ...filters, q: e.target.value })}
              placeholder="Search in English or Khmer (name, phone, skill, school, company, position)..."
              className="w-full pl-10 pr-9 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {filters.q && (
              <button
                type="button"
                onClick={() => onChangeFilters({ ...filters, q: '' })}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((s) => !s)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showFilters || activeFilterCount > 0
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-4 h-4" />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>

          {(activeFilterCount > 0 || filters.q) && (
            <button
              type="button"
              onClick={() => onChangeFilters(EMPTY_FILTERS)}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
            >
              Reset all
            </button>
          )}
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
            <FilterInput
              label="Name (EN / KH)"
              value={filters.name}
              onChange={(v) => onChangeFilters({ ...filters, name: v })}
              placeholder="e.g. Sokha or សុខា"
            />
            <FilterInput
              label="Phone"
              value={filters.phone}
              onChange={(v) => onChangeFilters({ ...filters, phone: v })}
              placeholder="e.g. 012 345 678"
            />
            <FilterInput
              label="Skill"
              value={filters.skill}
              onChange={(v) => onChangeFilters({ ...filters, skill: v })}
              placeholder="e.g. Accounting, Excel"
            />
            <FilterInput
              label="School / University"
              value={filters.school}
              onChange={(v) => onChangeFilters({ ...filters, school: v })}
              placeholder="e.g. RUPP, ITC"
            />
            <FilterInput
              label="Company"
              value={filters.company}
              onChange={(v) => onChangeFilters({ ...filters, company: v })}
              placeholder="e.g. ACLEDA, Smart"
            />
            <FilterInput
              label="Position / Role"
              value={filters.position}
              onChange={(v) => onChangeFilters({ ...filters, position: v })}
              placeholder="e.g. Accountant, Officer"
            />
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Gender
              </label>
              <select
                value={filters.gender}
                onChange={(e) => onChangeFilters({ ...filters, gender: e.target.value })}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">All genders</option>
                <option value="F">Female (F)</option>
                <option value="M">Male (M)</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {(error || exportError) && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error || exportError}
        </div>
      )}

      {/* Candidate Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : candidates.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900 mb-1">
              {activeFilterCount > 0 || filters.q
                ? 'No candidates match your current search or filters'
                : 'No candidates saved yet'}
            </p>
            <p className="text-xs text-slate-500 mb-5">
              {activeFilterCount > 0 || filters.q
                ? 'Try clearing some filters or searching with another keyword.'
                : 'Upload one or many CVs to extract candidate profiles and export them to Excel.'}
            </p>
            {activeFilterCount === 0 && !filters.q && (
              <button
                type="button"
                onClick={onGoUpload}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Upload First CV
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="Select all candidates"
                      className="rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3">ID</th>
                  <th className="py-3 px-3">Candidate Name</th>
                  <th className="py-3 px-3">Sex</th>
                  <th className="py-3 px-3">Contact</th>
                  <th className="py-3 px-3">Higher Education</th>
                  <th className="py-3 px-3">Experience</th>
                  <th className="py-3 px-3">Skills</th>
                  <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {candidates.map((c) => {
                  const nameEn = [c.identity.firstName, c.identity.lastName]
                    .filter(Boolean)
                    .join(' ');
                  const nameKh = [c.identity.firstNameKh, c.identity.lastNameKh]
                    .filter(Boolean)
                    .join(' ');
                  const latestEdu = c.education[0];
                  const latestExp = c.experience[0];
                  const isSelected = effectiveSelected.includes(c.id);

                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-50/80 transition-colors align-top ${
                        isSelected ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleOne(c.id)}
                          aria-label={`Select candidate ${nameEn || nameKh || c.id}`}
                          className="rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer mt-1"
                        />
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        #{c.id}
                      </td>
                      <td className="py-3.5 px-3 min-w-[180px]">
                        <button
                          type="button"
                          onClick={() => onOpenCandidate(c.id)}
                          className="text-left group cursor-pointer"
                        >
                          {nameKh && (
                            <div className="font-semibold text-slate-900 group-hover:text-blue-700">
                              {nameKh}
                            </div>
                          )}
                          <div
                            className={`${
                              nameKh
                                ? 'text-xs text-slate-600 mt-0.5'
                                : 'font-semibold text-slate-900 group-hover:text-blue-700'
                            }`}
                          >
                            {nameEn || (!nameKh ? 'Unnamed Candidate' : '')}
                          </div>
                        </button>
                        {c.duplicates.length > 0 && (
                          <div className="inline-flex items-center gap-1 text-xs text-amber-700 font-medium mt-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Duplicate ({c.duplicates.length})
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {c.identity.gender || '—'}
                      </td>
                      <td className="py-3.5 px-3 min-w-[160px]">
                        <div className="text-xs font-mono tabular-nums text-slate-800">
                          {c.identity.phone || '—'}
                        </div>
                        {c.identity.email && (
                          <div className="text-xs text-slate-500 truncate max-w-[190px] mt-0.5">
                            {c.identity.email}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 min-w-[190px] max-w-[240px]">
                        {latestEdu ? (
                          <div className="text-xs text-slate-800">
                            <div className="font-medium truncate">
                              {latestEdu.school || '—'}
                            </div>
                            <div className="text-slate-500 truncate">
                              {[latestEdu.major, latestEdu.endDate]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                            {c.education.length > 1 && (
                              <div className="text-slate-400 mt-0.5 tabular-nums">
                                +{c.education.length - 1} more
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 min-w-[190px] max-w-[240px]">
                        {latestExp ? (
                          <div className="text-xs text-slate-800">
                            <div className="font-medium truncate">
                              {latestExp.jobTitle || '—'}
                            </div>
                            <div className="text-slate-500 truncate">
                              {latestExp.company || '—'}
                            </div>
                            {c.experience.length > 1 && (
                              <div className="text-slate-400 mt-0.5 tabular-nums">
                                +{c.experience.length - 1} more
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 max-w-[190px]">
                        {c.skills.length > 0 ? (
                          <div className="text-xs text-slate-700 leading-relaxed">
                            {c.skills.slice(0, 4).join(' · ')}
                            {c.skills.length > 4 ? ` · +${c.skills.length - 4}` : ''}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenCandidate(c.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Review
                          </button>
                          {c.file && (
                            <button
                              type="button"
                              onClick={() => handleDownloadOriginalCv(c)}
                              title={`Download ${c.file.fileName}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            title="Delete candidate permanently"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Permanent Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-lg">
            <h2 className="text-base font-semibold text-slate-900 mb-2">
              Permanently Delete Candidate #{deleteTarget.id}?
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              This will permanently remove{' '}
              <span className="font-medium text-slate-900">
                {[
                  deleteTarget.identity.firstName,
                  deleteTarget.identity.lastName,
                  deleteTarget.identity.firstNameKh,
                  deleteTarget.identity.lastNameKh,
                ]
                  .filter(Boolean)
                  .join(' ') || `Candidate #${deleteTarget.id}`}
              </span>
              , all extracted education, experience, language, training, and reference rows, and
              their stored original CV file. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const FilterInput: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}> = ({ label, value, onChange, placeholder }) => (
  <div>
    <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
    />
  </div>
);
