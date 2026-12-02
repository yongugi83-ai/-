import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Image as ImageIcon,
  ListChecks,
  MessageSquarePlus,
  Monitor,
  Power,
  Send,
  Settings2,
  Smartphone,
  Sparkles,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  PilotChecklistRecord,
  PilotChecklistStepId,
  PilotFeedbackCategory,
  PilotFeedbackRecord,
  PilotFeedbackStatus,
  PilotSettingsPayload,
  PortalSection,
} from '../types/portal';
import {
  createPilotFeedback,
  deletePilotFeedbackByAdmin,
  downloadPilotFeedbackCsv,
  PILOT_CATEGORY_META,
  PILOT_CHECKLIST_STEPS,
  PILOT_STATUS_META,
  saveMyPilotChecklist,
  updatePilotFeedbackByAdmin,
} from '../services/pilotFeedbackSync';
import { compressImageFileToDataUrl } from '../utils/imageCompress';

export type PilotModalTab = 'submit' | 'checklist' | 'list' | 'admin';

interface PilotTopBannerProps {
  settings: PilotSettingsPayload;
  visible?: boolean;
  isMainAdmin: boolean;
  myCompletedCount: number;
  openFeedbackCount: number;
  participantCount: number;
  switchingLaunch?: boolean;
  onOpenModal: (tab: PilotModalTab) => void;
  onSwitchToOfficialLaunch?: () => Promise<void> | void;
}

export const PilotTopBanner: React.FC<PilotTopBannerProps> = ({
  settings,
  visible = true,
  isMainAdmin,
  myCompletedCount,
  openFeedbackCount,
  participantCount,
  switchingLaunch = false,
  onOpenModal,
  onSwitchToOfficialLaunch,
}) => {
  if (!visible || !settings.enabled) return null;

  const displayBannerMessage = settings.bannerMessage.replace(
    '우측 하단 버튼으로',
    '오른쪽 위 제보 버튼으로'
  );

  return (
    <div className="print:hidden bg-slate-900 text-white rounded-xl px-4 py-3 space-y-2.5 text-xs">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-1.5">
          <span className="inline-block px-2 py-0.5 text-[11px] font-bold bg-blue-600 text-white rounded-md whitespace-nowrap">
            {settings.periodLabel}
          </span>
          <p className="text-slate-100 leading-snug break-keep">
            {displayBannerMessage}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenModal('submit')}
          aria-label="시범운영 개선 의견 및 오류 제보 열기"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white rounded-lg shadow-sm border border-blue-500/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
          <span>의견·오류 제보</span>
          <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-bold rounded bg-white/20 text-white">
            {isMainAdmin && openFeedbackCount > 0
              ? `미처리 ${openFeedbackCount}`
              : `${myCompletedCount}/5`}
          </span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
        <button
          type="button"
          onClick={() => onOpenModal('checklist')}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white rounded-md transition-colors whitespace-nowrap cursor-pointer"
        >
          <ListChecks className="w-3.5 h-3.5 text-emerald-300" />
          <span>5분 체험</span>
          <span className="font-mono tabular-nums text-emerald-300">
            {myCompletedCount}/5
          </span>
        </button>

        {isMainAdmin && (
          <>
            <button
              type="button"
              onClick={() => onOpenModal('admin')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                미처리 {openFeedbackCount} · 참여 {participantCount}명
              </span>
            </button>

            {onSwitchToOfficialLaunch && (
              <button
                type="button"
                disabled={switchingLaunch}
                onClick={() => void onSwitchToOfficialLaunch()}
                title="시범운영 배너와 제보 버튼을 전 직원 화면에서 즉시 숨깁니다"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <Power className="w-3.5 h-3.5" />
                {switchingLaunch ? '전환 중...' : '정식 오픈 전환'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};

interface PilotFeedbackWidgetProps {
  settings: PilotSettingsPayload;
  visible?: boolean;
  openTab: PilotModalTab | null;
  onChangeOpenTab: (tab: PilotModalTab | null) => void;
  activeTab: PortalSection;
  sectionTitles: Record<PortalSection, string>;
  isMainAdmin: boolean;
  currentUserName: string;
  myStaffId: string | null;
  hasCustomPinOrGoogle: boolean;
  allStaffNames: string[];
  feedbackItems: PilotFeedbackRecord[];
  myChecklist: PilotChecklistRecord | null;
  myChecklistExistsInDb: boolean;
  allChecklists: PilotChecklistRecord[];
  onNavigateTab: (tab: PortalSection) => void;
  onOpenChangePin?: () => void;
  onSaveSettings: (
    next: PilotSettingsPayload,
    options?: { closeModal?: boolean }
  ) => Promise<void>;
}

const OK_PRESET_TEXT =
  '주요 메뉴를 테스트해 보았는데 별다른 오류 없이 잘 작동합니다.';

export const PilotFeedbackWidget: React.FC<PilotFeedbackWidgetProps> = ({
  settings,
  visible = true,
  openTab,
  onChangeOpenTab,
  activeTab,
  sectionTitles,
  isMainAdmin,
  currentUserName,
  myStaffId,
  hasCustomPinOrGoogle,
  allStaffNames,
  feedbackItems,
  myChecklist,
  myChecklistExistsInDb,
  allChecklists,
  onNavigateTab,
  onOpenChangePin,
  onSaveSettings,
}) => {
  const [category, setCategory] = useState<PilotFeedbackCategory>('bug');
  const [targetMenuId, setTargetMenuId] = useState<PortalSection>(activeTab);
  const [content, setContent] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoCompressing, setPhotoCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const [listScope, setListScope] = useState<'mine' | 'all'>('all');
  const [zoomPhotoUrl, setZoomPhotoUrl] = useState<string | null>(null);

  // Admin state
  const [adminStatusFilter, setAdminStatusFilter] = useState<
    'all' | PilotFeedbackStatus
  >('all');
  const [adminCategoryFilter, setAdminCategoryFilter] = useState<
    'all' | PilotFeedbackCategory
  >('all');
  const [replyDrafts, setReplyDrafts] = useState<
    Record<string, { status: PilotFeedbackStatus; reply: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showParticipants, setShowParticipants] = useState(false);
  const [settingsDraft, setSettingsDraft] =
    useState<PilotSettingsPayload>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastAutoCheckedKeyRef = useRef<string>('');

  const isMobileDevice =
    typeof window !== 'undefined' ? window.innerWidth < 768 : false;

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  // If official launch is turned on by Main Admin, immediately close any open pilot modal on staff screens
  useEffect(() => {
    if (!settings.enabled && !isMainAdmin && openTab !== null) {
      onChangeOpenTab(null);
    }
  }, [settings.enabled, isMainAdmin, openTab, onChangeOpenTab]);

  // Sync default menu selection when modal opens on submit tab
  useEffect(() => {
    if (openTab === 'submit') {
      setTargetMenuId(activeTab);
      setSubmitError(null);
    }
  }, [openTab, activeTab]);

  // Close modal on Escape
  useEffect(() => {
    if (!openTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomPhotoUrl) {
          setZoomPhotoUrl(null);
        } else {
          onChangeOpenTab(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openTab, zoomPhotoUrl, onChangeOpenTab]);

  const completedSteps: PilotChecklistStepId[] = useMemo(
    () => myChecklist?.completedSteps ?? [],
    [myChecklist]
  );

  // Auto-mark visited menu steps while pilot mode is active
  useEffect(() => {
    if (!settings.enabled || !myStaffId || !currentUserName) return;
    const stepToAdd: PilotChecklistStepId | null =
      activeTab === 'daily_work_log'
        ? 'work_log'
        : activeTab === 'training_status'
        ? 'training_view'
        : activeTab === 'monthly'
        ? 'today_schedule'
        : hasCustomPinOrGoogle && !completedSteps.includes('pin_check')
        ? 'pin_check'
        : null;

    if (!stepToAdd || completedSteps.includes(stepToAdd)) return;

    const dedupKey = `${myStaffId}:${stepToAdd}:${completedSteps.join(',')}`;
    if (lastAutoCheckedKeyRef.current === dedupKey) return;
    lastAutoCheckedKeyRef.current = dedupKey;

    const nextSteps: PilotChecklistStepId[] = [...completedSteps, stepToAdd];
    void saveMyPilotChecklist(
      myStaffId,
      currentUserName,
      nextSteps,
      myChecklistExistsInDb
    );
  }, [
    settings.enabled,
    myStaffId,
    currentUserName,
    activeTab,
    hasCustomPinOrGoogle,
    completedSteps,
    myChecklistExistsInDb,
  ]);

  const handleToggleChecklistStep = async (stepId: PilotChecklistStepId) => {
    if (!myStaffId || !currentUserName) return;
    const exists = completedSteps.includes(stepId);
    const nextSteps = exists
      ? completedSteps.filter((s) => s !== stepId)
      : [...completedSteps, stepId];
    await saveMyPilotChecklist(
      myStaffId,
      currentUserName,
      nextSteps,
      myChecklistExistsInDb
    );
  };

  const handleSelectCategory = (nextCat: PilotFeedbackCategory) => {
    setCategory(nextCat);
    setSubmitError(null);
    if (nextCat === 'ok' && !content.trim()) {
      setContent(OK_PRESET_TEXT);
    } else if (nextCat !== 'ok' && content.trim() === OK_PRESET_TEXT) {
      setContent('');
    }
  };

  const handleAttachPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoCompressing(true);
    setSubmitError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: 960,
        maxChars: 200_000,
      });
      setPhotoDataUrl(compressed);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : '사진을 처리하지 못했습니다. 다른 이미지를 선택해 주세요.'
      );
    } finally {
      setPhotoCompressing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    const trimmed = content.trim();
    if (!trimmed) {
      setSubmitError('불편하신 점이나 테스트 결과를 한 줄 이상 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      await createPilotFeedback({
        category,
        menuId: targetMenuId,
        menuLabel: sectionTitles[targetMenuId] ?? '포털 전체',
        deviceType: isMobileDevice ? 'mobile' : 'desktop',
        content: trimmed,
        photoDataUrl,
        authorName: currentUserName || '직원',
        authorStaffId: myStaffId ?? 'admin',
      });

      // Automatically check off step 5 (feedback_done)
      if (myStaffId && currentUserName && !completedSteps.includes('feedback_done')) {
        await saveMyPilotChecklist(
          myStaffId,
          currentUserName,
          [...completedSteps, 'feedback_done'],
          myChecklistExistsInDb
        );
      }

      setContent('');
      setPhotoDataUrl('');
      setSubmitSuccess(
        '소중한 의견이 정상 접수되었습니다. 5분 체험 5단계도 자동 완료 처리되었습니다.'
      );
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : '의견 전송 중 오류가 발생했습니다. 다시 시도해 주세요.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const myFeedbackItems = useMemo(
    () =>
      feedbackItems.filter(
        (item) =>
          (myStaffId && item.authorStaffId === myStaffId) ||
          item.authorName === currentUserName
      ),
    [feedbackItems, myStaffId, currentUserName]
  );

  const visibleListItems =
    listScope === 'mine' ? myFeedbackItems : feedbackItems;

  const openCount = useMemo(
    () =>
      feedbackItems.filter(
        (item) => item.status === 'open' || item.status === 'reviewing'
      ).length,
    [feedbackItems]
  );

  const resolvedCount = useMemo(
    () => feedbackItems.filter((item) => item.status === 'resolved').length,
    [feedbackItems]
  );

  const filteredAdminItems = useMemo(() => {
    return feedbackItems.filter((item) => {
      if (adminStatusFilter !== 'all' && item.status !== adminStatusFilter) {
        return false;
      }
      if (
        adminCategoryFilter !== 'all' &&
        item.category !== adminCategoryFilter
      ) {
        return false;
      }
      return true;
    });
  }, [feedbackItems, adminStatusFilter, adminCategoryFilter]);

  const checklistSummary = useMemo(() => {
    const byName = new Map<string, PilotChecklistRecord>();
    allChecklists.forEach((rec) => byName.set(rec.staffName, rec));
    const started = allChecklists.filter((c) => c.completedCount > 0).length;
    const finished = allChecklists.filter((c) => c.allCompleted).length;

    const mergedRoster = allStaffNames.map((name) => ({
      name,
      record: byName.get(name) ?? null,
    }));
    // Include any checklist records whose name is not in allStaffNames
    allChecklists.forEach((rec) => {
      if (!allStaffNames.includes(rec.staffName)) {
        mergedRoster.push({ name: rec.staffName, record: rec });
      }
    });
    mergedRoster.sort((a, b) => {
      const ca = a.record?.completedCount ?? -1;
      const cb = b.record?.completedCount ?? -1;
      if (cb !== ca) return cb - ca;
      return a.name.localeCompare(b.name, 'ko');
    });

    return { started, finished, mergedRoster };
  }, [allChecklists, allStaffNames]);

  const getDraft = (item: PilotFeedbackRecord) =>
    replyDrafts[item.feedbackId] ?? {
      status: item.status,
      reply: item.adminReply,
    };

  const handleSaveAdminResponse = async (item: PilotFeedbackRecord) => {
    const draft = getDraft(item);
    setSavingId(item.feedbackId);
    setAdminNotice(null);
    try {
      await updatePilotFeedbackByAdmin(item.feedbackId, {
        status: draft.status,
        adminReply: draft.reply,
        handledBy: currentUserName || '관리자',
      });
      setAdminNotice(`${item.authorName} 님의 의견 처리 상태를 저장했습니다.`);
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteFeedback = async (feedbackId: string) => {
    setSavingId(feedbackId);
    setAdminNotice(null);
    try {
      await deletePilotFeedbackByAdmin(feedbackId);
      setConfirmDeleteId(null);
      setAdminNotice('선택한 의견이 삭제되었습니다.');
    } finally {
      setSavingId(null);
    }
  };

  const handleTogglePilotEnabled = async () => {
    setSavingSettings(true);
    setAdminNotice(null);
    try {
      const nextEnabled = !settings.enabled;
      const next: PilotSettingsPayload = {
        ...settingsDraft,
        enabled: nextEnabled,
      };
      await onSaveSettings(next, { closeModal: !nextEnabled });
      if (nextEnabled) {
        setAdminNotice(
          '시범운영 모드를 다시 켰습니다. 전 직원 화면에 시범운영 배너와 제보 버튼이 표시됩니다.'
        );
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveBannerSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setAdminNotice(null);
    try {
      await onSaveSettings({
        enabled: settings.enabled,
        periodLabel: settingsDraft.periodLabel.trim() || '정식 오픈 전 시범운영',
        bannerMessage:
          settingsDraft.bannerMessage.trim() ||
          '전 직원 시범운영 기간입니다. 사용 중 불편·오류를 오른쪽 위 제보 버튼으로 바로 알려주세요.',
      });
      setAdminNotice('시범운영 상단 안내 문구를 저장했습니다.');
    } finally {
      setSavingSettings(false);
    }
  };

  const completedCount = completedSteps.length;
  const progressPercent = Math.round((completedCount / 5) * 100);

  if (!visible && !openTab) {
    return null;
  }

  return (
    <>
      {/* Main Interactive Modal */}
      {openTab && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 print:hidden"
          onClick={() => onChangeOpenTab(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{settings.periodLabel}</span>
                  {!settings.enabled && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-200 text-slate-700 rounded">
                      정식 오픈 전환됨(OFF)
                    </span>
                  )}
                </div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                  시범운영 의견 제보 · 5분 체험 체크리스트
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onChangeOpenTab(null)}
                aria-label="창 닫기"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Segmented Modal Tabs */}
            <div className="px-5 pt-3 pb-2.5 border-b border-slate-100 bg-white shrink-0">
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'submit', label: '의견·오류 제보' },
                    {
                      id: 'checklist',
                      label: `5분 체험 (${completedCount}/5)`,
                    },
                    {
                      id: 'list',
                      label: `접수 현황 (${feedbackItems.length})`,
                    },
                    ...(isMainAdmin
                      ? [
                          {
                            id: 'admin' as const,
                            label: `관리자 취합·설정${openCount > 0 ? ` (${openCount})` : ''}`,
                          },
                        ]
                      : []),
                  ] as const
                ).map((t) => {
                  const active = openTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onChangeOpenTab(t.id);
                        setSubmitSuccess(null);
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* TAB 1: Submit Feedback */}
              {openTab === 'submit' && (
                <form onSubmit={handleSubmitFeedback} className="space-y-4">
                  {/* Auto-captured Context Strip */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-700">
                        자동 기록된 테스트 정보
                      </span>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          {isMobileDevice ? (
                            <Smartphone className="w-3.5 h-3.5 text-blue-600" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5 text-blue-600" />
                          )}
                          {isMobileDevice ? '모바일' : 'PC 화면'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          작성자:{' '}
                          <strong className="text-slate-800">
                            {currentUserName || '직원'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <label
                        htmlFor="pilot-target-menu"
                        className="text-slate-600 font-semibold whitespace-nowrap shrink-0"
                      >
                        해당 메뉴
                      </label>
                      <select
                        id="pilot-target-menu"
                        value={targetMenuId}
                        onChange={(e) =>
                          setTargetMenuId(e.target.value as PortalSection)
                        }
                        className="flex-1 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {(
                          Object.entries(sectionTitles) as Array<
                            [PortalSection, string]
                          >
                        ).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                            {id === activeTab ? ' (현재 보고 있는 화면)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Category Selection */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-800">
                      1. 어떤 의견인가요?
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(
                        ['bug', 'ui', 'feature', 'ok'] as PilotFeedbackCategory[]
                      ).map((cat) => {
                        const meta = PILOT_CATEGORY_META[cat];
                        const selected = category === cat;
                        const activeStyle =
                          cat === 'bug'
                            ? 'border-rose-500 bg-rose-50 text-rose-900'
                            : cat === 'ui'
                            ? 'border-amber-500 bg-amber-50 text-amber-900'
                            : cat === 'feature'
                            ? 'border-blue-600 bg-blue-50 text-blue-900'
                            : 'border-emerald-600 bg-emerald-50 text-emerald-900';

                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => handleSelectCategory(cat)}
                            className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                              selected
                                ? activeStyle
                                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold flex items-center gap-1.5">
                                {cat === 'bug' && (
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                                )}
                                {cat === 'ok' && (
                                  <ThumbsUp className="w-3.5 h-3.5 text-emerald-600" />
                                )}
                                {meta.label}
                              </span>
                              {selected && (
                                <Check className="w-4 h-4 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] opacity-80 mt-1 leading-snug">
                              {meta.hint}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Feedback Content */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="pilot-feedback-content"
                        className="text-xs font-bold text-slate-800"
                      >
                        2. 내용을 편하게 적어주세요
                      </label>
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {content.length} / 1200
                      </span>
                    </div>
                    <textarea
                      id="pilot-feedback-content"
                      rows={4}
                      maxLength={1200}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="예: 모바일에서 일일 업무일지 저장 버튼이 화면 아래에 살짝 잘려 보입니다. / 휴가 표시 글자를 조금 더 키워 주세요."
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                    />
                  </div>

                  {/* Optional Screenshot Attachment */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        3. 화면 캡처 사진 첨부 (선택)
                      </span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleAttachPhoto}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={photoCompressing}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        {photoCompressing
                          ? '사진 압축 중...'
                          : photoDataUrl
                          ? '다른 사진으로 교체'
                          : '캡처·사진 올리기'}
                      </button>
                    </div>

                    {photoDataUrl && (
                      <div className="relative inline-block border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                        <img
                          src={photoDataUrl}
                          alt="첨부 캡처 미리보기"
                          className="max-h-40 w-auto object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoDataUrl('')}
                          aria-label="첨부 사진 제거"
                          className="absolute top-1.5 right-1.5 p-1 bg-slate-900/80 text-white rounded-md hover:bg-slate-900 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {submitError && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                      {submitError}
                    </div>
                  )}

                  {submitSuccess && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2.5 text-xs text-emerald-900">
                      <div className="flex items-start gap-2 font-bold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{submitSuccess}</span>
                      </div>
                      <div className="flex flex-wrap gap-2 pl-6">
                        <button
                          type="button"
                          onClick={() => onChangeOpenTab('checklist')}
                          className="px-3 py-1.5 font-semibold bg-white border border-emerald-300 text-emerald-800 rounded-lg hover:bg-emerald-100 cursor-pointer"
                        >
                          5분 체험 진행률 보기 ({completedCount}/5)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setListScope('mine');
                            onChangeOpenTab('list');
                          }}
                          className="px-3 py-1.5 font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
                        >
                          내 의견 처리 현황 보기
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onChangeOpenTab(null)}
                      className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
                    >
                      닫기
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || photoCompressing}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {submitting ? '전송 중...' : '의견 보내기'}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: 5-Minute Pilot Checklist (C안) */}
              {openTab === 'checklist' && (
                <div className="space-y-4">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {currentUserName || '직원'} 님의 5분 체험 진행률
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          아래 5개 핵심 기능을 한 번씩 눌러보며 이상이 없는지 확인해 주세요.
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-bold font-mono tabular-nums text-blue-700">
                          {completedCount} / 5
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {progressPercent}% 완료
                        </div>
                      </div>
                    </div>

                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          completedCount >= 5 ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>

                    {completedCount >= 5 && (
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 pt-1">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          5분 체험을 모두 완료해 주셨습니다! 정식 오픈 준비에 큰 도움이 됩니다.
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {PILOT_CHECKLIST_STEPS.map((step) => {
                      const done = completedSteps.includes(step.id);
                      return (
                        <div
                          key={step.id}
                          className={`border rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            done
                              ? 'bg-emerald-50/50 border-emerald-200'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleChecklistStep(step.id)}
                              aria-label={`${step.title} 완료 표시 토글`}
                              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                done
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-white border-slate-300 hover:border-blue-500 text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] font-mono tabular-nums font-bold text-blue-700">
                                  STEP 0{step.order}
                                </span>
                                <span
                                  className={`text-xs sm:text-sm font-bold ${
                                    done
                                      ? 'text-emerald-900 line-through decoration-emerald-400'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {step.title}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                {step.description}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 pl-8 sm:pl-0 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (step.actionType === 'open_pin') {
                                  if (onOpenChangePin) {
                                    onChangeOpenTab(null);
                                    onOpenChangePin();
                                  } else {
                                    void handleToggleChecklistStep('pin_check');
                                  }
                                } else if (step.actionType === 'open_feedback') {
                                  onChangeOpenTab('submit');
                                } else if (step.targetTab) {
                                  if (
                                    step.id === 'today_schedule' &&
                                    !completedSteps.includes('today_schedule')
                                  ) {
                                    void handleToggleChecklistStep('today_schedule');
                                  }
                                  onNavigateTab(step.targetTab);
                                  onChangeOpenTab(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                            >
                              {step.actionType === 'open_pin' && !onOpenChangePin
                                ? '확인 완료'
                                : step.actionLabel}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: Submitted Feedback Status List */}
              {openTab === 'list' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex p-1 bg-slate-100 rounded-lg text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setListScope('all')}
                        className={`px-3 py-1 rounded-md cursor-pointer ${
                          listScope === 'all'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        전체 의견 ({feedbackItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setListScope('mine')}
                        className={`px-3 py-1 rounded-md cursor-pointer ${
                          listScope === 'mine'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        내 의견 ({myFeedbackItems.length})
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onChangeOpenTab('submit')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />새 의견 남기기
                    </button>
                  </div>

                  {visibleListItems.length === 0 ? (
                    <div className="border border-slate-200 rounded-xl p-8 text-center space-y-2">
                      <div className="text-sm font-bold text-slate-800">
                        {listScope === 'mine'
                          ? '아직 남기신 의견이 없습니다.'
                          : '아직 접수된 시범운영 의견이 없습니다.'}
                      </div>
                      <p className="text-xs text-slate-500">
                        사용해 보시면서 느낀 점을 자유롭게 남겨 주세요.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {visibleListItems.map((item) => {
                        const statusMeta = PILOT_STATUS_META[item.status];
                        const catMeta = PILOT_CATEGORY_META[item.category];
                        return (
                          <article
                            key={item.feedbackId}
                            className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                                <span
                                  className={`px-2 py-0.5 rounded border ${statusMeta.toneClass}`}
                                >
                                  {statusMeta.label}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {catMeta.shortLabel}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                                  {item.menuLabel}
                                </span>
                                <span className="text-slate-400">
                                  {item.deviceType === 'mobile' ? '모바일' : 'PC'}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                {item.authorName} · {item.createdAtText ?? item.date}
                              </div>
                            </div>

                            <p className="text-xs sm:text-[13px] text-slate-800 leading-relaxed whitespace-pre-wrap">
                              {item.content}
                            </p>

                            {item.photoDataUrl && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setZoomPhotoUrl(item.photoDataUrl)}
                                  className="inline-flex items-center gap-2 border border-slate-200 rounded-lg p-1.5 hover:bg-slate-50 cursor-pointer"
                                >
                                  <img
                                    src={item.photoDataUrl}
                                    alt="첨부 캡처"
                                    className="h-14 w-auto rounded object-cover"
                                  />
                                  <span className="text-[11px] font-semibold text-slate-600 pr-2 inline-flex items-center gap-1">
                                    <ImageIcon className="w-3.5 h-3.5" />
                                    캡처 크게 보기
                                  </span>
                                </button>
                              </div>
                            )}

                            {item.adminReply && (
                              <div className="bg-blue-50/70 border border-blue-200/80 rounded-lg px-3 py-2.5 text-xs space-y-1">
                                <div className="font-bold text-blue-900">
                                  관리자 답변
                                  {item.handledBy ? ` (${item.handledBy})` : ''}
                                </div>
                                <p className="text-blue-950 leading-relaxed whitespace-pre-wrap">
                                  {item.adminReply}
                                </p>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: Main Admin Management & ON/OFF Switch */}
              {openTab === 'admin' && isMainAdmin && (
                <div className="space-y-5">
                  {adminNotice && (
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
                      <span>{adminNotice}</span>
                      <button
                        type="button"
                        onClick={() => setAdminNotice(null)}
                        className="p-0.5 text-emerald-700 hover:text-emerald-950 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* ON/OFF Switch & Banner Settings */}
                  <section className="border border-slate-200 rounded-xl p-4 space-y-3.5 bg-slate-50/60">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <Power className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>시범운영 표시 설정 (정식 오픈 원클릭 전환)</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                          {settings.enabled
                            ? '버튼 한 번으로 전 직원 화면의 시범운영 배너와 제보 버튼을 깔끔하게 숨깁니다. 접수된 의견과 참여 내역은 보관됩니다.'
                            : '현재 정식 오픈 상태입니다. 전 직원 화면에서 시범운영 배너와 제보 버튼이 숨겨져 있으며, 필요 시 언제든 다시 켤 수 있습니다.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={savingSettings}
                        onClick={() => void handleTogglePilotEnabled()}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                          settings.enabled
                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            : 'bg-blue-700 hover:bg-blue-800 text-white'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {savingSettings
                          ? '적용 중...'
                          : settings.enabled
                          ? '정식 오픈 전환'
                          : '시범운영 다시 켜기'}
                      </button>
                    </div>

                    <form
                      onSubmit={handleSaveBannerSettings}
                      className="pt-3 border-t border-slate-200/80 space-y-2.5 text-xs"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          maxLength={40}
                          value={settingsDraft.periodLabel}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              periodLabel: e.target.value,
                            }))
                          }
                          placeholder="배지 문구 (예: 시범운영)"
                          className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                        />
                        <input
                          type="text"
                          maxLength={160}
                          value={settingsDraft.bannerMessage}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              bannerMessage: e.target.value,
                            }))
                          }
                          placeholder="상단 안내 문구"
                          className="sm:col-span-2 px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingSettings}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          안내 문구 저장
                        </button>
                      </div>
                    </form>
                  </section>

                  {/* Participation KPIs */}
                  <section className="grid grid-cols-3 gap-2.5">
                    <div className="border border-slate-200 rounded-xl p-3 bg-white">
                      <div className="text-[11px] font-semibold text-slate-500">
                        5분 체험 참여
                      </div>
                      <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {checklistSummary.started}명
                        <span className="text-xs font-normal text-slate-400">
                          {' '}
                          / {allStaffNames.length}명
                        </span>
                      </div>
                      <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                        5/5 완료 {checklistSummary.finished}명
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-xl p-3 bg-white">
                      <div className="text-[11px] font-semibold text-slate-500">
                        미처리 의견
                      </div>
                      <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                        {openCount}건
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        전체 {feedbackItems.length}건 중
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-xl p-3 bg-white">
                      <div className="text-[11px] font-semibold text-slate-500">
                        반영 완료
                      </div>
                      <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                        {resolvedCount}건
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        처리율{' '}
                        {feedbackItems.length > 0
                          ? Math.round(
                              (resolvedCount / feedbackItems.length) * 100
                            )
                          : 0}
                        %
                      </div>
                    </div>
                  </section>

                  {/* Staff Participation Roster Accordion */}
                  <section className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                    <button
                      type="button"
                      onClick={() => setShowParticipants((p) => !p)}
                      className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-blue-700" />
                        직원별 5분 체험 참여 현황 보기 ({checklistSummary.started}명 참여)
                      </span>
                      <span className="text-blue-700">
                        {showParticipants ? '접기' : '펼쳐보기'}
                      </span>
                    </button>

                    {showParticipants && (
                      <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 text-xs">
                        {checklistSummary.mergedRoster.map(({ name, record }) => {
                          const cnt = record?.completedCount ?? 0;
                          return (
                            <div
                              key={name}
                              className="px-4 py-2 flex items-center justify-between gap-2"
                            >
                              <span className="font-semibold text-slate-800">
                                {name}
                              </span>
                              <div className="flex items-center gap-2">
                                {record?.lastUpdatedDate && (
                                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                                    {record.lastUpdatedDate}
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-bold ${
                                    cnt >= 5
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : cnt > 0
                                      ? 'bg-blue-50 text-blue-700'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {cnt >= 5
                                    ? '5/5 완료'
                                    : cnt > 0
                                    ? `${cnt}/5 진행`
                                    : '미참여'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Feedback Filter & CSV Export */}
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <select
                          value={adminStatusFilter}
                          onChange={(e) =>
                            setAdminStatusFilter(
                              e.target.value as 'all' | PilotFeedbackStatus
                            )
                          }
                          aria-label="처리 상태 필터"
                          className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-700"
                        >
                          <option value="all">전체 상태</option>
                          <option value="open">접수됨</option>
                          <option value="reviewing">검토·수정중</option>
                          <option value="resolved">반영 완료</option>
                          <option value="wontfix">보류·안내</option>
                        </select>

                        <select
                          value={adminCategoryFilter}
                          onChange={(e) =>
                            setAdminCategoryFilter(
                              e.target.value as 'all' | PilotFeedbackCategory
                            )
                          }
                          aria-label="유형 필터"
                          className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-700"
                        >
                          <option value="all">전체 유형</option>
                          <option value="bug">오류·안됨</option>
                          <option value="ui">화면 불편</option>
                          <option value="feature">기능 개선</option>
                          <option value="ok">이상 없음</option>
                        </select>
                      </div>

                      <button
                        type="button"
                        disabled={feedbackItems.length === 0}
                        onClick={() => downloadPilotFeedbackCsv(filteredAdminItems)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        엑셀(CSV) 내려받기
                      </button>
                    </div>

                    {filteredAdminItems.length === 0 ? (
                      <div className="border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                        조건에 해당하는 의견이 없습니다.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredAdminItems.map((item) => {
                          const draft = getDraft(item);
                          const isSaving = savingId === item.feedbackId;
                          return (
                            <div
                              key={item.feedbackId}
                              className="border border-slate-200 rounded-xl p-4 bg-white space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                    {PILOT_CATEGORY_META[item.category].shortLabel}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                                    {item.menuLabel}
                                  </span>
                                  <span className="text-slate-500">
                                    {item.deviceType === 'mobile' ? '모바일' : 'PC'}
                                  </span>
                                </div>
                                <span className="text-slate-400 font-mono tabular-nums">
                                  {item.authorName} · {item.createdAtText ?? item.date}
                                </span>
                              </div>

                              <p className="text-xs sm:text-[13px] text-slate-800 leading-relaxed whitespace-pre-wrap">
                                {item.content}
                              </p>

                              {item.photoDataUrl && (
                                <button
                                  type="button"
                                  onClick={() => setZoomPhotoUrl(item.photoDataUrl)}
                                  className="inline-flex items-center gap-2 border border-slate-200 rounded-lg p-1.5 hover:bg-slate-50 cursor-pointer"
                                >
                                  <img
                                    src={item.photoDataUrl}
                                    alt="첨부 캡처"
                                    className="h-14 w-auto rounded object-cover"
                                  />
                                  <span className="text-[11px] font-semibold text-slate-600 pr-2">
                                    첨부 캡처 확대
                                  </span>
                                </button>
                              )}

                              <div className="pt-2.5 border-t border-slate-100 space-y-2">
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <select
                                    value={draft.status}
                                    onChange={(e) =>
                                      setReplyDrafts((prev) => ({
                                        ...prev,
                                        [item.feedbackId]: {
                                          ...draft,
                                          status: e.target
                                            .value as PilotFeedbackStatus,
                                        },
                                      }))
                                    }
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                                  >
                                    <option value="open">접수됨</option>
                                    <option value="reviewing">검토·수정중</option>
                                    <option value="resolved">반영 완료</option>
                                    <option value="wontfix">보류·안내</option>
                                  </select>
                                  <input
                                    type="text"
                                    maxLength={800}
                                    value={draft.reply}
                                    onChange={(e) =>
                                      setReplyDrafts((prev) => ({
                                        ...prev,
                                        [item.feedbackId]: {
                                          ...draft,
                                          reply: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder="직원에게 보여줄 처리 답변 입력 (예: 반영 완료했습니다!)"
                                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                                  />
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                  {confirmDeleteId === item.feedbackId ? (
                                    <div className="flex items-center gap-1.5 text-[11px]">
                                      <span className="text-rose-700 font-semibold">
                                        삭제할까요?
                                      </span>
                                      <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() =>
                                          void handleDeleteFeedback(item.feedbackId)
                                        }
                                        className="px-2 py-1 font-bold text-white bg-rose-600 rounded hover:bg-rose-700 cursor-pointer"
                                      >
                                        삭제 확인
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="px-2 py-1 font-semibold text-slate-600 bg-slate-100 rounded cursor-pointer"
                                      >
                                        취소
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteId(item.feedbackId)
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      삭제
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      void handleSaveAdminResponse(item)
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer"
                                  >
                                    <ClipboardCheck className="w-3.5 h-3.5" />
                                    {isSaving ? '저장 중...' : '상태·답변 저장'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Zoomed Screenshot Lightbox */}
      {zoomPhotoUrl && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setZoomPhotoUrl(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={zoomPhotoUrl}
              alt="확대된 캡처 이미지"
              className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain bg-white"
            />
            <button
              type="button"
              onClick={() => setZoomPhotoUrl(null)}
              className="absolute -top-3 -right-3 p-2 bg-white text-slate-900 rounded-full shadow-lg hover:bg-slate-100 cursor-pointer"
              aria-label="이미지 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
