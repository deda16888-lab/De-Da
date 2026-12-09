import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Save,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  CandidateRecord,
  CvExtractionPayload,
  DuplicateMatch,
} from '../shared/cvTypes';
import { useAuth } from '../contexts/AuthContext';
import { apiFetchJson } from '../lib/apiClient';
import { CvDocumentViewer } from './CvDocumentViewer';

interface CvReviewScreenProps {
  candidateId?: number;
  initialData: CvExtractionPayload;
  localFile?: File | null;
  docxHtml?: string | null;
  fileName?: string;
  mimeType?: string;
  initialDuplicates?: DuplicateMatch[];
  hasNextPending?: boolean;
  onSaved: (saved: CandidateRecord, goNext?: boolean) => void;
  onCancel: () => void;
  onOpenExistingCandidate?: (id: number) => void;
}

function emptyToNull(val: string): string | null {
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export const CvReviewScreen: React.FC<CvReviewScreenProps> = ({
  candidateId,
  initialData,
  localFile,
  docxHtml,
  fileName,
  mimeType,
  initialDuplicates = [],
  hasNextPending = false,
  onSaved,
  onCancel,
  onOpenExistingCandidate,
}) => {
  const { getToken } = useAuth();
  const [form, setForm] = useState<CvExtractionPayload>(() =>
    structuredClone(initialData)
  );
  const [newSkill, setNewSkill] = useState('');
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>(initialDuplicates);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync form when switching between candidates or queue items
  useEffect(() => {
    setForm(structuredClone(initialData));
    setDuplicates(initialDuplicates);
    setSaveError(null);
    setSavedNotice(false);
  }, [candidateId, initialData, initialDuplicates]);

  // Live duplicate detection whenever phone or email changes
  useEffect(() => {
    const phone = form.identity.phone;
    const email = form.identity.email;
    if (!phone && !email) {
      setDuplicates([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await apiFetchJson<{ duplicates: DuplicateMatch[] }>(
          '/api/candidates/check-duplicates',
          getToken,
          {
            method: 'POST',
            body: JSON.stringify({
              phone,
              email,
              excludeCandidateId: candidateId,
            }),
          }
        );
        setDuplicates(res.duplicates);
      } catch {
        // Non-blocking duplicate check
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [form.identity.phone, form.identity.email, candidateId, getToken]);

  const setIdentity = (key: keyof CvExtractionPayload['identity'], value: string) => {
    setForm((prev) => ({
      ...prev,
      identity: {
        ...prev.identity,
        [key]: emptyToNull(value),
      },
    }));
  };

  const handleAddSkill = () => {
    const trimmed = newSkill.trim();
    if (!trimmed) return;
    if (!form.skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setForm((prev) => ({ ...prev, skills: [...prev.skills, trimmed] }));
    }
    setNewSkill('');
  };

  const handleSave = async (goNext = false) => {
    setSaving(true);
    setSaveError(null);
    setSavedNotice(false);

    try {
      let savedCandidate: CandidateRecord;
      if (candidateId) {
        const res = await apiFetchJson<{ candidate: CandidateRecord }>(
          `/api/candidates/${candidateId}`,
          getToken,
          {
            method: 'PUT',
            body: JSON.stringify(form),
          }
        );
        savedCandidate = res.candidate;
      } else {
        const fd = new FormData();
        fd.append('payload', JSON.stringify(form));
        if (localFile) {
          fd.append('file', localFile, localFile.name);
        }
        const res = await apiFetchJson<{ candidate: CandidateRecord }>(
          '/api/candidates',
          getToken,
          {
            method: 'POST',
            body: fd,
          }
        );
        savedCandidate = res.candidate;
      }

      setSavedNotice(true);
      onSaved(savedCandidate, goNext);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save candidate.');
    } finally {
      setSaving(false);
    }
  };

  const displayName =
    [form.identity.firstName, form.identity.lastName].filter(Boolean).join(' ') ||
    [form.identity.firstNameKh, form.identity.lastNameKh].filter(Boolean).join(' ') ||
    'New Candidate';

  return (
    <div className="flex flex-col gap-4">
      {/* Review Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-slate-900 truncate">
              {candidateId ? `Review Candidate #${candidateId}: ${displayName}` : `Review Extracted CV: ${displayName}`}
            </h1>
            <p className="text-xs text-slate-500">
              Verify extracted fields against the original document on the left, then click Save.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="w-4 h-4" />
              Saved
            </span>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save'}
          </button>
          {!candidateId && hasNextPending && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Save &amp; Next CV
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {saveError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {saveError}
        </div>
      )}

      {/* Duplicate Candidate Warning */}
      {duplicates.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-950">
                Possible Duplicate Candidate Detected
              </p>
              <p className="text-xs text-amber-900 mt-0.5 mb-2">
                An existing record shares the same phone number or email address:
              </p>
              <div className="space-y-1.5">
                {duplicates.map((d) => {
                  const en = [d.firstName, d.lastName].filter(Boolean).join(' ');
                  const kh = [d.firstNameKh, d.lastNameKh].filter(Boolean).join(' ');
                  const label = [en, kh].filter(Boolean).join(' / ') || `Candidate #${d.id}`;
                  return (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white/80 border border-amber-200 rounded-lg px-3 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-slate-800">
                        <span className="font-mono font-semibold tabular-nums">#{d.id}</span>
                        <span className="font-medium">{label}</span>
                        <span aria-hidden="true">·</span>
                        <span>Matched by {d.matchReasons.join(' & ')}</span>
                        {d.phone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{d.phone}</span>
                          </>
                        )}
                        {d.email && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{d.email}</span>
                          </>
                        )}
                      </div>
                      {onOpenExistingCandidate && (
                        <button
                          type="button"
                          onClick={() => onOpenExistingCandidate(d.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Open Existing
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Split-Screen: Original CV Left, Editable Form Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 lg:h-[calc(100vh-12rem)] min-h-[540px]">
          <CvDocumentViewer
            candidateId={candidateId}
            localFile={localFile}
            docxHtml={docxHtml}
            fileName={fileName}
            mimeType={mimeType}
          />
        </div>

        <div className="lg:col-span-7 lg:h-[calc(100vh-12rem)] overflow-y-auto space-y-5 pr-1">
          {/* Section 1: Identity */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-4 pb-2 border-b border-slate-100">
              Identity &amp; Contact Details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <FieldInput
                label="First Name (English)"
                value={form.identity.firstName ?? ''}
                onChange={(v) => setIdentity('firstName', v)}
              />
              <FieldInput
                label="Last Name (English)"
                value={form.identity.lastName ?? ''}
                onChange={(v) => setIdentity('lastName', v)}
              />
              <FieldInput
                label="First Name (Khmer)"
                value={form.identity.firstNameKh ?? ''}
                onChange={(v) => setIdentity('firstNameKh', v)}
                placeholder="នាមខ្លួន"
              />
              <FieldInput
                label="Last Name (Khmer)"
                value={form.identity.lastNameKh ?? ''}
                onChange={(v) => setIdentity('lastNameKh', v)}
                placeholder="គោត្តនាម"
              />
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Gender (F / M)
                </label>
                <select
                  value={
                    form.identity.gender === 'F' || form.identity.gender === 'Female'
                      ? 'F'
                      : form.identity.gender === 'M' || form.identity.gender === 'Male'
                      ? 'M'
                      : form.identity.gender ?? ''
                  }
                  onChange={(e) => setIdentity('gender', e.target.value)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Not specified</option>
                  <option value="F">Female (F)</option>
                  <option value="M">Male (M)</option>
                </select>
              </div>
              <FieldInput
                label="Date of Birth"
                value={form.identity.dateOfBirth ?? ''}
                onChange={(v) => setIdentity('dateOfBirth', v)}
                placeholder="YYYY-MM-DD"
                mono
              />
              <FieldInput
                label="Phone"
                value={form.identity.phone ?? ''}
                onChange={(v) => setIdentity('phone', v)}
                mono
              />
              <FieldInput
                label="Email"
                value={form.identity.email ?? ''}
                onChange={(v) => setIdentity('email', v)}
              />
              <FieldInput
                label="Title / Applied Role"
                value={form.identity.title ?? ''}
                onChange={(v) => setIdentity('title', v)}
              />
              <FieldInput
                label="Nationality"
                value={form.identity.nationality ?? ''}
                onChange={(v) => setIdentity('nationality', v)}
              />
              <FieldInput
                label="Marital Status"
                value={form.identity.maritalStatus ?? ''}
                onChange={(v) => setIdentity('maritalStatus', v)}
              />
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <FieldInput
                  label="Current Address"
                  value={form.identity.currentAddress ?? ''}
                  onChange={(v) => setIdentity('currentAddress', v)}
                />
                <FieldInput
                  label="Permanent Address"
                  value={form.identity.permanentAddress ?? ''}
                  onChange={(v) => setIdentity('permanentAddress', v)}
                />
              </div>
            </div>
          </section>

          {/* Section 2: Higher Education */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                Higher Education ({form.education.length})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    education: [
                      ...prev.education,
                      {
                        type: null,
                        school: null,
                        major: null,
                        result: null,
                        startDate: null,
                        endDate: null,
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Education
              </button>
            </div>

            {form.education.length === 0 ? (
              <p className="text-xs text-slate-500">No education records yet.</p>
            ) : (
              <div className="space-y-4">
                {form.education.map((edu, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Education #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            education: prev.education.filter((_, i) => i !== idx),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <FieldInput
                        label="Degree / Type"
                        value={edu.type ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            education: prev.education.map((item, i) =>
                              i === idx ? { ...item, type: emptyToNull(v) } : item
                            ),
                          }))
                        }
                        placeholder="Bachelor, Master..."
                      />
                      <div className="sm:col-span-2">
                        <FieldInput
                          label="School / University"
                          value={edu.school ?? ''}
                          onChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              education: prev.education.map((item, i) =>
                                i === idx ? { ...item, school: emptyToNull(v) } : item
                              ),
                            }))
                          }
                        />
                      </div>
                      <FieldInput
                        label="Major"
                        value={edu.major ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            education: prev.education.map((item, i) =>
                              i === idx ? { ...item, major: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Result / GPA"
                        value={edu.result ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            education: prev.education.map((item, i) =>
                              i === idx ? { ...item, result: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <FieldInput
                          label="Start"
                          value={edu.startDate ?? ''}
                          onChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              education: prev.education.map((item, i) =>
                                i === idx ? { ...item, startDate: emptyToNull(v) } : item
                              ),
                            }))
                          }
                          placeholder="YYYY"
                          mono
                        />
                        <FieldInput
                          label="End"
                          value={edu.endDate ?? ''}
                          onChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              education: prev.education.map((item, i) =>
                                i === idx ? { ...item, endDate: emptyToNull(v) } : item
                              ),
                            }))
                          }
                          placeholder="YYYY"
                          mono
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 3: Experience */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                Work Experience ({form.experience.length})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    experience: [
                      ...prev.experience,
                      {
                        fromDate: null,
                        toDate: null,
                        company: null,
                        jobTitle: null,
                        duties: null,
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Experience
              </button>
            </div>

            {form.experience.length === 0 ? (
              <p className="text-xs text-slate-500">No work experience records yet.</p>
            ) : (
              <div className="space-y-4">
                {form.experience.map((exp, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Experience #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            experience: prev.experience.filter((_, i) => i !== idx),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FieldInput
                        label="Company / Organization"
                        value={exp.company ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            experience: prev.experience.map((item, i) =>
                              i === idx ? { ...item, company: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Position / Job Title"
                        value={exp.jobTitle ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            experience: prev.experience.map((item, i) =>
                              i === idx ? { ...item, jobTitle: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="From Date"
                        value={exp.fromDate ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            experience: prev.experience.map((item, i) =>
                              i === idx ? { ...item, fromDate: emptyToNull(v) } : item
                            ),
                          }))
                        }
                        placeholder="YYYY-MM"
                        mono
                      />
                      <FieldInput
                        label="To Date"
                        value={exp.toDate ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            experience: prev.experience.map((item, i) =>
                              i === idx ? { ...item, toDate: emptyToNull(v) } : item
                            ),
                          }))
                        }
                        placeholder='YYYY-MM or "present"'
                        mono
                      />
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Key Duties &amp; Responsibilities
                        </label>
                        <textarea
                          rows={2}
                          value={exp.duties ?? ''}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              experience: prev.experience.map((item, i) =>
                                i === idx ? { ...item, duties: emptyToNull(e.target.value) } : item
                              ),
                            }))
                          }
                          className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 4: Languages */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                Languages ({form.languages.length})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    languages: [
                      ...prev.languages,
                      {
                        language: null,
                        speaking: null,
                        listening: null,
                        reading: null,
                        writing: null,
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Language
              </button>
            </div>

            {form.languages.length === 0 ? (
              <p className="text-xs text-slate-500">No language records yet.</p>
            ) : (
              <div className="space-y-3">
                {form.languages.map((lang, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Language #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            languages: prev.languages.filter((_, i) => i !== idx),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <FieldInput
                        label="Language"
                        value={lang.language ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            languages: prev.languages.map((item, i) =>
                              i === idx ? { ...item, language: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Speaking"
                        value={lang.speaking ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            languages: prev.languages.map((item, i) =>
                              i === idx ? { ...item, speaking: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Listening"
                        value={lang.listening ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            languages: prev.languages.map((item, i) =>
                              i === idx ? { ...item, listening: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Reading"
                        value={lang.reading ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            languages: prev.languages.map((item, i) =>
                              i === idx ? { ...item, reading: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Writing"
                        value={lang.writing ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            languages: prev.languages.map((item, i) =>
                              i === idx ? { ...item, writing: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 5: Skills */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3 pb-2 border-b border-slate-100">
              Skills ({form.skills.length})
            </h2>
            <div className="flex items-center gap-2 mb-3">
              <input
                type="text"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSkill();
                  }
                }}
                placeholder="Type a skill (e.g., Excel, Accounting, ការគ្រប់គ្រងគម្រោង) and press Add"
                className="flex-1 px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleAddSkill}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Skill
              </button>
            </div>
            {form.skills.length === 0 ? (
              <p className="text-xs text-slate-500">No skills added yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {form.skills.map((skill, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    <input
                      type="text"
                      value={skill}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          skills: prev.skills.map((item, i) =>
                            i === idx ? e.target.value : item
                          ),
                        }))
                      }
                      className="flex-1 text-sm text-slate-900 bg-transparent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          skills: prev.skills.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-xs text-red-700 hover:underline cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 6: Training */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                Training &amp; Workshops ({form.training.length})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    training: [
                      ...prev.training,
                      {
                        topic: null,
                        provider: null,
                        fromDate: null,
                        toDate: null,
                        place: null,
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Training
              </button>
            </div>
            {form.training.length === 0 ? (
              <p className="text-xs text-slate-500">No training records yet.</p>
            ) : (
              <div className="space-y-4">
                {form.training.map((tr, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Training #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            training: prev.training.filter((_, i) => i !== idx),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FieldInput
                        label="Topic / Course"
                        value={tr.topic ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            training: prev.training.map((item, i) =>
                              i === idx ? { ...item, topic: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Provider"
                        value={tr.provider ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            training: prev.training.map((item, i) =>
                              i === idx ? { ...item, provider: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <FieldInput
                          label="From Date"
                          value={tr.fromDate ?? ''}
                          onChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              training: prev.training.map((item, i) =>
                                i === idx ? { ...item, fromDate: emptyToNull(v) } : item
                              ),
                            }))
                          }
                          mono
                        />
                        <FieldInput
                          label="To Date"
                          value={tr.toDate ?? ''}
                          onChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              training: prev.training.map((item, i) =>
                                i === idx ? { ...item, toDate: emptyToNull(v) } : item
                              ),
                            }))
                          }
                          mono
                        />
                      </div>
                      <FieldInput
                        label="Place"
                        value={tr.place ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            training: prev.training.map((item, i) =>
                              i === idx ? { ...item, place: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 7: References */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                References ({form.references.length})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    references: [
                      ...prev.references,
                      {
                        name: null,
                        company: null,
                        occupation: null,
                        phone1: null,
                        phone2: null,
                        email: null,
                        address: null,
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Reference
              </button>
            </div>
            {form.references.length === 0 ? (
              <p className="text-xs text-slate-500">No references added yet.</p>
            ) : (
              <div className="space-y-4">
                {form.references.map((ref, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Reference #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            references: prev.references.filter((_, i) => i !== idx),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <FieldInput
                        label="Name"
                        value={ref.name ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            references: prev.references.map((item, i) =>
                              i === idx ? { ...item, name: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Company"
                        value={ref.company ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            references: prev.references.map((item, i) =>
                              i === idx ? { ...item, company: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Occupation / Title"
                        value={ref.occupation ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            references: prev.references.map((item, i) =>
                              i === idx ? { ...item, occupation: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <FieldInput
                        label="Phone 1"
                        value={ref.phone1 ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            references: prev.references.map((item, i) =>
                              i === idx ? { ...item, phone1: emptyToNull(v) } : item
                            ),
                          }))
                        }
                        mono
                      />
                      <FieldInput
                        label="Phone 2"
                        value={ref.phone2 ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            references: prev.references.map((item, i) =>
                              i === idx ? { ...item, phone2: emptyToNull(v) } : item
                            ),
                          }))
                        }
                        mono
                      />
                      <FieldInput
                        label="Email"
                        value={ref.email ?? ''}
                        onChange={(v) =>
                          setForm((prev) => ({
                            ...prev,
                            references: prev.references.map((item, i) =>
                              i === idx ? { ...item, email: emptyToNull(v) } : item
                            ),
                          }))
                        }
                      />
                      <div className="sm:col-span-3">
                        <FieldInput
                          label="Address"
                          value={ref.address ?? ''}
                          onChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              references: prev.references.map((item, i) =>
                                i === idx ? { ...item, address: emptyToNull(v) } : item
                              ),
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

interface FieldInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  mono?: boolean;
}

const FieldInput: React.FC<FieldInputProps> = ({
  label,
  value,
  onChange,
  placeholder,
  mono,
}) => (
  <div>
    <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 ${
        mono ? 'font-mono tabular-nums' : ''
      }`}
    />
  </div>
);
