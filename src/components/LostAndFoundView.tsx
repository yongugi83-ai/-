import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  LayoutGrid,
  List,
  MapPin,
  Package,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LostFoundSettingsPayload,
  LostItemPrivateRecord,
  LostItemRecord,
  LostItemStatus,
} from '../types/portal';
import {
  LOST_ITEM_LOCATIONS,
  computeDaysBetweenIso,
  computeExpiryDateIso,
  createLostItem,
  deleteLostItem,
  fetchLostItemPrivate,
  formatRetentionLabel,
  getPublicLostFoundUrl,
  updateLostItem,
} from '../services/communityLostSync';
import { compressImageFileToDataUrl } from '../utils/imageCompress';
import { LostFoundQrPosterModal } from './LostFoundQrPosterModal';
import { PublicLostFoundView } from './PublicLostFoundView';

interface LostAndFoundViewProps {
  items: LostItemRecord[];
  settings: LostFoundSettingsPayload;
  todayIso: string;
  isEditor: boolean;
  currentUserName: string;
  onSaveSettings: (next: LostFoundSettingsPayload) => Promise<void>;
}

const RETENTION_PRESETS = [
  { days: 14, label: '2주 (14일)' },
  { days: 30, label: '1개월 (30일)' },
  { days: 60, label: '2개월 (60일)' },
  { days: 90, label: '3개월 (90일)' },
];

function csvCell(val: string): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export const LostAndFoundView: React.FC<LostAndFoundViewProps> = ({
  items,
  settings,
  todayIso,
  isEditor,
  currentUserName,
  onSaveSettings,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [statusFilter, setStatusFilter] = useState<
    'stored' | 'expiring' | 'returned' | 'disposed' | 'all'
  >('stored');
  const [locationFilter, setLocationFilter] = useState<string>('전체');
  const [periodFilter, setPeriodFilter] = useState<string>('all'); // 'all' | '7d' | '30d' | 'YYYY-MM'
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'title'>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkMemo, setBulkMemo] = useState('보관 기간 경과 일괄 정리');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<LostItemRecord | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Modals
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [publicPreviewOpen, setPublicPreviewOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LostItemRecord | null>(null);
  const [editingPrivateExists, setEditingPrivateExists] = useState(false);

  // Detail & Handover Modal
  const [detailItem, setDetailItem] = useState<LostItemRecord | null>(null);
  const [detailPrivate, setDetailPrivate] =
    useState<LostItemPrivateRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [handoverMode, setHandoverMode] = useState<
    'none' | 'return' | 'dispose'
  >('none');
  const [claimerName, setClaimerName] = useState('');
  const [claimerContactHint, setClaimerContactHint] = useState('');
  const [returnedDate, setReturnedDate] = useState(todayIso);
  const [handoverMemo, setHandoverMemo] = useState('');
  const [handoverBusy, setHandoverBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form states (create/edit)
  const [fTitle, setFTitle] = useState('');
  const [fLocation, setFLocation] = useState<string>(LOST_ITEM_LOCATIONS[0]);
  const [fLocationDetail, setFLocationDetail] = useState('');
  const [fFoundDate, setFFoundDate] = useState(todayIso);
  const [fStoragePlace, setFStoragePlace] = useState(settings.pickupLocation);
  const [fDescription, setFDescription] = useState('');
  const [fPhoto, setFPhoto] = useState('');
  const [fHidePhoto, setFHidePhoto] = useState(false);
  const [fIsPublic, setFIsPublic] = useState(true);
  const [fFinderName, setFFinderName] = useState(currentUserName);
  const [fInternalMemo, setFInternalMemo] = useState('');
  const [fStatus, setFStatus] = useState<LostItemStatus>('stored');
  const [fReturnedDate, setFReturnedDate] = useState('');
  const [fClaimerName, setFClaimerName] = useState('');
  const [fClaimerContactHint, setFClaimerContactHint] = useState('');
  const [fHandedOverBy, setFHandedOverBy] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingForm, setSavingForm] = useState(false);

  // Admin Settings Draft
  const [sPhone, setSPhone] = useState(settings.contactPhone);
  const [sRetentionDays, setSRetentionDays] = useState(
    String(settings.retentionDays)
  );
  const [sRetentionLabel, setSRetentionLabel] = useState(
    settings.retentionLabel
  );
  const [sPickupLocation, setSPickupLocation] = useState(
    settings.pickupLocation
  );
  const [sPickupGuide, setSPickupGuide] = useState(settings.pickupGuide);
  const [sDisposalNotice, setSDisposalNotice] = useState(
    settings.disposalNotice
  );
  const [sReturnedVisibleDays, setSReturnedVisibleDays] = useState(
    String(settings.returnedVisibleDays)
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  // Available months from items for quick month dropdown
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (/^\d{4}-\d{2}/.test(i.foundDate)) {
        set.add(i.foundDate.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [items]);

  const counts = useMemo(() => {
    let stored = 0;
    let expiring = 0;
    let returned = 0;
    let disposed = 0;
    for (const item of items) {
      if (item.status === 'stored') {
        stored += 1;
        const exp = computeExpiryDateIso(item.foundDate, settings.retentionDays);
        const daysLeft = exp ? computeDaysBetweenIso(todayIso, exp) : 99;
        if (daysLeft <= 7) expiring += 1;
      } else if (item.status === 'returned') {
        returned += 1;
      } else if (item.status === 'disposed') {
        disposed += 1;
      }
    }
    return { stored, expiring, returned, disposed, total: items.length };
  }, [items, settings.retentionDays, todayIso]);

  // Filter by status + period first (to show accurate counts per location!)
  const statusAndPeriodItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === 'stored' && item.status !== 'stored') return false;
      if (statusFilter === 'returned' && item.status !== 'returned')
        return false;
      if (statusFilter === 'disposed' && item.status !== 'disposed')
        return false;
      if (statusFilter === 'expiring') {
        if (item.status !== 'stored') return false;
        const exp = computeExpiryDateIso(item.foundDate, settings.retentionDays);
        const daysLeft = exp ? computeDaysBetweenIso(todayIso, exp) : 99;
        if (daysLeft > 7) return false;
      }
      if (periodFilter === '7d') {
        const diff = computeDaysBetweenIso(item.foundDate, todayIso);
        if (diff > 7) return false;
      } else if (periodFilter === '30d') {
        const diff = computeDaysBetweenIso(item.foundDate, todayIso);
        if (diff > 30) return false;
      } else if (/^\d{4}-\d{2}$/.test(periodFilter)) {
        if (!item.foundDate.startsWith(periodFilter)) return false;
      }
      return true;
    });
  }, [items, statusFilter, periodFilter, settings.retentionDays, todayIso]);

  const locationCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of statusAndPeriodItems) {
      map[item.location] = (map[item.location] ?? 0) + 1;
    }
    return map;
  }, [statusAndPeriodItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = statusAndPeriodItems.filter((item) => {
      if (locationFilter !== '전체' && item.location !== locationFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.locationDetail.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.storagePlace.toLowerCase().includes(q) ||
        item.foundDate.includes(q)
      );
    });
    const sorted = [...matched];
    if (sortBy === 'oldest') {
      sorted.sort((a, b) => a.foundDate.localeCompare(b.foundDate));
    } else if (sortBy === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'ko'));
    } else {
      sorted.sort((a, b) => b.foundDate.localeCompare(a.foundDate));
    }
    return sorted;
  }, [statusAndPeriodItems, locationFilter, searchQuery, sortBy]);

  // Reset pagination & selections when filters change
  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
    setBulkConfirmOpen(false);
  }, [statusFilter, locationFilter, periodFilter, sortBy, searchQuery, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, safePage, pageSize]);

  const selectablePagedIds = useMemo(
    () => pagedItems.filter((i) => i.status === 'stored').map((i) => i.itemId),
    [pagedItems]
  );

  const allSelectableChecked =
    selectablePagedIds.length > 0 &&
    selectablePagedIds.every((id) => selectedIds.includes(id));

  const toggleSelectAllOnPage = () => {
    if (allSelectableChecked) {
      setSelectedIds((prev) =>
        prev.filter((id) => !selectablePagedIds.includes(id))
      );
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...selectablePagedIds]))
      );
    }
  };

  const toggleSelectOne = (itemId: string) => {
    setSelectedIds((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId]
    );
  };

  const handleBulkDispose = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const targetItems = items.filter(
        (i) => selectedIds.includes(i.itemId) && i.status === 'stored'
      );
      let done = 0;
      for (const item of targetItems) {
        const priv = await fetchLostItemPrivate(item.itemId);
        const existingPhoto =
          item.photoDataUrl || priv?.privatePhotoDataUrl || '';
        const nextMemo = [priv?.internalMemo, bulkMemo.trim()]
          .filter(Boolean)
          .join(' / ')
          .slice(0, 400);
        await updateLostItem(item.itemId, {
          title: item.title,
          location: item.location,
          locationDetail: item.locationDetail,
          foundDate: item.foundDate,
          storagePlace: item.storagePlace,
          description: item.description,
          photoDataUrl: existingPhoto,
          hidePhoto: item.hidePhoto,
          isPublic: item.isPublic,
          status: 'disposed',
          returnedDate: '',
          finderName: priv?.finderName || '',
          internalMemo: nextMemo,
          claimerName: '',
          claimerContactHint: '',
          handedOverBy: currentUserName,
          privateExists: Boolean(priv),
        });
        done += 1;
      }
      setSelectedIds([]);
      setBulkConfirmOpen(false);
      showToast('ok', `선택한 ${done}건이 일괄 이관·폐기 처리되었습니다.`);
    } catch {
      showToast('err', '일괄 처리 중 오류가 발생했습니다.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      '습득일',
      '품목명',
      '습득장소',
      '상세위치',
      '보관처',
      '물품특징',
      '상태',
      '반환일',
      '외부공개',
      '사진숨김',
      '보관만료일',
    ];
    const rows = filteredItems.map((item) => [
      item.foundDate,
      item.title,
      item.location,
      item.locationDetail,
      item.storagePlace,
      item.description,
      item.status === 'stored'
        ? '보관중'
        : item.status === 'returned'
        ? '반환완료'
        : '이관·폐기',
      item.returnedDate || '',
      item.isPublic ? '공개' : '비공개',
      item.hidePhoto ? '숨김' : '표시',
      computeExpiryDateIso(item.foundDate, settings.retentionDays),
    ]);
    const csv =
      '\uFEFF' +
      [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `광주시_시민체육센터_분실물대장_${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(getPublicLostFoundUrl());
      setCopiedLink(true);
      showToast('ok', '외부인·회원용 분실물 공개 페이지 주소를 복사했습니다.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showToast('err', '주소 복사에 실패했습니다. QR 안내문 창에서 복사해 주세요.');
    }
  };

  const openSettingsPanel = () => {
    setSPhone(settings.contactPhone);
    setSRetentionDays(String(settings.retentionDays));
    setSRetentionLabel(settings.retentionLabel);
    setSPickupLocation(settings.pickupLocation);
    setSPickupGuide(settings.pickupGuide);
    setSDisposalNotice(settings.disposalNotice);
    setSReturnedVisibleDays(String(settings.returnedVisibleDays));
    setSettingsOpen((prev) => !prev);
  };

  const handleSaveSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditor) return;
    const parsedDays = Math.max(
      1,
      Math.min(365, Math.trunc(Number(sRetentionDays) || 30))
    );
    const parsedVisible = Math.max(
      0,
      Math.min(90, Math.trunc(Number(sReturnedVisibleDays) || 7))
    );
    setSavingSettings(true);
    try {
      await onSaveSettings({
        contactPhone: sPhone.trim() || '031-769-1030',
        retentionDays: parsedDays,
        retentionLabel:
          sRetentionLabel.trim() || formatRetentionLabel(parsedDays),
        pickupLocation: sPickupLocation.trim() || '1층 안내데스크',
        pickupGuide: sPickupGuide.trim(),
        disposalNotice: sDisposalNotice.trim(),
        returnedVisibleDays: parsedVisible,
      });
      setSettingsOpen(false);
      showToast('ok', '분실물 안내 전화번호 및 보관 기간 설정이 저장되었습니다.');
    } catch {
      showToast('err', '설정 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingSettings(false);
    }
  };

  const openCreateForm = () => {
    setEditingItem(null);
    setEditingPrivateExists(false);
    setFTitle('');
    setFLocation(LOST_ITEM_LOCATIONS[0]);
    setFLocationDetail('');
    setFFoundDate(todayIso);
    setFStoragePlace(settings.pickupLocation || '1층 안내데스크');
    setFDescription('');
    setFPhoto('');
    setFHidePhoto(false);
    setFIsPublic(true);
    setFFinderName(currentUserName);
    setFInternalMemo('');
    setFStatus('stored');
    setFReturnedDate('');
    setFClaimerName('');
    setFClaimerContactHint('');
    setFHandedOverBy('');
    setFormOpen(true);
  };

  const openEditForm = (
    item: LostItemRecord,
    priv: LostItemPrivateRecord | null
  ) => {
    setEditingItem(item);
    setEditingPrivateExists(Boolean(priv));
    setFTitle(item.title);
    setFLocation(item.location);
    setFLocationDetail(item.locationDetail);
    setFFoundDate(item.foundDate);
    setFStoragePlace(item.storagePlace);
    setFDescription(item.description);
    setFPhoto(item.photoDataUrl || priv?.privatePhotoDataUrl || '');
    setFHidePhoto(item.hidePhoto);
    setFIsPublic(item.isPublic);
    setFFinderName(priv?.finderName || currentUserName);
    setFInternalMemo(priv?.internalMemo || '');
    setFStatus(item.status);
    setFReturnedDate(item.returnedDate || '');
    setFClaimerName(priv?.claimerName || '');
    setFClaimerContactHint(priv?.claimerContactHint || '');
    setFHandedOverBy(priv?.handedOverBy || '');
    setDetailItem(null);
    setFormOpen(true);
  };

  const handlePhotoSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFileToDataUrl(files[0]);
      setFPhoto(compressed);
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : '사진 처리에 실패했습니다.'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fTitle.trim()) {
      showToast('err', '분실물 품목명을 입력해 주세요.');
      return;
    }
    setSavingForm(true);
    try {
      if (editingItem) {
        await updateLostItem(editingItem.itemId, {
          title: fTitle.trim(),
          location: fLocation,
          locationDetail: fLocationDetail.trim(),
          foundDate: fFoundDate,
          storagePlace: fStoragePlace.trim() || '1층 안내데스크',
          description: fDescription.trim(),
          photoDataUrl: fPhoto,
          hidePhoto: fHidePhoto,
          isPublic: fIsPublic,
          status: fStatus,
          returnedDate: fStatus === 'returned' ? fReturnedDate || todayIso : '',
          finderName: fFinderName.trim(),
          internalMemo: fInternalMemo.trim(),
          claimerName: fClaimerName.trim(),
          claimerContactHint: fClaimerContactHint.trim(),
          handedOverBy: fHandedOverBy.trim(),
          privateExists: editingPrivateExists,
        });
        showToast('ok', '분실물 정보가 수정되었습니다.');
      } else {
        await createLostItem({
          title: fTitle.trim(),
          location: fLocation,
          locationDetail: fLocationDetail.trim(),
          foundDate: fFoundDate,
          storagePlace: fStoragePlace.trim() || '1층 안내데스크',
          description: fDescription.trim(),
          photoDataUrl: fPhoto,
          hidePhoto: fHidePhoto,
          isPublic: fIsPublic,
          finderName: fFinderName.trim() || currentUserName,
          internalMemo: fInternalMemo.trim(),
        });
        showToast('ok', '분실물이 등록되었습니다.');
      }
      setFormOpen(false);
      setEditingItem(null);
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSavingForm(false);
    }
  };

  const openDetailModal = async (
    item: LostItemRecord,
    initialMode: 'none' | 'return' | 'dispose' = 'none'
  ) => {
    setDetailItem(item);
    setDetailPrivate(null);
    setHandoverMode(initialMode);
    setConfirmDeleteId(null);
    setDetailLoading(true);
    try {
      const priv = await fetchLostItemPrivate(item.itemId);
      setDetailPrivate(priv);
      setClaimerName(priv?.claimerName || '');
      setClaimerContactHint(priv?.claimerContactHint || '');
      setHandoverMemo(priv?.internalMemo || '');
      setReturnedDate(item.returnedDate || todayIso);
    } catch {
      setDetailPrivate(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmHandover = async (nextStatus: LostItemStatus) => {
    if (!detailItem) return;
    if (nextStatus === 'returned' && !claimerName.trim()) {
      showToast('err', '수령인 성명을 입력해 주세요.');
      return;
    }
    setHandoverBusy(true);
    try {
      const existingPhoto =
        detailItem.photoDataUrl || detailPrivate?.privatePhotoDataUrl || '';
      await updateLostItem(detailItem.itemId, {
        title: detailItem.title,
        location: detailItem.location,
        locationDetail: detailItem.locationDetail,
        foundDate: detailItem.foundDate,
        storagePlace: detailItem.storagePlace,
        description: detailItem.description,
        photoDataUrl: existingPhoto,
        hidePhoto: detailItem.hidePhoto,
        isPublic: detailItem.isPublic,
        status: nextStatus,
        returnedDate: nextStatus === 'returned' ? returnedDate || todayIso : '',
        finderName: detailPrivate?.finderName || '',
        internalMemo: handoverMemo.trim(),
        claimerName: nextStatus === 'returned' ? claimerName.trim() : '',
        claimerContactHint:
          nextStatus === 'returned' ? claimerContactHint.trim() : '',
        handedOverBy: nextStatus === 'stored' ? '' : currentUserName,
        privateExists: Boolean(detailPrivate),
      });
      setDetailItem(null);
      setHandoverMode('none');
      showToast(
        'ok',
        nextStatus === 'returned'
          ? '반환 완료 처리되었습니다.'
          : nextStatus === 'disposed'
          ? '이관·폐기 처리되었습니다.'
          : '보관중 상태로 복원되었습니다.'
      );
    } catch {
      showToast('err', '상태 변경 저장에 실패했습니다.');
    } finally {
      setHandoverBusy(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!isEditor) return;
    try {
      await deleteLostItem(itemId);
      setDetailItem(null);
      setConfirmDeleteId(null);
      showToast('ok', '분실물 기록이 삭제되었습니다.');
    } catch {
      showToast('err', '삭제 중 오류가 발생했습니다.');
    }
  };

  return (
    <div className="space-y-4">
      <div className={qrModalOpen ? 'space-y-4 print:hidden' : 'space-y-4'}>
        {/* Top Overview & Action Toolbar */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                분실물 관리 · 외부 공개 연동
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                문의{' '}
                <span className="font-semibold text-slate-700 tabular-nums">
                  {settings.contactPhone}
                </span>{' '}
                · 보관 기간{' '}
                <span className="font-semibold text-slate-700">
                  {settings.retentionLabel}
                </span>{' '}
                · 대량 물품 빠른 검색·일괄 정리 지원
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                분실물 등록
              </button>
              <button
                type="button"
                onClick={() => void handleCopyPublicLink()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    복사됨
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    공개 링크
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5" />
                QR 인쇄
              </button>
              <button
                type="button"
                onClick={() => setPublicPreviewOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                외부 미리보기
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredItems.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                대장 CSV
              </button>
              {isEditor && (
                <button
                  type="button"
                  onClick={openSettingsPanel}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    settingsOpen
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  보관기간 설정
                </button>
              )}
            </div>
          </div>

          {/* Compact Inline Status Summary Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              {
                id: 'stored' as const,
                label: '현재 보관중',
                count: counts.stored,
                activeClass: 'border-blue-600 bg-blue-50/50',
                numClass: 'text-slate-900',
              },
              {
                id: 'expiring' as const,
                label: '만료 임박·경과 (7일↓)',
                count: counts.expiring,
                activeClass: 'border-amber-600 bg-amber-50/50',
                numClass:
                  counts.expiring > 0 ? 'text-amber-700' : 'text-slate-900',
              },
              {
                id: 'returned' as const,
                label: '반환 완료',
                count: counts.returned,
                activeClass: 'border-emerald-600 bg-emerald-50/50',
                numClass: 'text-emerald-700',
              },
              {
                id: 'disposed' as const,
                label: '이관 · 폐기',
                count: counts.disposed,
                activeClass: 'border-slate-700 bg-slate-100',
                numClass: 'text-slate-700',
              },
            ].map((kpi) => (
              <button
                key={kpi.id}
                type="button"
                onClick={() => setStatusFilter(kpi.id)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border transition-colors ${
                  statusFilter === kpi.id
                    ? kpi.activeClass
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                }`}
              >
                <span className="text-xs font-semibold text-slate-600 truncate">
                  {kpi.label}
                </span>
                <span
                  className={`text-base font-extrabold tabular-nums ml-2 shrink-0 ${kpi.numClass}`}
                >
                  {kpi.count}
                  <span className="text-[11px] font-medium text-slate-400 ml-0.5">
                    건
                  </span>
                </span>
              </button>
            ))}
          </div>

          {/* Admin Retention & Contact Settings Panel */}
          {isEditor && settingsOpen && (
            <form
              onSubmit={(e) => void handleSaveSettingsSubmit(e)}
              className="border-t border-slate-200 pt-4 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  분실물 보관 기간 · 외부 안내 문구 설정 (관리자 전용)
                </h3>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    안내데스크 문의 전화번호
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={sPhone}
                    onChange={(e) => setSPhone(e.target.value)}
                    placeholder="031-769-1030"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    보관 기간 (일수 직접 지정)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={sRetentionDays}
                      onChange={(e) => {
                        setSRetentionDays(e.target.value);
                        const num = Number(e.target.value);
                        if (Number.isFinite(num) && num >= 1 && num <= 365) {
                          setSRetentionLabel(formatRetentionLabel(num));
                        }
                      }}
                      className="w-20 px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                    <span className="text-xs text-slate-600 shrink-0">일</span>
                    <input
                      type="text"
                      maxLength={40}
                      value={sRetentionLabel}
                      onChange={(e) => setSRetentionLabel(e.target.value)}
                      placeholder="1개월 (30일)"
                      className="flex-1 px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {RETENTION_PRESETS.map((p) => (
                      <button
                        key={p.days}
                        type="button"
                        onClick={() => {
                          setSRetentionDays(String(p.days));
                          setSRetentionLabel(p.label);
                        }}
                        className="px-2 py-0.5 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    기본 보관처 & 반환 후 공개 일수
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={60}
                      value={sPickupLocation}
                      onChange={(e) => setSPickupLocation(e.target.value)}
                      placeholder="1층 안내데스크"
                      className="flex-1 px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                    <input
                      type="number"
                      min={0}
                      max={90}
                      title="반환 완료 물품 외부 공개 유지 일수"
                      value={sReturnedVisibleDays}
                      onChange={(e) => setSReturnedVisibleDays(e.target.value)}
                      className="w-16 px-2 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">
                      일 공개
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    수령 안내 문구
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={sPickupGuide}
                    onChange={(e) => setSPickupGuide(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    보관 기간 경과 시 안내 문구
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={sDisposalNotice}
                    onChange={(e) => setSDisposalNotice(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                >
                  {savingSettings ? '저장 중...' : '설정 저장'}
                </button>
              </div>
            </form>
          )}

          {/* High-Volume Search + Period + Status + View Toggle Bar */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="flex flex-col lg:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="품목명, 습득일(예: 11-30), 장소, 특징으로 빠르게 검색..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Period / Month Filter */}
                <select
                  value={periodFilter}
                  onChange={(e) => setPeriodFilter(e.target.value)}
                  aria-label="기간 필터"
                  className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-600"
                >
                  <option value="all">전체 기간</option>
                  <option value="7d">최근 7일</option>
                  <option value="30d">최근 30일</option>
                  {availableMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {ym.replace('-', '년 ')}월
                    </option>
                  ))}
                </select>

                {/* Status Filter */}
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as
                        | 'stored'
                        | 'expiring'
                        | 'returned'
                        | 'disposed'
                        | 'all'
                    )
                  }
                  aria-label="상태 필터"
                  className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-600"
                >
                  <option value="stored">보관중 ({counts.stored})</option>
                  <option value="expiring">
                    만료 임박·경과 ({counts.expiring})
                  </option>
                  <option value="returned">반환 완료 ({counts.returned})</option>
                  <option value="disposed">이관·폐기 ({counts.disposed})</option>
                  <option value="all">전체 상태 ({counts.total})</option>
                </select>

                {/* Sort Order */}
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'newest' | 'oldest' | 'title')
                  }
                  aria-label="정렬 기준"
                  className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-600"
                >
                  <option value="newest">최신 습득순</option>
                  <option value="oldest">오래된 순 (만료임박)</option>
                  <option value="title">품목명 가나다순</option>
                </select>

                {/* Page Size */}
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  aria-label="표시 건수"
                  className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 tabular-nums"
                >
                  <option value={20}>20건씩</option>
                  <option value={50}>50건씩</option>
                  <option value={100}>100건씩</option>
                </select>

                {/* Compact List vs Compact Grid Switch */}
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    title="목록형 (대량 관리 추천)"
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      viewMode === 'list'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    목록형
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    title="사진 격자형"
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      viewMode === 'grid'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    사진형
                  </button>
                </div>
              </div>
            </div>

            {/* Location Filter with Live Item Counts */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setLocationFilter('전체')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap tabular-nums ${
                  locationFilter === '전체'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                전체 {statusAndPeriodItems.length}
              </button>
              {LOST_ITEM_LOCATIONS.map((loc) => {
                const cnt = locationCounts[loc] ?? 0;
                const active = locationFilter === loc;
                return (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setLocationFilter(loc)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap tabular-nums ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : cnt > 0
                        ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        : 'bg-slate-50/70 text-slate-400 border-slate-200/70 hover:text-slate-600'
                    }`}
                  >
                    {loc}
                    {cnt > 0 ? ` ${cnt}` : ''}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {feedback && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Bulk Action Bar when rows are selected */}
        {selectedIds.length > 0 && (
          <div className="bg-slate-900 text-white rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
            <div className="font-semibold tabular-nums">
              보관중 물품 <strong>{selectedIds.length}건</strong> 선택됨
            </div>
            {bulkConfirmOpen ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  maxLength={200}
                  value={bulkMemo}
                  onChange={(e) => setBulkMemo(e.target.value)}
                  placeholder="이관·폐기 사유 입력"
                  className="px-2.5 py-1.5 text-xs text-slate-900 bg-white rounded-md w-52"
                />
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkDispose()}
                  className="px-3 py-1.5 font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-md disabled:opacity-50"
                >
                  {bulkBusy ? '처리 중...' : '일괄 이관·폐기 확정'}
                </button>
                <button
                  type="button"
                  onClick={() => setBulkConfirmOpen(false)}
                  className="px-2.5 py-1.5 text-slate-300 hover:text-white"
                >
                  취소
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkConfirmOpen(true)}
                  className="px-3 py-1.5 font-semibold bg-white text-slate-900 hover:bg-slate-100 rounded-md whitespace-nowrap"
                >
                  선택 항목 일괄 이관·폐기
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2.5 py-1.5 text-slate-300 hover:text-white whitespace-nowrap"
                >
                  선택 해제
                </button>
              </div>
            )}
          </div>
        )}

        {/* Results Container */}
        {filteredItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              해당 조건의 분실물이 없습니다.
            </p>
            <div className="flex items-center justify-center gap-2">
              {(locationFilter !== '전체' ||
                periodFilter !== 'all' ||
                searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setLocationFilter('전체');
                    setPeriodFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  필터 초기화
                </button>
              )}
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                새 분실물 등록
              </button>
            </div>
          </div>
        ) : viewMode === 'list' ? (
          /* High-Density Compact Table (Desktop) + Compact Horizontal Rows (Mobile) */
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                    <th className="py-2.5 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        checked={allSelectableChecked}
                        disabled={selectablePagedIds.length === 0}
                        onChange={toggleSelectAllOnPage}
                        aria-label="현재 페이지 보관중 항목 전체 선택"
                        className="rounded border-slate-300 text-blue-600"
                      />
                    </th>
                    <th className="py-2.5 px-2 w-14">사진</th>
                    <th className="py-2.5 px-3 w-28">습득일</th>
                    <th className="py-2.5 px-3">품목명 · 특징</th>
                    <th className="py-2.5 px-3 w-44">습득 장소</th>
                    <th className="py-2.5 px-3 w-32">상태 · 공개</th>
                    <th className="py-2.5 px-3 w-28 text-right">보관 만료</th>
                    <th className="py-2.5 pl-2 pr-4 w-36 text-right">처리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {pagedItems.map((item) => {
                    const expiryDate = computeExpiryDateIso(
                      item.foundDate,
                      settings.retentionDays
                    );
                    const daysLeft = expiryDate
                      ? computeDaysBetweenIso(todayIso, expiryDate)
                      : null;
                    const checked = selectedIds.includes(item.itemId);

                    return (
                      <tr
                        key={item.itemId}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          checked ? 'bg-blue-50/40' : ''
                        }`}
                      >
                        <td className="py-2.5 pl-4 pr-2">
                          {item.status === 'stored' ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectOne(item.itemId)}
                              aria-label={`${item.title} 선택`}
                              className="rounded border-slate-300 text-blue-600"
                            />
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>

                        <td className="py-2 px-2">
                          {item.hidePhoto ? (
                            <button
                              type="button"
                              onClick={() => void openDetailModal(item)}
                              title="귀중품 사진 숨김 (클릭하여 직원 전용 확인)"
                              className="w-11 h-11 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700"
                            >
                              <ShieldCheck className="w-4 h-4" />
                            </button>
                          ) : item.photoDataUrl ? (
                            <button
                              type="button"
                              onClick={() => setLightboxItem(item)}
                              title="클릭하여 사진 확대"
                              className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 block hover:opacity-90"
                            >
                              <img
                                src={item.photoDataUrl}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
                              <Package className="w-4 h-4" />
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {item.foundDate}
                        </td>

                        <td className="py-2.5 px-3 max-w-xs">
                          <button
                            type="button"
                            onClick={() => void openDetailModal(item)}
                            className="text-left group block w-full"
                          >
                            <div className="font-bold text-slate-900 group-hover:text-blue-700 truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {item.description || `보관처: ${item.storagePlace}`}
                            </div>
                          </button>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800 truncate">
                            {item.location}
                          </div>
                          {item.locationDetail && (
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.locationDetail}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div
                            className={`font-bold ${
                              item.status === 'stored'
                                ? 'text-blue-700'
                                : item.status === 'returned'
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {item.status === 'stored'
                              ? '보관중'
                              : item.status === 'returned'
                              ? '반환 완료'
                              : '이관·폐기'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {item.isPublic
                              ? item.hidePhoto
                                ? '공개(사진숨김)'
                                : '외부 공개'
                              : '내부 비공개'}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                          {item.status === 'stored' && daysLeft !== null ? (
                            <span
                              className={`font-bold ${
                                daysLeft < 0
                                  ? 'text-rose-600'
                                  : daysLeft <= 7
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {daysLeft < 0
                                ? `경과 +${Math.abs(daysLeft)}일`
                                : `D-${daysLeft}`}
                            </span>
                          ) : item.status === 'returned' ? (
                            <span className="text-emerald-700 font-medium">
                              {item.returnedDate || '반환됨'}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {item.status === 'stored' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void openDetailModal(item, 'return')
                                }
                                className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                              >
                                반환
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void openDetailModal(item)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md"
                            >
                              상세
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Horizontal Rows */}
            <div className="md:hidden divide-y divide-slate-100">
              {pagedItems.map((item) => {
                const expiryDate = computeExpiryDateIso(
                  item.foundDate,
                  settings.retentionDays
                );
                const daysLeft = expiryDate
                  ? computeDaysBetweenIso(todayIso, expiryDate)
                  : null;
                const checked = selectedIds.includes(item.itemId);

                return (
                  <div
                    key={item.itemId}
                    className={`p-3 flex items-center gap-3 ${
                      checked ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    {item.status === 'stored' && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectOne(item.itemId)}
                        className="rounded border-slate-300 text-blue-600 shrink-0"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        !item.hidePhoto && item.photoDataUrl
                          ? setLightboxItem(item)
                          : void openDetailModal(item)
                      }
                      className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0"
                    >
                      {item.hidePhoto ? (
                        <ShieldCheck className="w-5 h-5 text-blue-700" />
                      ) : item.photoDataUrl ? (
                        <img
                          src={item.photoDataUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-slate-400" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void openDetailModal(item)}
                      className="flex-1 min-w-0 text-left space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`font-bold ${
                            item.status === 'stored'
                              ? 'text-blue-700'
                              : item.status === 'returned'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {item.status === 'stored'
                            ? '보관중'
                            : item.status === 'returned'
                            ? '반환 완료'
                            : '이관·폐기'}
                          {!item.isPublic ? ' · 비공개' : ''}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {item.foundDate}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {item.title}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate">
                          {item.location}
                          {item.locationDetail ? ` (${item.locationDetail})` : ''}
                        </span>
                        {item.status === 'stored' && daysLeft !== null && (
                          <span
                            className={`tabular-nums shrink-0 font-semibold ${
                              daysLeft < 0
                                ? 'text-rose-600'
                                : daysLeft <= 7
                                ? 'text-amber-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {daysLeft < 0
                              ? `+${Math.abs(daysLeft)}일`
                              : `D-${daysLeft}`}
                          </span>
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          /* Compact 4~5 Column Photo Grid */
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {pagedItems.map((item) => {
              const expiryDate = computeExpiryDateIso(
                item.foundDate,
                settings.retentionDays
              );
              const daysLeft = expiryDate
                ? computeDaysBetweenIso(todayIso, expiryDate)
                : null;

              return (
                <div
                  key={item.itemId}
                  onClick={() => void openDetailModal(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void openDetailModal(item);
                    }
                  }}
                  className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col text-left cursor-pointer transition-colors"
                >
                  <div className="h-28 bg-slate-100 flex items-center justify-center overflow-hidden">
                    {item.hidePhoto ? (
                      <div className="p-2 text-center space-y-1">
                        <ShieldCheck className="w-6 h-6 text-blue-700 mx-auto" />
                        <div className="text-[11px] font-bold text-slate-700">
                          귀중품 사진 숨김
                        </div>
                      </div>
                    ) : item.photoDataUrl ? (
                      <img
                        src={item.photoDataUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="w-6 h-6 text-slate-300" />
                    )}
                  </div>

                  <div className="p-2.5 flex-1 flex flex-col justify-between space-y-1.5">
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <span
                          className={`font-bold ${
                            item.status === 'stored'
                              ? 'text-blue-700'
                              : item.status === 'returned'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {item.status === 'stored'
                            ? '보관중'
                            : item.status === 'returned'
                            ? '반환완료'
                            : '이관·폐기'}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {item.foundDate.slice(5)}
                        </span>
                      </div>
                      <h3 className="text-xs font-bold text-slate-900 truncate">
                        {item.title}
                      </h3>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{item.location}</span>
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                      <span>{item.isPublic ? '공개' : '비공개'}</span>
                      {item.status === 'stored' && daysLeft !== null && (
                        <span
                          className={
                            daysLeft < 0
                              ? 'font-bold text-rose-600'
                              : daysLeft <= 7
                              ? 'font-bold text-amber-700'
                              : ''
                          }
                        >
                          {daysLeft < 0
                            ? `경과 +${Math.abs(daysLeft)}일`
                            : `D-${daysLeft}`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Bar */}
        {filteredItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
            <span className="tabular-nums">
              총 <strong className="text-slate-900">{filteredItems.length}건</strong> 중{' '}
              {(safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredItems.length)}건 표시
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  이전
                </button>
                <span className="px-2 font-bold tabular-nums text-slate-900">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                >
                  다음
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Create / Edit Modal */}
        {formOpen && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
            onClick={() => setFormOpen(false)}
          >
            <form
              onSubmit={(e) => void handleSubmitForm(e)}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl"
            >
              <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingItem ? '분실물 정보 수정' : '새 분실물 등록'}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-3 border-b border-slate-100">
                  <div className="w-24 h-24 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0 relative">
                    {fPhoto ? (
                      <>
                        <img
                          src={fPhoto}
                          alt="분실물 사진 미리보기"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setFPhoto('')}
                          className="absolute top-1 right-1 p-1 bg-slate-900/75 text-white rounded-full"
                          aria-label="사진 삭제"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </>
                    ) : (
                      <Camera className="w-6 h-6 text-slate-300" />
                    )}
                  </div>
                  <div className="space-y-2 flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      물품 사진 촬영 / 첨부 (자동 용량 압축)
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      지갑·신분증·카드·휴대폰 등은 아래 <strong>사진 숨김</strong>을 체크하면 직원 화면에서만 확인 가능하고 외부 공개 페이지에는 사진이 노출되지 않습니다.
                    </p>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
                      <Camera className="w-3.5 h-3.5" />
                      {uploadingPhoto ? '사진 압축 중...' : '사진 선택 / 촬영'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingPhoto}
                        onChange={(e) => {
                          void handlePhotoSelect(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      품목명 <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={fTitle}
                      onChange={(e) => setFTitle(e.target.value)}
                      placeholder="예: 검정색 스탠리 텀블러, 요넥스 배드민턴 라켓"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      습득일 <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={fFoundDate}
                      onChange={(e) => setFFoundDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    습득 장소 선택 <span className="text-rose-600">*</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {LOST_ITEM_LOCATIONS.map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setFLocation(loc)}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          fLocation === loc
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      상세 위치 (선택)
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={fLocationDetail}
                      onChange={(e) => setFLocationDetail(e.target.value)}
                      placeholder="예: 3번 코트 벤치, 12번 사물함 앞"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      보관 위치
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={fStoragePlace}
                      onChange={(e) => setFStoragePlace(e.target.value)}
                      placeholder="1층 안내데스크"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    외부 공개용 물품 특징 (색상·브랜드 등, 개인정보 제외)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={fDescription}
                    onChange={(e) => setFDescription(e.target.value)}
                    placeholder="예: 네이비 색상, 손잡이에 흰색 테이프 감겨 있음"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fHidePhoto}
                      onChange={(e) => setFHidePhoto(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-slate-900">
                        귀중품 · 개인정보 포함 (외부 화면 사진 숨김)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        지갑, 신분증, 신용카드, 휴대폰 등은 체크하세요. 외부 공개 페이지에는 사진 없이 보호 안내만 표시됩니다.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer pt-2 border-t border-slate-200/80">
                    <input
                      type="checkbox"
                      checked={fIsPublic}
                      onChange={(e) => setFIsPublic(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-slate-900">
                        외부인 · 회원 공개 페이지에 게시
                      </div>
                      <div className="text-[11px] text-slate-500">
                        체크 해제 시 직원 포털 내부에서만 관리됩니다.
                      </div>
                    </div>
                  </label>
                </div>

                <div className="border-t border-slate-200 pt-3.5 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                    직원 전용 비공개 기록 (외부 공개 페이지에 절대 표시되지 않음)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        습득·등록 직원
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={fFinderName}
                        onChange={(e) => setFFinderName(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        내부 메모 (보관 서랍 번호, 특이사항 등)
                      </label>
                      <input
                        type="text"
                        maxLength={400}
                        value={fInternalMemo}
                        onChange={(e) => setFInternalMemo(e.target.value)}
                        placeholder="예: 안내데스크 2번 서랍 귀중품함 보관"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={savingForm || uploadingPhoto}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                >
                  {savingForm
                    ? '저장 중...'
                    : editingItem
                    ? '수정 저장'
                    : '등록하기'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Detail & Handover Modal */}
        {detailItem && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
            onClick={() => setDetailItem(null)}
          >
            <div
              className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {detailItem.title}
                  </h3>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    습득일 {detailItem.foundDate} · {detailItem.location}
                    {detailItem.locationDetail
                      ? ` (${detailItem.locationDetail})`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="p-1 text-slate-400 hover:text-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {(() => {
                  const staffVisiblePhoto =
                    detailItem.photoDataUrl ||
                    detailPrivate?.privatePhotoDataUrl ||
                    '';
                  if (!staffVisiblePhoto) return null;
                  return (
                    <div className="space-y-1.5">
                      {detailItem.hidePhoto && (
                        <div className="text-[11px] font-semibold text-blue-700 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          직원 전용 확인 사진 (외부 공개 페이지에서는 숨김 처리됨)
                        </div>
                      )}
                      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 max-h-64 flex items-center justify-center">
                        <img
                          src={staffVisiblePhoto}
                          alt={detailItem.title}
                          referrerPolicy="no-referrer"
                          className="w-full max-h-64 object-contain"
                        />
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  <div>
                    <span className="text-slate-500">상태</span>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {detailItem.status === 'stored'
                        ? '보관중'
                        : detailItem.status === 'returned'
                        ? `반환 완료 (${detailItem.returnedDate || '-'})`
                        : '이관 · 폐기'}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">보관 위치</span>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {detailItem.storagePlace}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">보관 만료 예정일</span>
                    <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                      {computeExpiryDateIso(
                        detailItem.foundDate,
                        settings.retentionDays
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">외부 공개 설정</span>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {detailItem.isPublic
                        ? detailItem.hidePhoto
                          ? '공개 (사진 숨김)'
                          : '공개 (사진 포함)'
                        : '내부 비공개'}
                    </div>
                  </div>
                  {detailItem.description && (
                    <div className="col-span-2 pt-2 border-t border-slate-200/80">
                      <span className="text-slate-500">공개 특징 설명</span>
                      <div className="text-slate-800 mt-0.5">
                        {detailItem.description}
                      </div>
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                    직원 전용 내부 기록
                  </div>
                  {detailLoading ? (
                    <p className="text-slate-400">불러오는 중...</p>
                  ) : (
                    <div className="space-y-1.5 text-slate-700">
                      <div>
                        <span className="text-slate-500">습득·등록 직원: </span>
                        <span className="font-semibold">
                          {detailPrivate?.finderName || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">내부 메모: </span>
                        <span>{detailPrivate?.internalMemo || '-'}</span>
                      </div>
                      {detailItem.status === 'returned' && (
                        <div className="pt-2 mt-2 border-t border-slate-100 space-y-1">
                          <div>
                            <span className="text-slate-500">수령인: </span>
                            <span className="font-bold text-emerald-800">
                              {detailPrivate?.claimerName || '-'}
                              {detailPrivate?.claimerContactHint
                                ? ` (연락처 뒷자리: ${detailPrivate.claimerContactHint})`
                                : ''}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">반환 처리 직원: </span>
                            <span className="font-semibold">
                              {detailPrivate?.handedOverBy || '-'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {handoverMode === 'return' && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-3">
                    <div className="text-xs font-bold text-emerald-900">
                      반환 완료 기록 입력 (외부 공개되지 않음)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          반환일
                        </label>
                        <input
                          type="date"
                          value={returnedDate}
                          onChange={(e) => setReturnedDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          수령인 성명 *
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          value={claimerName}
                          onChange={(e) => setClaimerName(e.target.value)}
                          placeholder="예: 홍길동"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          연락처 뒷 4자리
                        </label>
                        <input
                          type="text"
                          maxLength={20}
                          value={claimerContactHint}
                          onChange={(e) =>
                            setClaimerContactHint(e.target.value)
                          }
                          placeholder="예: 1234"
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        비고 / 내부 메모
                      </label>
                      <input
                        type="text"
                        maxLength={400}
                        value={handoverMemo}
                        onChange={(e) => setHandoverMemo(e.target.value)}
                        placeholder="신분증 확인 후 반환"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setHandoverMode('none')}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        disabled={handoverBusy}
                        onClick={() => void handleConfirmHandover('returned')}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                      >
                        {handoverBusy ? '처리 중...' : '반환 완료 저장'}
                      </button>
                    </div>
                  </div>
                )}

                {handoverMode === 'dispose' && (
                  <div className="bg-slate-100 border border-slate-300 rounded-xl p-4 space-y-3">
                    <div className="text-xs font-bold text-slate-900">
                      이관 · 폐기 처리 확인
                    </div>
                    <p className="text-[11px] text-slate-600">
                      처리 시 외부 공개 페이지에서 즉시 제외되며, 이관·폐기 내역으로 보관됩니다.
                    </p>
                    <input
                      type="text"
                      maxLength={400}
                      value={handoverMemo}
                      onChange={(e) => setHandoverMemo(e.target.value)}
                      placeholder="예: 보관 1개월 경과 자체 폐기 / 관할 파출소 이관"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setHandoverMode('none')}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        disabled={handoverBusy}
                        onClick={() => void handleConfirmHandover('disposed')}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                      >
                        {handoverBusy ? '처리 중...' : '이관·폐기 확정'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {detailItem.status === 'stored' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setHandoverMode('return')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        반환 완료
                      </button>
                      <button
                        type="button"
                        onClick={() => setHandoverMode('dispose')}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        이관·폐기
                      </button>
                    </>
                  )}
                  {detailItem.status !== 'stored' &&
                    (detailItem.status !== 'disposed' || isEditor) && (
                      <button
                        type="button"
                        disabled={handoverBusy}
                        onClick={() => void handleConfirmHandover('stored')}
                        className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                      >
                        보관중으로 되돌리기
                      </button>
                    )}
                </div>

                <div className="flex items-center gap-2">
                  {(detailItem.status !== 'disposed' || isEditor) && (
                    <button
                      type="button"
                      onClick={() => openEditForm(detailItem, detailPrivate)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      수정
                    </button>
                  )}

                  {isEditor &&
                    (confirmDeleteId === detailItem.itemId ? (
                      <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteItem(detailItem.itemId)
                          }
                          className="font-bold text-rose-700 hover:underline"
                        >
                          삭제 확정
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-slate-600"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(detailItem.itemId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        삭제
                      </button>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Quick Photo Lightbox */}
        {lightboxItem && lightboxItem.photoDataUrl && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
            onClick={() => setLightboxItem(null)}
          >
            <div
              className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {lightboxItem.title}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {lightboxItem.foundDate} · {lightboxItem.location}
                    {lightboxItem.locationDetail
                      ? ` (${lightboxItem.locationDetail})`
                      : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const target = lightboxItem;
                      setLightboxItem(null);
                      void openDetailModal(target);
                    }}
                    className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                  >
                    상세 · 처리
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxItem(null)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                    aria-label="사진 닫기"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-hidden p-2">
                <img
                  src={lightboxItem.photoDataUrl}
                  alt={lightboxItem.title}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[72vh] rounded-lg object-contain"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* QR Code Printable Poster Modal */}
      {qrModalOpen && (
        <LostFoundQrPosterModal
          settings={settings}
          onClose={() => setQrModalOpen(false)}
        />
      )}

      {/* In-App External Public Preview Modal */}
      {publicPreviewOpen && (
        <div className="fixed inset-0 z-50 bg-white overflow-y-auto">
          <PublicLostFoundView
            previewMode
            previewItems={items}
            previewSettings={settings}
            onClosePreview={() => setPublicPreviewOpen(false)}
          />
        </div>
      )}
    </div>
  );
};
