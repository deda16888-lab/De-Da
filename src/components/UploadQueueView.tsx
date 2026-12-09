import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  RotateCw,
  Trash2,
  Upload,
  Eye,
} from 'lucide-react';
import { CvExtractionPayload, DuplicateMatch } from '../shared/cvTypes';

export interface UploadQueueItem {
  localId: string;
  file: File;
  status: 'queued' | 'extracting' | 'ready' | 'saved' | 'error';
  errorMessage?: string;
  extracted?: CvExtractionPayload;
  docxHtml?: string | null;
  duplicates?: DuplicateMatch[];
  savedCandidateId?: number;
}

interface UploadQueueViewProps {
  items: UploadQueueItem[];
  onAddFiles: (files: FileList | File[]) => void;
  onRetryItem: (localId: string) => void;
  onRetryAllFailed: () => void;
  onRemoveItem: (localId: string) => void;
  onReviewItem: (localId: string) => void;
  onViewSavedCandidate: (candidateId: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UploadQueueView: React.FC<UploadQueueViewProps> = ({
  items,
  onAddFiles,
  onRetryItem,
  onRetryAllFailed,
  onRemoveItem,
  onReviewItem,
  onViewSavedCandidate,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const extractingCount = items.filter(
    (i) => i.status === 'queued' || i.status === 'extracting'
  ).length;
  const readyItems = items.filter((i) => i.status === 'ready');
  const errorItems = items.filter((i) => i.status === 'error');
  const savedItems = items.filter((i) => i.status === 'saved');

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(Array.from(e.dataTransfer.files));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Upload Candidate CVs</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Drop or select 10 or more CVs at once (PDF, scanned PDF, DOCX, JPG, PNG). All files
            extract in parallel for review.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {errorItems.length > 0 && (
            <button
              type="button"
              onClick={onRetryAllFailed}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCw className="w-4 h-4" />
              Retry All Failed ({errorItems.length})
            </button>
          )}
          {readyItems.length > 0 && (
            <button
              type="button"
              onClick={() => onReviewItem(readyItems[0].localId)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Eye className="w-4 h-4" />
              Review Next Ready ({readyItems.length})
            </button>
          )}
        </div>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
          dragging
            ? 'border-blue-600 bg-blue-50/70'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              const selected = Array.from(e.target.files);
              e.target.value = '';
              onAddFiles(selected);
            }
          }}
          className="hidden"
        />
        <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-3">
          <Upload className="w-6 h-6" />
        </div>
        <p className="text-sm font-medium text-slate-900 mb-1">
          Drag and drop one or many candidate CV files here
        </p>
        <p className="text-xs text-slate-500 mb-4">
          Upload 10+ files in a single batch · PDF, scanned PDF, DOCX, JPG, and PNG up to 15 MB each
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <FileUp className="w-4 h-4" />
          Select CV Files
        </button>
      </div>

      {/* Queue List */}
      {items.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 bg-slate-50/60">
            <span className="text-sm font-semibold text-slate-900">
              Upload Queue ({items.length})
            </span>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
              {extractingCount > 0 && (
                <>
                  <span className="text-blue-700 font-medium">
                    {extractingCount} extracting
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{readyItems.length} ready for review</span>
              <span aria-hidden="true">·</span>
              <span>{savedItems.length} saved</span>
              {errorItems.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-700 font-medium">{errorItems.length} failed</span>
                </>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {items.map((item) => {
              const nameEn = item.extracted
                ? [item.extracted.identity.firstName, item.extracted.identity.lastName]
                    .filter(Boolean)
                    .join(' ')
                : '';
              const nameKh = item.extracted
                ? [item.extracted.identity.firstNameKh, item.extracted.identity.lastNameKh]
                    .filter(Boolean)
                    .join(' ')
                : '';
              const extractedName = [nameEn, nameKh].filter(Boolean).join(' / ');

              return (
                <div
                  key={item.localId}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate max-w-md">
                        {item.file.name}
                      </span>
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        {formatBytes(item.file.size)}
                      </span>
                    </div>

                    {item.status === 'queued' && (
                      <p className="text-xs text-slate-500 mt-1">Waiting in queue...</p>
                    )}

                    {item.status === 'extracting' && (
                      <p className="inline-flex items-center gap-1.5 text-xs text-blue-700 mt-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Reading CV and extracting structured fields...
                      </p>
                    )}

                    {item.status === 'ready' && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1">
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Extracted
                        </span>
                        {extractedName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-900 font-medium">{extractedName}</span>
                          </>
                        )}
                        {item.extracted?.identity.phone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {item.extracted.identity.phone}
                            </span>
                          </>
                        )}
                        {item.duplicates && item.duplicates.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Possible duplicate ({item.duplicates.length})
                            </span>
                          </>
                        )}
                      </div>
                    )}

                    {item.status === 'saved' && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700 mt-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Saved as Candidate #{item.savedCandidateId}</span>
                        {extractedName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-700">{extractedName}</span>
                          </>
                        )}
                      </div>
                    )}

                    {item.status === 'error' && (
                      <p className="inline-flex items-start gap-1.5 text-xs text-red-700 mt-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{item.errorMessage || 'Extraction failed.'}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => onRetryItem(item.localId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        Retry
                      </button>
                    )}

                    {item.status === 'ready' && (
                      <button
                        type="button"
                        onClick={() => onReviewItem(item.localId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Review &amp; Save
                      </button>
                    )}

                    {item.status === 'saved' && item.savedCandidateId && (
                      <button
                        type="button"
                        onClick={() => onViewSavedCandidate(item.savedCandidateId!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Open Record
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.localId)}
                      className="p-1.5 text-slate-400 hover:text-red-700 transition-colors cursor-pointer"
                      title="Remove from queue"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
