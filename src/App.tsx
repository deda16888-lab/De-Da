import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, Upload } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LoginView } from './components/LoginView';
import {
  CandidateFilterState,
  CandidateListView,
  EMPTY_FILTERS,
} from './components/CandidateListView';
import { UploadQueueItem, UploadQueueView } from './components/UploadQueueView';
import { CvReviewScreen } from './components/CvReviewScreen';
import { TeamAccessView } from './components/TeamAccessView';
import { apiFetchJson } from './lib/apiClient';
import { CandidateRecord, CvExtractionPayload, DuplicateMatch } from './shared/cvTypes';

type ActiveTab = 'candidates' | 'upload' | 'team';

type ReviewTarget =
  | { mode: 'queue'; localId: string }
  | { mode: 'saved'; candidate: CandidateRecord };

function buildSearchUrl(filters: CandidateFilterState): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v.trim()) params.set(k, v.trim());
  }
  const qs = params.toString();
  return qs ? `/api/candidates?${qs}` : '/api/candidates';
}

const WorkspaceShell: React.FC = () => {
  const { firebaseUser, dbUser, loading, signOutUser, getToken } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('candidates');
  const [candidates, setCandidates] = useState<CandidateRecord[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [filters, setFilters] = useState<CandidateFilterState>(EMPTY_FILTERS);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);

  const inFlightIdsRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<UploadQueueItem[]>([]);
  queueRef.current = queue;

  const loadCandidates = useCallback(
    async (activeFilters: CandidateFilterState) => {
      if (!dbUser?.authorized) return;
      setListLoading(true);
      setListError(null);
      try {
        const res = await apiFetchJson<{ candidates: CandidateRecord[] }>(
          buildSearchUrl(activeFilters),
          getToken
        );
        setCandidates(res.candidates);
      } catch (err) {
        setListError(err instanceof Error ? err.message : 'Failed to load candidates.');
      } finally {
        setListLoading(false);
      }
    },
    [dbUser?.authorized, getToken]
  );

  // Debounced candidate search when filters change
  useEffect(() => {
    if (!dbUser?.authorized) return;
    const timer = setTimeout(() => {
      loadCandidates(filters);
    }, 200);
    return () => clearTimeout(timer);
  }, [dbUser?.authorized, filters, loadCandidates]);

  const runExtraction = useCallback(
    async (item: UploadQueueItem) => {
      inFlightIdsRef.current.add(item.localId);
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, status: 'extracting', errorMessage: undefined }
            : q
        )
      );

      try {
        const fd = new FormData();
        fd.append('file', item.file, item.file.name);

        const res = await apiFetchJson<{
          extracted: CvExtractionPayload;
          duplicates: DuplicateMatch[];
          docxHtml: string | null;
        }>('/api/candidates/extract', getToken, {
          method: 'POST',
          body: fd,
        });

        inFlightIdsRef.current.delete(item.localId);
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? {
                  ...q,
                  status: 'ready',
                  extracted: res.extracted,
                  duplicates: res.duplicates,
                  docxHtml: res.docxHtml,
                }
              : q
          )
        );
      } catch (err) {
        inFlightIdsRef.current.delete(item.localId);
        const msg = err instanceof Error ? err.message : 'Extraction failed.';
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: 'error', errorMessage: msg }
              : q
          )
        );
      }
    },
    [getToken]
  );

  // Process up to 10 queued files concurrently so batch uploads of 10+ CVs start right away
  useEffect(() => {
    if (!dbUser?.authorized) return;
    const queuedItems = queue.filter(
      (q) => q.status === 'queued' && !inFlightIdsRef.current.has(q.localId)
    );
    if (queuedItems.length === 0) return;

    const availableSlots = Math.max(0, 10 - inFlightIdsRef.current.size);
    if (availableSlots <= 0) return;

    queuedItems.slice(0, availableSlots).forEach((item) => {
      runExtraction(item);
    });
  }, [queue, dbUser?.authorized, runExtraction]);

  const handleAddFiles = async (files: FileList | File[]) => {
    const rawFiles = Array.from(files);
    const bufferedFiles = await Promise.all(
      rawFiles.map(async (file) => {
        try {
          const buffer = await file.arrayBuffer();
          return new File([buffer], file.name, {
            type: file.type,
            lastModified: file.lastModified,
          });
        } catch {
          return file;
        }
      })
    );
    const newItems: UploadQueueItem[] = bufferedFiles.map((file) => ({
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      status: 'queued',
    }));
    setQueue((prev) => [...newItems, ...prev]);
  };

  const handleRetryItem = (localId: string) => {
    setQueue((prev) =>
      prev.map((q) =>
        q.localId === localId ? { ...q, status: 'queued', errorMessage: undefined } : q
      )
    );
  };

  const handleRetryAllFailed = () => {
    setQueue((prev) =>
      prev.map((q) =>
        q.status === 'error' ? { ...q, status: 'queued', errorMessage: undefined } : q
      )
    );
  };

  const handleRemoveItem = (localId: string) => {
    setQueue((prev) => prev.filter((q) => q.localId !== localId));
    if (reviewTarget?.mode === 'queue' && reviewTarget.localId === localId) {
      setReviewTarget(null);
    }
  };

  const handleOpenSavedCandidate = async (candidateId: number) => {
    try {
      const res = await apiFetchJson<{ candidate: CandidateRecord }>(
        `/api/candidates/${candidateId}`,
        getToken
      );
      setReviewTarget({ mode: 'saved', candidate: res.candidate });
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Failed to open candidate.');
    }
  };

  const handleDeleteCandidate = async (candidateId: number) => {
    await apiFetchJson(`/api/candidates/${candidateId}`, getToken, {
      method: 'DELETE',
    });
    setCandidates((prev) => prev.filter((c) => c.id !== candidateId));
    if (reviewTarget?.mode === 'saved' && reviewTarget.candidate.id === candidateId) {
      setReviewTarget(null);
    }
  };

  if (loading || !firebaseUser || !dbUser || !dbUser.authorized) {
    return <LoginView />;
  }

  const readyQueueCount = queue.filter((q) => q.status === 'ready').length;

  const activeQueueItem =
    reviewTarget?.mode === 'queue'
      ? queue.find((q) => q.localId === reviewTarget.localId) ?? null
      : null;

  const nextReadyItem =
    reviewTarget?.mode === 'queue'
      ? queue.find(
          (q) => q.status === 'ready' && q.localId !== reviewTarget.localId
        ) ?? null
      : null;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setReviewTarget(null);
              setActiveTab('candidates');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Talenta KH
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setReviewTarget(null);
                setActiveTab('candidates');
              }}
              className={`py-1 whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
                activeTab === 'candidates' && !reviewTarget
                  ? 'text-slate-900 border-blue-700'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              Candidates
            </button>
            <button
              type="button"
              onClick={() => {
                setReviewTarget(null);
                setActiveTab('upload');
              }}
              className={`py-1 whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
                activeTab === 'upload' && !reviewTarget
                  ? 'text-slate-900 border-blue-700'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              Upload CVs{readyQueueCount > 0 ? ` (${readyQueueCount})` : ''}
            </button>
            {dbUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => {
                  setReviewTarget(null);
                  setActiveTab('team');
                }}
                className={`py-1 whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
                  activeTab === 'team' && !reviewTarget
                    ? 'text-slate-900 border-blue-700'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                Team Access
              </button>
            )}
          </nav>

          {/* Zone 3: User sign-out / primary upload trigger */}
          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 truncate max-w-[180px]">
              {dbUser.email}
            </span>
            <button
              type="button"
              onClick={() => {
                setReviewTarget(null);
                setActiveTab('upload');
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload CVs
            </button>
            <button
              type="button"
              onClick={signOutUser}
              title="Sign out"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {reviewTarget?.mode === 'queue' && activeQueueItem && activeQueueItem.extracted ? (
          <CvReviewScreen
            initialData={activeQueueItem.extracted}
            localFile={activeQueueItem.file}
            docxHtml={activeQueueItem.docxHtml}
            initialDuplicates={activeQueueItem.duplicates ?? []}
            hasNextPending={Boolean(nextReadyItem)}
            onSaved={(saved, goNext) => {
              setQueue((prev) =>
                prev.map((q) =>
                  q.localId === activeQueueItem.localId
                    ? { ...q, status: 'saved', savedCandidateId: saved.id }
                    : q
                )
              );
              loadCandidates(filters);
              if (goNext && nextReadyItem) {
                setReviewTarget({ mode: 'queue', localId: nextReadyItem.localId });
              } else {
                setReviewTarget({ mode: 'saved', candidate: saved });
              }
            }}
            onCancel={() => {
              setReviewTarget(null);
              setActiveTab('upload');
            }}
            onOpenExistingCandidate={handleOpenSavedCandidate}
          />
        ) : reviewTarget?.mode === 'saved' ? (
          <CvReviewScreen
            candidateId={reviewTarget.candidate.id}
            initialData={reviewTarget.candidate}
            fileName={reviewTarget.candidate.file?.fileName}
            mimeType={reviewTarget.candidate.file?.mimeType}
            initialDuplicates={reviewTarget.candidate.duplicates}
            onSaved={(saved) => {
              setReviewTarget({ mode: 'saved', candidate: saved });
              loadCandidates(filters);
            }}
            onCancel={() => {
              setReviewTarget(null);
              setActiveTab('candidates');
            }}
            onOpenExistingCandidate={handleOpenSavedCandidate}
          />
        ) : activeTab === 'upload' ? (
          <UploadQueueView
            items={queue}
            onAddFiles={handleAddFiles}
            onRetryItem={handleRetryItem}
            onRetryAllFailed={handleRetryAllFailed}
            onRemoveItem={handleRemoveItem}
            onReviewItem={(localId) => setReviewTarget({ mode: 'queue', localId })}
            onViewSavedCandidate={handleOpenSavedCandidate}
          />
        ) : activeTab === 'team' && dbUser.role === 'admin' ? (
          <TeamAccessView />
        ) : (
          <CandidateListView
            candidates={candidates}
            loading={listLoading}
            error={listError}
            filters={filters}
            onChangeFilters={setFilters}
            onOpenCandidate={handleOpenSavedCandidate}
            onDeleteCandidate={handleDeleteCandidate}
            onGoUpload={() => setActiveTab('upload')}
          />
        )}
      </main>
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceShell />
    </AuthProvider>
  );
}
