import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetchBlob, apiFetchJson } from '../lib/apiClient';

interface CvDocumentViewerProps {
  candidateId?: number;
  localFile?: File | null;
  docxHtml?: string | null;
  fileName?: string;
  mimeType?: string;
}

const ALLOWED_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'br',
]);

function renderSafeNode(node: ChildNode, key: string): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  const children = Array.from(el.childNodes).map((child, idx) =>
    renderSafeNode(child, `${key}-${idx}`)
  );

  if (!ALLOWED_TAGS.has(tag)) {
    return <React.Fragment key={key}>{children}</React.Fragment>;
  }

  switch (tag) {
    case 'br':
      return <br key={key} />;
    case 'h1':
      return (
        <h1 key={key} className="text-lg font-semibold text-slate-900 mt-4 mb-2">
          {children}
        </h1>
      );
    case 'h2':
      return (
        <h2 key={key} className="text-base font-semibold text-slate-900 mt-4 mb-1.5">
          {children}
        </h2>
      );
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return (
        <h3 key={key} className="text-sm font-semibold text-slate-900 mt-3 mb-1">
          {children}
        </h3>
      );
    case 'p':
      return (
        <p key={key} className="text-sm text-slate-700 leading-relaxed mb-2">
          {children}
        </p>
      );
    case 'ul':
      return (
        <ul key={key} className="list-disc pl-5 text-sm text-slate-700 space-y-1 mb-2">
          {children}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} className="list-decimal pl-5 text-sm text-slate-700 space-y-1 mb-2">
          {children}
        </ol>
      );
    case 'li':
      return <li key={key}>{children}</li>;
    case 'table':
      return (
        <div key={key} className="overflow-x-auto my-3 border border-slate-200 rounded-md">
          <table className="w-full text-xs text-left border-collapse">{children}</table>
        </div>
      );
    case 'thead':
      return (
        <thead key={key} className="bg-slate-50">
          {children}
        </thead>
      );
    case 'tbody':
      return <tbody key={key}>{children}</tbody>;
    case 'tr':
      return (
        <tr key={key} className="border-b border-slate-200">
          {children}
        </tr>
      );
    case 'th':
      return (
        <th key={key} className="px-2.5 py-1.5 font-semibold text-slate-800 border-r border-slate-200 last:border-r-0">
          {children}
        </th>
      );
    case 'td':
      return (
        <td key={key} className="px-2.5 py-1.5 text-slate-700 border-r border-slate-200 last:border-r-0 align-top">
          {children}
        </td>
      );
    case 'strong':
    case 'b':
      return (
        <strong key={key} className="font-semibold text-slate-900">
          {children}
        </strong>
      );
    case 'em':
    case 'i':
      return <em key={key}>{children}</em>;
    case 'u':
      return <u key={key}>{children}</u>;
    default:
      return <React.Fragment key={key}>{children}</React.Fragment>;
  }
}

export const CvDocumentViewer: React.FC<CvDocumentViewerProps> = ({
  candidateId,
  localFile,
  docxHtml: initialDocxHtml,
  fileName: propFileName,
  mimeType: propMimeType,
}) => {
  const { getToken } = useAuth();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [fetchedDocxHtml, setFetchedDocxHtml] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const fileName = localFile?.name ?? propFileName ?? 'Original CV';
  const mimeType = localFile?.type || propMimeType || '';
  const isDocx =
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    fileName.toLowerCase().endsWith('.docx');
  const isPdf = mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
  const isImage =
    mimeType.startsWith('image/') || /\.(jpg|jpeg|png)$/i.test(fileName);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function load() {
      setError(null);
      setZoom(1);

      if (localFile) {
        createdUrl = URL.createObjectURL(localFile);
        setBlobUrl(createdUrl);
        return;
      }

      if (!candidateId) {
        setBlobUrl(null);
        return;
      }

      setLoading(true);
      try {
        if (isDocx && !initialDocxHtml) {
          const previewData = await apiFetchJson<{ docxHtml: string }>(
            `/api/candidates/${candidateId}/file?preview=docx-html`,
            getToken
          );
          if (active) setFetchedDocxHtml(previewData.docxHtml);
        }

        const { blob } = await apiFetchBlob(
          `/api/candidates/${candidateId}/file`,
          getToken
        );
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load original CV file.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [candidateId, localFile, isDocx, initialDocxHtml, getToken]);

  const effectiveDocxHtml = initialDocxHtml ?? fetchedDocxHtml;

  const safeDocxNodes = useMemo(() => {
    if (!effectiveDocxHtml) return null;
    const parser = new DOMParser();
    const doc = parser.parseFromString(effectiveDocxHtml, 'text/html');
    return Array.from(doc.body.childNodes).map((node, idx) =>
      renderSafeNode(node, `docx-${idx}`)
    );
  }, [effectiveDocxHtml]);

  return (
    <div className="flex flex-col h-full bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="text-sm font-medium text-slate-900 truncate" title={fileName}>
            {fileName}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isImage && (
            <div className="flex items-center gap-1 border border-slate-200 rounded-lg bg-white px-1 py-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono tabular-nums text-slate-600 px-1">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                title="Reset zoom"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {blobUrl && (
            <a
              href={blobUrl}
              download={fileName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-slate-100/70">
        {loading && (
          <div className="h-full flex items-center justify-center p-8 text-sm text-slate-500">
            Loading original CV document...
          </div>
        )}

        {error && (
          <div className="p-6 text-sm text-red-700 bg-red-50 border-b border-red-200">
            {error}
          </div>
        )}

        {!loading && !error && !localFile && !candidateId && (
          <div className="h-full flex items-center justify-center p-8 text-sm text-slate-500">
            No original CV file attached to this record.
          </div>
        )}

        {!loading && !error && isPdf && blobUrl && (
          <iframe
            src={blobUrl}
            title={fileName}
            className="w-full h-full min-h-[520px] border-0 bg-white"
          />
        )}

        {!loading && !error && isImage && blobUrl && (
          <div className="p-4 flex items-start justify-center min-h-full">
            <img
              src={blobUrl}
              alt={fileName}
              referrerPolicy="no-referrer"
              style={{ width: `${zoom * 100}%` }}
              className="max-w-none rounded-lg border border-slate-200 bg-white shadow-xs"
            />
          </div>
        )}

        {!loading && !error && isDocx && (
          <div className="p-6">
            <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-2xl mx-auto">
              {safeDocxNodes && safeDocxNodes.length > 0 ? (
                <div>{safeDocxNodes}</div>
              ) : (
                <p className="text-sm text-slate-500">
                  Preview text is unavailable for this Word file. Use the Download button above to open it locally.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
