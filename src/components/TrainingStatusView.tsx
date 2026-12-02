import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FolderArchive,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  TrainingCertificateRecord,
  TrainingCertificateSourceType,
  TrainingCourse,
  TrainingStatusPayload,
} from '../types/portal';
import {
  buildTrainingCertId,
  deleteTrainingCertificate,
  downloadSingleCertificateImage,
  exportCertificatesZip,
  fetchStaffTrainingCertificates,
  processCertificateFile,
  reviewTrainingCertificate,
  submitTrainingCertificate,
  subscribeAllTrainingCertificates,
} from '../services/trainingCertSync';

interface TrainingStatusViewProps {
  data: TrainingStatusPayload;
  isEditor: boolean;
  adminDisplayName: string;
  todayIso: string;
  viewerStaffName: string;
  loggedInStaffName: string;
  onChangeViewerName: (name: string) => void;
  onSave: (next: TrainingStatusPayload) => Promise<void>;
}

const REJECT_PRESETS = [
  '수료증 성명이 보이지 않습니다',
  '선택한 교육과정과 다른 수료증입니다',
  '올해(해당 연도) 수료 내역이 아닙니다',
  '화질이 흐리거나 일부가 잘렸습니다',
] as const;

function normalizeName(raw: string): string {
  return raw.replace(/\s+/g, '').trim();
}

function findMatchingTrainingName(
  candidate: string,
  staffNames: string[]
): string {
  const clean = normalizeName(candidate);
  if (!clean) return '';
  return (
    staffNames.find((n) => normalizeName(n) === clean) ??
    staffNames.find((n) => normalizeName(n).includes(clean)) ??
    ''
  );
}

function classifyStatus(val: string): 'done' | 'pending' | 'na' | 'note' {
  const clean = val.trim();
  if (!clean) return 'na';
  if (clean === '수료') return 'done';
  if (clean === '미수료') return 'pending';
  return 'note';
}

export const TrainingStatusView: React.FC<TrainingStatusViewProps> = ({
  data,
  isEditor,
  adminDisplayName,
  todayIso,
  viewerStaffName,
  loggedInStaffName,
  onChangeViewerName,
  onSave,
}) => {
  const matchedLoggedInName = useMemo(
    () => findMatchingTrainingName(loggedInStaffName, data.staffNames),
    [loggedInStaffName, data.staffNames]
  );

  const matchedViewerName = useMemo(
    () => findMatchingTrainingName(viewerStaffName, data.staffNames),
    [viewerStaffName, data.staffNames]
  );

  const lockedToOwnAccount = !isEditor && Boolean(matchedLoggedInName);

  const [selectedStaff, setSelectedStaff] = useState<string>(() => {
    if (matchedLoggedInName) return matchedLoggedInName;
    if (matchedViewerName) return matchedViewerName;
    return isEditor ? data.staffNames[0] ?? '' : '';
  });

  useEffect(() => {
    if (lockedToOwnAccount) {
      setSelectedStaff(matchedLoggedInName);
      return;
    }
    if (matchedViewerName) {
      setSelectedStaff(matchedViewerName);
    } else if (!isEditor) {
      setSelectedStaff('');
    }
  }, [lockedToOwnAccount, matchedLoggedInName, matchedViewerName, isEditor]);

  const [divisionFilter, setDivisionFilter] = useState<string>('all');
  const [courseSearch, setCourseSearch] = useState('');
  const [editingCell, setEditingCell] = useState<{
    courseId: string;
    courseName: string;
    staffName: string;
    value: string;
  } | null>(null);
  const [addingCourse, setAddingCourse] = useState(false);
  const [newCourse, setNewCourse] = useState({
    division: '필수교육',
    department: '총무팀',
    courseName: '',
    institution: '',
    dueDate: '',
    duration: '',
  });

  // Certificates state
  const [certificates, setCertificates] = useState<TrainingCertificateRecord[]>([]);
  const [certTab, setCertTab] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [zipOnlyApproved, setZipOnlyApproved] = useState(true);
  const [zipExporting, setZipExporting] = useState<'by_course' | 'by_staff' | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Upload modal state
  const [uploadTarget, setUploadTarget] = useState<{
    courseId: string;
    courseName: string;
    staffName: string;
  } | null>(null);
  const [uploadFileDataUrl, setUploadFileDataUrl] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadSourceType, setUploadSourceType] =
    useState<TrainingCertificateSourceType>('image');
  const [uploadApproxKb, setUploadApproxKb] = useState(0);
  const [uploadDate, setUploadDate] = useState(todayIso);
  const [uploadNote, setUploadNote] = useState('');
  const [uploadAutoApprove, setUploadAutoApprove] = useState(true);
  const [uploadProcessing, setUploadProcessing] = useState(false);
  const [uploadSubmitting, setUploadSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Review / Preview modal state
  const [previewCertId, setPreviewCertId] = useState<string | null>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [confirmDeleteCertId, setConfirmDeleteCertId] = useState<string | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToastMsg({ type, text });
    window.setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const courseIdsKey = useMemo(
    () => data.courses.map((c) => c.id).join('|'),
    [data.courses]
  );

  // Load certificates: real-time collection listener for Editors; exact-doc fetch for Staff (PII safe)
  const reloadStaffCerts = useCallback(async () => {
    if (isEditor || !selectedStaff) return;
    const ids = data.courses.map((c) => c.id);
    const list = await fetchStaffTrainingCertificates(ids, selectedStaff);
    setCertificates(list);
  }, [isEditor, selectedStaff, data.courses]);

  useEffect(() => {
    if (isEditor) {
      const unsub = subscribeAllTrainingCertificates(
        (list) => setCertificates(list),
        () => {
          // Ignore transient listener error
        }
      );
      return () => unsub();
    }

    if (!selectedStaff) {
      setCertificates([]);
      return;
    }

    let cancelled = false;
    void fetchStaffTrainingCertificates(
      data.courses.map((c) => c.id),
      selectedStaff
    ).then((list) => {
      if (!cancelled) setCertificates(list);
    });
    return () => {
      cancelled = true;
    };
  }, [isEditor, selectedStaff, courseIdsKey, data.courses]);

  const certById = useMemo(() => {
    const map = new Map<string, TrainingCertificateRecord>();
    certificates.forEach((c) => map.set(c.certId, c));
    return map;
  }, [certificates]);

  const getCertFor = useCallback(
    (courseId: string, staffName: string): TrainingCertificateRecord | undefined => {
      if (!courseId || !staffName) return undefined;
      return certById.get(buildTrainingCertId(courseId, staffName));
    },
    [certById]
  );

  const previewCert = useMemo(
    () => (previewCertId ? certById.get(previewCertId) ?? null : null),
    [previewCertId, certById]
  );

  const certCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const c of certificates) {
      if (c.status === 'pending') pending += 1;
      else if (c.status === 'approved') approved += 1;
      else if (c.status === 'rejected') rejected += 1;
    }
    return { pending, approved, rejected, total: certificates.length };
  }, [certificates]);

  const filteredReviewCerts = useMemo(() => {
    if (certTab === 'all') return certificates;
    return certificates.filter((c) => c.status === certTab);
  }, [certificates, certTab]);

  const divisions = useMemo(() => {
    const set = new Set<string>();
    data.courses.forEach((c) => {
      if (c.division) set.add(c.division);
    });
    return Array.from(set);
  }, [data.courses]);

  const personalSummary = useMemo(() => {
    if (!selectedStaff) {
      return {
        doneCount: 0,
        waitingCount: 0,
        pendingCount: 0,
        rate: 0,
        pendingCourses: [] as TrainingCourse[],
        doneCourses: [] as TrainingCourse[],
        noteCourses: [] as TrainingCourse[],
      };
    }
    const doneCourses: TrainingCourse[] = [];
    const pendingCourses: TrainingCourse[] = [];
    const noteCourses: TrainingCourse[] = [];
    let waitingCount = 0;

    for (const c of data.courses) {
      const st = classifyStatus(c.statuses[selectedStaff] ?? '');
      if (st === 'done') {
        doneCourses.push(c);
      } else if (st === 'pending') {
        pendingCourses.push(c);
        const cert = getCertFor(c.id, selectedStaff);
        if (cert?.status === 'pending') {
          waitingCount += 1;
        }
      } else if (st === 'note') {
        noteCourses.push(c);
      }
    }

    const totalRequired = doneCourses.length + pendingCourses.length;
    const rate =
      totalRequired > 0
        ? Math.round((doneCourses.length / totalRequired) * 100)
        : 100;

    return {
      doneCount: doneCourses.length,
      waitingCount,
      pendingCount: Math.max(0, pendingCourses.length - waitingCount),
      rate,
      pendingCourses,
      doneCourses,
      noteCourses,
    };
  }, [data.courses, selectedStaff, getCertFor]);

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return data.courses.filter((c) => {
      if (divisionFilter !== 'all' && c.division !== divisionFilter) {
        return false;
      }
      if (q) {
        const hay = `${c.courseName} ${c.institution} ${c.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.courses, divisionFilter, courseSearch]);

  const updateCourseStaffStatus = async (
    courseId: string,
    staffName: string,
    nextVal: string
  ) => {
    const nextCourses = data.courses.map((c) =>
      c.id === courseId
        ? {
            ...c,
            statuses: {
              ...c.statuses,
              [staffName]: nextVal.trim(),
            },
          }
        : c
    );
    await onSave({ ...data, courses: nextCourses });
  };

  const handleSaveCell = async (nextVal: string) => {
    if (!editingCell) return;
    await updateCourseStaffStatus(
      editingCell.courseId,
      editingCell.staffName,
      nextVal
    );
    setEditingCell(null);
  };

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourse.courseName.trim()) return;
    const statuses: Record<string, string> = {};
    data.staffNames.forEach((name) => {
      statuses[name] = '미수료';
    });
    const created: TrainingCourse = {
      id: `trn-${Date.now()}`,
      division: newCourse.division.trim() || '필수교육',
      department: newCourse.department.trim(),
      courseName: newCourse.courseName.trim(),
      institution: newCourse.institution.trim(),
      dueDate: newCourse.dueDate.trim(),
      duration: newCourse.duration.trim(),
      statuses,
    };
    await onSave({
      ...data,
      courses: [...data.courses, created],
    });
    setNewCourse({
      division: '필수교육',
      department: '총무팀',
      courseName: '',
      institution: '',
      dueDate: '',
      duration: '',
    });
    setAddingCourse(false);
  };

  // Open certificate upload modal
  const openUploadModal = (courseId: string, courseName: string, staffName: string) => {
    const existing = getCertFor(courseId, staffName);
    setUploadTarget({ courseId, courseName, staffName });
    setUploadFileDataUrl('');
    setUploadFileName('');
    setUploadSourceType('image');
    setUploadApproxKb(0);
    setUploadDate(existing?.completionDate || todayIso);
    setUploadNote(existing?.note || '');
    setUploadAutoApprove(isEditor);
    setUploadError(null);
  };

  const handleFileChange = async (file: File | null | undefined) => {
    if (!file) return;
    setUploadProcessing(true);
    setUploadError(null);
    try {
      const processed = await processCertificateFile(file);
      setUploadFileDataUrl(processed.fileDataUrl);
      setUploadFileName(processed.originalFileName);
      setUploadSourceType(processed.sourceType);
      setUploadApproxKb(processed.approxKb);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : '파일을 처리하는 중 오류가 발생했습니다.'
      );
      setUploadFileDataUrl('');
      setUploadFileName('');
    } finally {
      setUploadProcessing(false);
    }
  };

  const handleSubmitCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTarget || !uploadFileDataUrl) {
      setUploadError('수료증 이미지 또는 PDF 파일을 선택해 주세요.');
      return;
    }
    setUploadSubmitting(true);
    setUploadError(null);
    try {
      const autoApproveName =
        isEditor && uploadAutoApprove ? adminDisplayName || '관리자' : undefined;
      const saved = await submitTrainingCertificate({
        courseId: uploadTarget.courseId,
        courseName: uploadTarget.courseName,
        staffName: uploadTarget.staffName,
        completionDate: uploadDate,
        originalFileName: uploadFileName || '수료증.jpg',
        sourceType: uploadSourceType,
        fileDataUrl: uploadFileDataUrl,
        note: uploadNote,
        autoApproveByEditorName: autoApproveName,
      });

      if (autoApproveName) {
        await updateCourseStaffStatus(
          uploadTarget.courseId,
          uploadTarget.staffName,
          '수료'
        );
      }

      if (!isEditor) {
        setCertificates((prev) => [
          saved,
          ...prev.filter((item) => item.certId !== saved.certId),
        ]);
        void reloadStaffCerts();
      }

      showToast(
        'ok',
        autoApproveName
          ? `${uploadTarget.staffName} 직원의 수료증을 등록하고 '수료' 처리했습니다.`
          : `'${uploadTarget.courseName}' 수료증을 제출했습니다. 담당자 확인 후 자동 수료 처리됩니다.`
      );
      setUploadTarget(null);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : '수료증 저장 중 오류가 발생했습니다.'
      );
    } finally {
      setUploadSubmitting(false);
    }
  };

  const handleApproveCertificate = async (cert: TrainingCertificateRecord) => {
    if (!isEditor || reviewBusy) return;
    setReviewBusy(true);
    try {
      await reviewTrainingCertificate({
        certId: cert.certId,
        status: 'approved',
        reviewerName: adminDisplayName || '관리자',
      });
      await updateCourseStaffStatus(cert.courseId, cert.staffName, '수료');
      showToast(
        'ok',
        `${cert.staffName} · ${cert.courseName} 수료증을 승인하고 '수료'로 자동 반영했습니다.`
      );
      if (previewCertId === cert.certId) {
        setPreviewCertId(null);
        setRejectMode(false);
        setRejectReasonInput('');
      }
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : '승인 처리 중 오류가 발생했습니다.'
      );
    } finally {
      setReviewBusy(false);
    }
  };

  const handleRejectCertificate = async (cert: TrainingCertificateRecord) => {
    if (!isEditor || reviewBusy) return;
    const reason = rejectReasonInput.trim();
    if (!reason) {
      showToast('err', '반려 사유를 선택하거나 입력해 주세요.');
      return;
    }
    setReviewBusy(true);
    try {
      await reviewTrainingCertificate({
        certId: cert.certId,
        status: 'rejected',
        reviewerName: adminDisplayName || '관리자',
        rejectReason: reason,
      });
      // Revert status to 미수료 if it was previously marked 수료
      const course = data.courses.find((c) => c.id === cert.courseId);
      if (course && (course.statuses[cert.staffName] ?? '').trim() === '수료') {
        await updateCourseStaffStatus(cert.courseId, cert.staffName, '미수료');
      }
      showToast('ok', `${cert.staffName} 직원의 수료증을 반려 처리했습니다.`);
      setRejectMode(false);
      setRejectReasonInput('');
      setPreviewCertId(null);
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : '반려 처리 중 오류가 발생했습니다.'
      );
    } finally {
      setReviewBusy(false);
    }
  };

  const handleDeleteCertificate = async (cert: TrainingCertificateRecord) => {
    if (!isEditor || reviewBusy) return;
    setReviewBusy(true);
    try {
      await deleteTrainingCertificate(cert.certId);
      showToast('ok', `${cert.staffName} 직원의 제출 수료증을 삭제했습니다.`);
      setConfirmDeleteCertId(null);
      if (previewCertId === cert.certId) {
        setPreviewCertId(null);
      }
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : '수료증 삭제 중 오류가 발생했습니다.'
      );
    } finally {
      setReviewBusy(false);
    }
  };

  const handleExportZip = async (mode: 'by_course' | 'by_staff') => {
    setZipExporting(mode);
    try {
      const count = await exportCertificatesZip({
        certs: certificates,
        mode,
        onlyApproved: zipOnlyApproved,
        todayIso,
      });
      if (count === 0) {
        showToast(
          'err',
          zipOnlyApproved
            ? '다운로드할 승인 완료 수료증이 없습니다. (대기 포함 시 범위를 "전체 제출본"으로 바꿔 주세요)'
            : '제출된 수료증이 아직 없습니다.'
        );
      } else {
        showToast(
          'ok',
          `수료증 ${count}건을 ${mode === 'by_course' ? '교육과정별' : '직원별'} 폴더로 정리해 ZIP 다운로드했습니다.`
        );
      }
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : 'ZIP 파일 생성 중 오류가 발생했습니다.'
      );
    } finally {
      setZipExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      {data.notice && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 text-xs font-medium text-amber-900">
          {data.notice}
        </div>
      )}

      {toastMsg && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 border ${
            toastMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toastMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Editor Only: Certificate Review Inbox & Bulk ZIP Download */}
      {isEditor && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    수료증 검수 · 증빙 일괄 취합
                  </h2>
                  {certCounts.pending > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold tabular-nums">
                      확인 대기 {certCounts.pending}건
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  직원이 직접 제출한 수료증을 확인해 원클릭으로 자동 수료 반영하고, 감사·총무팀 제출용 ZIP으로 일괄 내려받을 수 있습니다.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="ZIP 다운로드 범위"
                value={zipOnlyApproved ? 'approved' : 'all'}
                onChange={(e) => setZipOnlyApproved(e.target.value === 'approved')}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                <option value="approved">승인 완료만 ({certCounts.approved}건)</option>
                <option value="all">전체 제출본 ({certCounts.total}건)</option>
              </select>
              <button
                type="button"
                disabled={zipExporting !== null}
                onClick={() => void handleExportZip('by_course')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <FolderArchive className="w-3.5 h-3.5" />
                {zipExporting === 'by_course' ? '압축 중...' : '교육별 ZIP'}
              </button>
              <button
                type="button"
                disabled={zipExporting !== null}
                onClick={() => void handleExportZip('by_staff')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {zipExporting === 'by_staff' ? '압축 중...' : '직원별 ZIP'}
              </button>
            </div>
          </div>

          <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {(
                [
                  { id: 'pending', label: `확인 대기 (${certCounts.pending})` },
                  { id: 'approved', label: `승인 완료 (${certCounts.approved})` },
                  { id: 'rejected', label: `반려 (${certCounts.rejected})` },
                  { id: 'all', label: `전체 (${certCounts.total})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCertTab(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    certTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-400">
              파일명 자동 정리 형식: [교육과정명]_[직원성명]_[수료일].jpg
            </span>
          </div>

          {filteredReviewCerts.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-slate-400">
              {certTab === 'pending'
                ? '현재 확인 대기 중인 수료증이 없습니다.'
                : '해당 상태의 제출 수료증이 없습니다.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
              {filteredReviewCerts.map((cert) => (
                <div
                  key={cert.certId}
                  className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewCertId(cert.certId);
                        setRejectMode(false);
                        setRejectReasonInput('');
                      }}
                      className="w-11 h-11 rounded-lg border border-slate-200 overflow-hidden bg-slate-100 shrink-0 hover:ring-2 hover:ring-blue-500"
                      title="수료증 크게 보기"
                    >
                      {cert.fileDataUrl ? (
                        <img
                          src={cert.fileDataUrl}
                          alt={`${cert.staffName} 수료증`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-400 mx-auto" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">
                          {cert.staffName}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-semibold text-slate-800 truncate">
                          {cert.courseName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            cert.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : cert.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {cert.status === 'approved'
                            ? '승인 완료'
                            : cert.status === 'rejected'
                            ? '반려됨'
                            : '확인 대기'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                        <span>수료일: {cert.completionDate || '미기재'}</span>
                        <span>· {cert.sourceType === 'pdf' ? 'PDF 변환' : '이미지'}</span>
                        {cert.updatedAtText && (
                          <span className="font-mono">· 제출 {cert.updatedAtText}</span>
                        )}
                        {cert.reviewedBy && (
                          <span>
                            · 처리: {cert.reviewedBy} ({cert.reviewedAt})
                          </span>
                        )}
                      </div>
                      {cert.status === 'rejected' && cert.rejectReason && (
                        <div className="text-[11px] text-rose-700 mt-0.5">
                          반려 사유: {cert.rejectReason}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewCertId(cert.certId);
                        setRejectMode(false);
                        setRejectReasonInput('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      검토
                    </button>
                    {cert.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={reviewBusy}
                        onClick={() => void handleApproveCertificate(cert)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        바로 승인
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => downloadSingleCertificateImage(cert)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50"
                      title="이미지 개별 저장"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Personal Quick Lookup & Direct Certificate Submission (Staff-friendly) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isEditor
                  ? '직원별 미수료 · 수료증 제출 현황 빠른 조회'
                  : '내 필수 교육 이수 현황 · 수료증 직접 제출'}
              </h2>
              <p className="text-xs text-slate-500">
                {lockedToOwnAccount
                  ? '로그인한 본인 계정의 미수료 교육을 확인하고 수료증(사진·PDF)을 바로 제출할 수 있습니다.'
                  : '본인 이름을 선택하면 미수료 교육 확인 및 수료증(사진·PDF) 직접 제출이 가능합니다.'}
              </p>
            </div>
          </div>

          {lockedToOwnAccount ? (
            <div className="text-xs font-bold text-blue-700 whitespace-nowrap">
              {selectedStaff} · 로그인 연동
            </div>
          ) : (
            <select
              aria-label="직원 선택"
              value={selectedStaff}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedStaff(next);
                if (!isEditor) {
                  onChangeViewerName(next);
                }
              }}
              className="px-3 py-2 text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {!isEditor && <option value="">본인 이름 선택...</option>}
              {data.staffNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>

        {!selectedStaff ? (
          <div className="p-8 text-center text-xs sm:text-sm text-slate-500">
            우측 상단에서 <span className="font-semibold text-slate-800">본인 이름</span>을 선택하면 나의 필수 교육 현황과 수료증 제출 버튼이 표시됩니다.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-200 border-b border-slate-200 bg-slate-50/60">
              <div className="px-4 sm:px-5 py-3.5">
                <div className="text-xs text-slate-500">대상 교육 이수율</div>
                <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                  {personalSummary.rate}%
                </div>
              </div>
              <div className="px-4 sm:px-5 py-3.5">
                <div className="text-xs text-slate-500">수료 완료</div>
                <div className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                  {personalSummary.doneCount}건
                </div>
              </div>
              <div className="px-4 sm:px-5 py-3.5">
                <div className="text-xs text-slate-500">수료증 확인 대기</div>
                <div className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-0.5">
                  {personalSummary.waitingCount}건
                </div>
              </div>
              <div className="px-4 sm:px-5 py-3.5">
                <div className="text-xs text-slate-500">미수료 (제출 필요)</div>
                <div className="text-xl font-bold text-rose-700 font-mono tabular-nums mt-0.5">
                  {personalSummary.pendingCount}건
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
              <div>
                <div className="font-bold text-rose-700 mb-2">
                  미수료 · 확인 대기 교육 목록 ({personalSummary.pendingCourses.length}건)
                </div>
                {personalSummary.pendingCourses.length > 0 ? (
                  <div className="border border-rose-200 rounded-lg divide-y divide-rose-100 bg-rose-50/20">
                    {personalSummary.pendingCourses.map((c) => {
                      const cert = getCertFor(c.id, selectedStaff);
                      const isWaiting = cert?.status === 'pending';
                      const isRejected = cert?.status === 'rejected';
                      return (
                        <div
                          key={c.id}
                          className={`px-3.5 py-3 flex flex-col gap-2 ${
                            isWaiting ? 'bg-amber-50/40' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900">
                                  {c.courseName}
                                </span>
                                {isWaiting && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    <Clock className="w-3 h-3" />
                                    확인 대기
                                  </span>
                                )}
                                {isRejected && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                    <XCircle className="w-3 h-3" />
                                    반려됨
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {c.institution || '교육기관 미기재'} ·{' '}
                                {c.duration || '시간 미기재'} · 기한:{' '}
                                {c.dueDate || '상시'}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {cert && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewCertId(cert.certId);
                                    setRejectMode(false);
                                    setRejectReasonInput('');
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                                >
                                  보기
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  openUploadModal(c.id, c.courseName, selectedStaff)
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                                  isWaiting
                                    ? 'text-amber-800 bg-white border border-amber-300 hover:bg-amber-50'
                                    : 'text-white bg-blue-700 hover:bg-blue-800'
                                }`}
                              >
                                <Upload className="w-3 h-3" />
                                {isRejected
                                  ? '다시 제출'
                                  : isWaiting
                                  ? '재제출'
                                  : '수료증 제출'}
                              </button>
                              {isEditor && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingCell({
                                      courseId: c.id,
                                      courseName: c.courseName,
                                      staffName: selectedStaff,
                                      value: '수료',
                                    })
                                  }
                                  className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                                >
                                  상태
                                </button>
                              )}
                            </div>
                          </div>

                          {isRejected && cert?.rejectReason && (
                            <div className="px-2.5 py-1.5 rounded bg-rose-100/70 text-[11px] text-rose-800">
                              <span className="font-bold">반려 사유:</span> {cert.rejectReason}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 border border-emerald-200 bg-emerald-50/50 rounded-lg text-emerald-800 font-semibold">
                    {selectedStaff} 직원의 미수료 필수 교육이 없습니다.
                  </div>
                )}
              </div>

              <div>
                <div className="font-bold text-emerald-700 mb-2">
                  수료 완료 및 비고 ({personalSummary.doneCourses.length + personalSummary.noteCourses.length}건)
                </div>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {[...personalSummary.doneCourses, ...personalSummary.noteCourses].map((c) => {
                    const raw = c.statuses[selectedStaff] ?? '';
                    const cert = getCertFor(c.id, selectedStaff);
                    const isDone = raw === '수료';
                    return (
                      <div
                        key={c.id}
                        className="px-3.5 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="text-slate-800 truncate block">
                            {c.courseName}
                          </span>
                          {cert?.completionDate && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              수료일 {cert.completionDate}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {cert ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewCertId(cert.certId);
                                setRejectMode(false);
                                setRejectReasonInput('');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                            >
                              <Paperclip className="w-3 h-3" />
                              수료증
                            </button>
                          ) : (
                            isDone && (
                              <button
                                type="button"
                                onClick={() =>
                                  openUploadModal(c.id, c.courseName, selectedStaff)
                                }
                                className="px-2 py-0.5 text-[11px] font-medium text-slate-500 border border-slate-200 rounded hover:bg-slate-50 hover:text-slate-800"
                              >
                                증빙 첨부
                              </button>
                            )
                          )}
                          <span
                            className={`font-semibold whitespace-nowrap ${
                              isDone ? 'text-emerald-700' : 'text-slate-600'
                            }`}
                          >
                            {raw}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Full Matrix Section (Editors Only so staff view stays personal) */}
      {isEditor && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDivisionFilter('all')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap ${
                    divisionFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  전체 구분
                </button>
                {divisions.map((div) => (
                  <button
                    key={div}
                    type="button"
                    onClick={() => setDivisionFilter(div)}
                    className={`px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap ${
                      divisionFilter === div
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {div}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder="교육과정·기관 검색"
                  aria-label="교육과정 검색"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="button"
                onClick={() => setAddingCourse(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                교육과정 추가
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px] border-collapse text-xs text-center">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="py-2.5 px-3 text-left sticky left-0 z-20 bg-slate-100 border-r border-slate-200 min-w-[220px]">
                    교육과정명 (구분 · 기한)
                  </th>
                  <th className="py-2.5 px-2.5 border-r border-slate-200 whitespace-nowrap">
                    교육기관 · 시간
                  </th>
                  {data.staffNames.map((name) => (
                    <th
                      key={name}
                      className={`py-2.5 px-2 border-r border-slate-200 last:border-r-0 whitespace-nowrap ${
                        name === selectedStaff ? 'bg-blue-50 text-blue-900' : ''
                      }`}
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCourses.map((course) => (
                  <tr key={course.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 text-left sticky left-0 z-10 bg-white border-r border-slate-200">
                      <div className="font-semibold text-slate-900 leading-snug">
                        {course.courseName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {course.division}
                        {course.department ? ` · ${course.department}` : ''}
                        {course.dueDate ? ` · 기한: ${course.dueDate}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 border-r border-slate-200 text-slate-600 whitespace-pre-line">
                      {course.institution || '-'}
                      {course.duration ? `\n(${course.duration})` : ''}
                    </td>
                    {data.staffNames.map((name) => {
                      const val = course.statuses[name] ?? '';
                      const kind = classifyStatus(val);
                      const cert = getCertFor(course.id, name);
                      const isPendingCert = cert?.status === 'pending';
                      const hasApprovedCert = cert?.status === 'approved';
                      return (
                        <td
                          key={`${course.id}-${name}`}
                          onClick={() => {
                            if (isPendingCert && cert) {
                              setPreviewCertId(cert.certId);
                              setRejectMode(false);
                              setRejectReasonInput('');
                            } else {
                              setEditingCell({
                                courseId: course.id,
                                courseName: course.courseName,
                                staffName: name,
                                value: val,
                              });
                            }
                          }}
                          title={
                            isPendingCert
                              ? '제출된 수료증 확인 대기 중 (클릭해 검토)'
                              : hasApprovedCert
                              ? '수료증 증빙 첨부됨 (클릭해 열람·수정)'
                              : '클릭해 상태 변경 또는 수료증 등록'
                          }
                          className={`py-2 px-1.5 border-r border-slate-200 last:border-r-0 font-semibold whitespace-nowrap cursor-pointer hover:ring-1 hover:ring-inset hover:ring-blue-400 ${
                            isPendingCert
                              ? 'text-amber-800 bg-amber-100/70'
                              : kind === 'done'
                              ? 'text-emerald-700 bg-emerald-50/40'
                              : kind === 'pending'
                              ? 'text-rose-700 bg-rose-50/60'
                              : kind === 'note'
                              ? 'text-slate-700 bg-slate-50'
                              : 'text-slate-300'
                          }`}
                        >
                          {isPendingCert ? (
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="w-3 h-3" />
                              대기
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5">
                              {val || '-'}
                              {hasApprovedCert && (
                                <Paperclip className="w-3 h-3 text-blue-600" />
                              )}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Certificate Upload Modal (Staff & Editors) */}
      {uploadTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  수료증 파일 제출 · {uploadTarget.staffName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {uploadTarget.courseName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitCertificate}
              className="p-5 space-y-4 text-xs overflow-y-auto"
            >
              {uploadError && (
                <div className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 text-rose-800 font-medium">
                  {uploadError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  수료증 파일 선택 (이미지 사진·캡처 또는 PDF)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => void handleFileChange(e.target.files?.[0])}
                  className="hidden"
                />

                {!uploadFileDataUrl ? (
                  <button
                    type="button"
                    disabled={uploadProcessing}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-8 px-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-blue-50/40 hover:border-blue-400 transition-colors flex flex-col items-center justify-center gap-2 text-slate-600"
                  >
                    <Upload className="w-6 h-6 text-blue-600" />
                    <span className="font-bold text-slate-800">
                      {uploadProcessing
                        ? '파일 변환 및 최적화 중...'
                        : '클릭하여 수료증 사진 또는 PDF 파일 선택'}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      JPG · PNG · PDF 지원 (PDF는 1페이지가 선명한 이미지로 자동 변환됩니다)
                    </span>
                  </button>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                    <div className="max-h-56 overflow-hidden bg-slate-900/5 flex items-center justify-center p-2">
                      <img
                        src={uploadFileDataUrl}
                        alt="수료증 미리보기"
                        className="max-h-52 w-auto object-contain rounded shadow-xs"
                      />
                    </div>
                    <div className="px-3.5 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">
                          {uploadFileName}
                        </div>
                        <div className="text-[11px] text-emerald-700">
                          {uploadSourceType === 'pdf'
                            ? `PDF 1페이지 변환 완료 · 약 ${uploadApproxKb}KB`
                            : `이미지 최적화 완료 · 약 ${uploadApproxKb}KB`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 shrink-0"
                      >
                        파일 변경
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    수료일자
                  </label>
                  <input
                    type="date"
                    value={uploadDate}
                    onChange={(e) => setUploadDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    메모 (선택)
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={uploadNote}
                    onChange={(e) => setUploadNote(e.target.value)}
                    placeholder="예: 온라인 수료 완료"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {isEditor && (
                <label className="flex items-center gap-2 p-3 rounded-lg bg-blue-50/70 border border-blue-200 text-blue-900 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uploadAutoApprove}
                    onChange={(e) => setUploadAutoApprove(e.target.checked)}
                    className="w-4 h-4 rounded border-blue-300 text-blue-600"
                  />
                  관리자 등록과 동시에 즉시 승인 및 '수료' 자동 반영
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUploadTarget(null)}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={!uploadFileDataUrl || uploadProcessing || uploadSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadSubmitting ? '제출 중...' : '수료증 제출하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Certificate Review / Preview Modal */}
      {previewCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55">
          <div className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {previewCert.staffName} · 수료증 증빙 확인
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                      previewCert.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : previewCert.status === 'rejected'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {previewCert.status === 'approved'
                      ? '승인 완료'
                      : previewCert.status === 'rejected'
                      ? '반려됨'
                      : '확인 대기'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {previewCert.courseName}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadSingleCertificateImage(previewCert)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  저장
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewCertId(null);
                    setRejectMode(false);
                    setConfirmDeleteCertId(null);
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-5 overflow-y-auto">
              {/* Image Preview */}
              <div className="lg:col-span-3 bg-slate-100 p-4 flex items-center justify-center border-b lg:border-b-0 lg:border-r border-slate-200 min-h-[280px]">
                {previewCert.fileDataUrl ? (
                  <img
                    src={previewCert.fileDataUrl}
                    alt={`${previewCert.staffName} ${previewCert.courseName} 수료증`}
                    className="max-h-[62vh] w-auto object-contain rounded-lg shadow-sm bg-white"
                  />
                ) : (
                  <div className="text-xs text-slate-400">미리보기 이미지가 없습니다.</div>
                )}
              </div>

              {/* Metadata & Review Actions */}
              <div className="lg:col-span-2 p-5 space-y-4 text-xs flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">성명</span>
                      <span className="font-bold text-slate-900">
                        {previewCert.staffName}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">수료일자</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {previewCert.completionDate || '미기재'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">원본 파일</span>
                      <span className="text-slate-700 truncate max-w-[160px]">
                        {previewCert.originalFileName}
                      </span>
                    </div>
                    {previewCert.updatedAtText && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">제출 일시</span>
                        <span className="font-mono text-slate-700">
                          {previewCert.updatedAtText}
                        </span>
                      </div>
                    )}
                    {previewCert.reviewedBy && (
                      <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200">
                        <span className="text-slate-500">처리 담당자</span>
                        <span className="font-semibold text-slate-800">
                          {previewCert.reviewedBy} ({previewCert.reviewedAt})
                        </span>
                      </div>
                    )}
                  </div>

                  {previewCert.note && (
                    <div className="p-3 rounded-lg border border-slate-200 bg-white">
                      <div className="text-[11px] font-semibold text-slate-500 mb-0.5">
                        제출 메모
                      </div>
                      <div className="text-slate-800">{previewCert.note}</div>
                    </div>
                  )}

                  {previewCert.status === 'rejected' && previewCert.rejectReason && (
                    <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800">
                      <div className="text-[11px] font-bold mb-0.5">반려 사유</div>
                      <div>{previewCert.rejectReason}</div>
                    </div>
                  )}

                  {/* Reject Form */}
                  {isEditor && rejectMode && (
                    <div className="p-3 rounded-lg border border-rose-200 bg-rose-50/50 space-y-2.5">
                      <div className="font-bold text-rose-800">반려 사유 입력</div>
                      <div className="flex flex-wrap gap-1">
                        {REJECT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setRejectReasonInput(preset)}
                            className="px-2 py-1 text-[11px] rounded border border-rose-200 bg-white text-rose-800 hover:bg-rose-100 text-left"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        maxLength={200}
                        value={rejectReasonInput}
                        onChange={(e) => setRejectReasonInput(e.target.value)}
                        placeholder="직원에게 전달할 반려 사유를 입력하세요..."
                        className="w-full px-2.5 py-1.5 border border-rose-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRejectMode(false);
                            setRejectReasonInput('');
                          }}
                          className="px-2.5 py-1.5 font-semibold text-slate-600 hover:text-slate-900"
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          disabled={reviewBusy}
                          onClick={() => void handleRejectCertificate(previewCert)}
                          className="px-3 py-1.5 font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-700 disabled:opacity-50"
                        >
                          반려 확정
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Buttons */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  {isEditor ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={reviewBusy}
                          onClick={() => void handleApproveCertificate(previewCert)}
                          className="inline-flex items-center justify-center gap-1.5 py-2 px-3 font-bold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="w-4 h-4" />
                          승인 (자동 수료)
                        </button>
                        <button
                          type="button"
                          disabled={reviewBusy}
                          onClick={() => setRejectMode((v) => !v)}
                          className="inline-flex items-center justify-center gap-1.5 py-2 px-3 font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          반려 요청
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const { courseId, courseName, staffName } = previewCert;
                            setPreviewCertId(null);
                            openUploadModal(courseId, courseName, staffName);
                          }}
                          className="text-[11px] font-semibold text-blue-700 hover:underline"
                        >
                          새 파일로 교체
                        </button>

                        {confirmDeleteCertId === previewCert.certId ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={reviewBusy}
                              onClick={() => void handleDeleteCertificate(previewCert)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-600 rounded hover:bg-rose-700"
                            >
                              삭제 확인
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCertId(null)}
                              className="text-[11px] text-slate-500 hover:text-slate-800"
                            >
                              취소
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCertId(previewCert.certId)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            증빙 삭제
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    previewCert.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => {
                          const { courseId, courseName, staffName } = previewCert;
                          setPreviewCertId(null);
                          openUploadModal(courseId, courseName, staffName);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        수료증 다시 제출하기
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cell Status Edit Modal (Editors Only) */}
      {editingCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingCell.staffName} · 이수 상태 변경
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                  {editingCell.courseName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2">
                {['수료', '미수료', ''].map((preset) => (
                  <button
                    key={preset || 'empty'}
                    type="button"
                    onClick={() => void handleSaveCell(preset)}
                    className={`py-2 px-3 rounded-lg font-semibold border transition-colors inline-flex items-center justify-center gap-1 ${
                      preset === '수료'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : preset === '미수료'
                        ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {editingCell.value === preset && <Check className="w-3.5 h-3.5" />}
                    {preset || '비대상(공란)'}
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <label className="block font-semibold text-slate-700">
                  직접 입력 (예: 7.1 입사, 면제)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editingCell.value}
                    onChange={(e) =>
                      setEditingCell({ ...editingCell, value: e.target.value })
                    }
                    className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveCell(editingCell.value)}
                    className="px-3.5 py-1.5 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                  >
                    저장
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                {(() => {
                  const cert = getCertFor(editingCell.courseId, editingCell.staffName);
                  return cert ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCell(null);
                        setPreviewCertId(cert.certId);
                        setRejectMode(false);
                        setRejectReasonInput('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      제출된 수료증 보기
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      등록된 수료증 없음
                    </span>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => {
                    const { courseId, courseName, staffName } = editingCell;
                    setEditingCell(null);
                    openUploadModal(courseId, courseName, staffName);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  수료증 등록
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add New Course Modal */}
      {addingCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                새 필수·법정 교육 추가
              </h3>
              <button
                type="button"
                onClick={() => setAddingCourse(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddCourse} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    구분
                  </label>
                  <input
                    type="text"
                    value={newCourse.division}
                    onChange={(e) =>
                      setNewCourse({ ...newCourse, division: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    담당부서
                  </label>
                  <input
                    type="text"
                    value={newCourse.department}
                    onChange={(e) =>
                      setNewCourse({ ...newCourse, department: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  교육과정명
                </label>
                <input
                  type="text"
                  required
                  value={newCourse.courseName}
                  onChange={(e) =>
                    setNewCourse({ ...newCourse, courseName: e.target.value })
                  }
                  placeholder="예: 개인정보보호 법정 의무교육"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    교육기관
                  </label>
                  <input
                    type="text"
                    value={newCourse.institution}
                    onChange={(e) =>
                      setNewCourse({ ...newCourse, institution: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    이수기한
                  </label>
                  <input
                    type="text"
                    value={newCourse.dueDate}
                    onChange={(e) =>
                      setNewCourse({ ...newCourse, dueDate: e.target.value })
                    }
                    placeholder="12.31."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    이수시간
                  </label>
                  <input
                    type="text"
                    value={newCourse.duration}
                    onChange={(e) =>
                      setNewCourse({ ...newCourse, duration: e.target.value })
                    }
                    placeholder="2시간"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAddingCourse(false)}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  추가
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
