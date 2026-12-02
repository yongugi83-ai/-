import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  MapPin,
  Package,
  Phone,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { LostFoundSettingsPayload, LostItemRecord } from '../types/portal';
import { subscribePortalModule } from '../services/portalSync';
import {
  DEFAULT_LOST_FOUND_SETTINGS,
  LOST_FOUND_LEGAL_WARNING,
  LOST_ITEM_LOCATIONS,
  computeDaysBetweenIso,
  computeExpiryDateIso,
  normalizeLostFoundSettings,
  subscribeLostItems,
} from '../services/communityLostSync';

interface PublicLostFoundViewProps {
  /** Optional preview mode inside staff portal (skips extra subscriptions) */
  previewMode?: boolean;
  previewItems?: LostItemRecord[];
  previewSettings?: LostFoundSettingsPayload;
  onClosePreview?: () => void;
}

const PUBLIC_PAGE_SIZE = 24;

function getTodayIsoKst(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export const PublicLostFoundView: React.FC<PublicLostFoundViewProps> = ({
  previewMode = false,
  previewItems,
  previewSettings,
  onClosePreview,
}) => {
  const [liveItems, setLiveItems] = useState<LostItemRecord[]>([]);
  const [liveSettings, setLiveSettings] = useState<LostFoundSettingsPayload>(
    DEFAULT_LOST_FOUND_SETTINGS
  );
  const [loading, setLoading] = useState(!previewMode);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [selectedLocation, setSelectedLocation] = useState<string>('전체');
  const [periodFilter, setPeriodFilter] = useState<'all' | '3d' | '7d' | '30d'>(
    'all'
  );
  const [statusFilter, setStatusFilter] = useState<'stored' | 'all'>('stored');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [lightboxItem, setLightboxItem] = useState<LostItemRecord | null>(null);

  const todayIso = useMemo(() => getTodayIsoKst(), []);

  useEffect(() => {
    if (previewMode) return;
    setLoading(true);
    const unsubSettings = subscribePortalModule<LostFoundSettingsPayload>(
      'lost_found_settings',
      (payload) => {
        setLiveSettings(normalizeLostFoundSettings(payload));
      }
    );
    const unsubItems = subscribeLostItems((items) => {
      setLiveItems(items);
      setLoading(false);
    });
    return () => {
      unsubSettings();
      unsubItems();
    };
  }, [previewMode]);

  const settings = previewMode
    ? normalizeLostFoundSettings(previewSettings)
    : liveSettings;
  const sourceItems = previewMode ? (previewItems ?? []) : liveItems;

  // Strictly expose ONLY public items (stored, or returned within configured visibility days)
  const publicItems = useMemo(() => {
    return sourceItems.filter((item) => {
      if (!item.isPublic) return false;
      if (item.status === 'stored') return true;
      if (item.status === 'returned') {
        if (settings.returnedVisibleDays <= 0) return false;
        const refDate = item.returnedDate || item.foundDate;
        const diff = computeDaysBetweenIso(refDate, todayIso);
        return diff <= settings.returnedVisibleDays;
      }
      return false;
    });
  }, [sourceItems, settings.returnedVisibleDays, todayIso]);

  const storedCount = useMemo(
    () => publicItems.filter((i) => i.status === 'stored').length,
    [publicItems]
  );

  const statusAndPeriodItems = useMemo(() => {
    return publicItems.filter((item) => {
      if (statusFilter === 'stored' && item.status !== 'stored') return false;
      if (periodFilter !== 'all') {
        const diff = computeDaysBetweenIso(item.foundDate, todayIso);
        if (periodFilter === '3d' && diff > 3) return false;
        if (periodFilter === '7d' && diff > 7) return false;
        if (periodFilter === '30d' && diff > 30) return false;
      }
      return true;
    });
  }, [publicItems, statusFilter, periodFilter, todayIso]);

  const locationCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of statusAndPeriodItems) {
      map[item.location] = (map[item.location] ?? 0) + 1;
    }
    return map;
  }, [statusAndPeriodItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return statusAndPeriodItems.filter((item) => {
      if (selectedLocation !== '전체' && item.location !== selectedLocation) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.locationDetail.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.foundDate.includes(q)
      );
    });
  }, [statusAndPeriodItems, selectedLocation, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedLocation, periodFilter, statusFilter, searchQuery]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredItems.length / PUBLIC_PAGE_SIZE)
  );
  const safePage = Math.min(currentPage, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * PUBLIC_PAGE_SIZE;
    return filteredItems.slice(start, start + PUBLIC_PAGE_SIZE);
  }, [filteredItems, safePage]);

  const telHref = `tel:${settings.contactPhone.replace(/[^0-9+]/g, '')}`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Preview Banner when opened from inside staff portal */}
      {previewMode && onClosePreview && (
        <div className="sticky top-0 z-40 bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold">
            외부인·회원 공개 화면 미리보기 (실제 QR코드 스캔 시 보이는 화면입니다)
          </span>
          <button
            type="button"
            onClick={onClosePreview}
            className="inline-flex items-center gap-1 px-3 py-1 bg-white text-slate-900 font-bold rounded-md hover:bg-slate-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            미리보기 닫기
          </button>
        </div>
      )}

      {/* Clean public header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/image_6c46b955.png"
              alt="광주도시관리공사 로고"
              className="h-7 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500">
                광주시 시민체육센터
              </div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                분실물 실시간 안내
              </h1>
            </div>
          </div>
          <a
            href={telHref}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Phone className="w-3.5 h-3.5" />
            <span className="tabular-nums">{settings.contactPhone}</span>
          </a>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
        {/* Search & Filter Panel */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                보관중{' '}
                <strong className="text-slate-900 tabular-nums">
                  {storedCount}건
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                보관 기간{' '}
                <strong className="text-slate-900">
                  {settings.retentionLabel}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                수령처{' '}
                <strong className="text-slate-900">
                  {settings.pickupLocation}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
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
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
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

          {/* Search + Period + Status */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="품목명, 색상, 습득일 검색 (예: 텀블러, 운동복, 라켓)"
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <select
                value={periodFilter}
                onChange={(e) =>
                  setPeriodFilter(
                    e.target.value as 'all' | '3d' | '7d' | '30d'
                  )
                }
                aria-label="습득 기간 필터"
                className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="all">전체 기간</option>
                <option value="3d">최근 3일</option>
                <option value="7d">최근 1주일</option>
                <option value="30d">최근 1개월</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'stored' | 'all')
                }
                aria-label="상태 필터"
                className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="stored">보관중만</option>
                <option value="all">최근 반환 포함</option>
              </select>
            </div>
          </div>

          {/* Location Filters with Counts */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedLocation('전체')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap tabular-nums ${
                selectedLocation === '전체'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              전체 {statusAndPeriodItems.length}
            </button>
            {LOST_ITEM_LOCATIONS.map((loc) => {
              const cnt = locationCounts[loc] ?? 0;
              const active = selectedLocation === loc;
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setSelectedLocation(loc)}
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
        </section>

        {/* Item Listing */}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="p-3.5 flex items-center gap-3.5 animate-pulse"
              >
                <div className="w-16 h-16 rounded-lg bg-slate-100 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-slate-100 rounded w-1/2" />
                  <div className="h-3 bg-slate-100 rounded w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2.5">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">
              조건에 맞는 분실물이 없습니다.
            </p>
            <p className="text-xs text-slate-500">
              방금 분실하신 물품은 아직 등록 전일 수 있으니 안내데스크(
              <span className="tabular-nums font-semibold">
                {settings.contactPhone}
              </span>
              )로 문의해 주세요.
            </p>
            {(selectedLocation !== '전체' ||
              periodFilter !== 'all' ||
              searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedLocation('전체');
                  setPeriodFilter('all');
                  setSearchQuery('');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                검색 조건 초기화
              </button>
            )}
          </div>
        ) : viewMode === 'list' ? (
          /* High-Volume Compact 2-Col Horizontal Cards (PC) / 1-Col Compact Rows (Mobile) */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {pagedItems.map((item) => {
              const expiryDate = computeExpiryDateIso(
                item.foundDate,
                settings.retentionDays
              );
              const daysLeft = expiryDate
                ? computeDaysBetweenIso(todayIso, expiryDate)
                : null;

              return (
                <article
                  key={item.itemId}
                  onClick={() => setLightboxItem(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setLightboxItem(item);
                    }
                  }}
                  className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-3 flex items-center gap-3.5 cursor-pointer transition-colors"
                >
                  {/* Compact Square Thumbnail */}
                  <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0">
                    {item.hidePhoto ? (
                      <div className="text-center p-1">
                        <ShieldCheck className="w-5 h-5 text-blue-700 mx-auto" />
                        <div className="text-[9px] font-bold text-slate-600 mt-0.5 leading-tight">
                          사진보호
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
                      <Package className="w-5 h-5 text-slate-400" />
                    )}
                  </div>

                  {/* Clean Compact Details */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`font-bold ${
                          item.status === 'stored'
                            ? 'text-blue-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {item.status === 'stored' ? '보관중' : '반환 완료'}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {item.foundDate}
                      </span>
                    </div>

                    <h2 className="text-sm font-bold text-slate-900 truncate">
                      {item.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        {item.location}
                        {item.locationDetail ? ` (${item.locationDetail})` : ''}
                      </span>
                      {item.status === 'stored' && expiryDate && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {daysLeft !== null && daysLeft < 0
                              ? '보관기간 경과'
                              : `~${expiryDate.slice(5)}`}
                          </span>
                        </>
                      )}
                    </div>

                    {item.description && (
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.description}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* Compact 2-col (mobile) / 4-col (PC) Photo Grid */
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {pagedItems.map((item) => (
              <article
                key={item.itemId}
                onClick={() => setLightboxItem(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setLightboxItem(item);
                  }
                }}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col cursor-pointer transition-colors"
              >
                <div className="h-32 sm:h-36 bg-slate-100 flex items-center justify-center overflow-hidden">
                  {item.hidePhoto ? (
                    <div className="p-3 text-center space-y-1">
                      <ShieldCheck className="w-7 h-7 text-blue-700 mx-auto" />
                      <div className="text-[11px] font-bold text-slate-700">
                        귀중품 사진 보호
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
                    <Package className="w-7 h-7 text-slate-300" />
                  )}
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between space-y-1">
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span
                      className={`font-bold ${
                        item.status === 'stored'
                          ? 'text-blue-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {item.status === 'stored' ? '보관중' : '반환 완료'}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {item.foundDate.slice(5)}
                    </span>
                  </div>
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {item.title}
                  </h2>
                  <div className="text-[11px] text-slate-500 truncate">
                    {item.location}
                    {item.locationDetail ? ` (${item.locationDetail})` : ''}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Pagination */}
        {filteredItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
            <span className="tabular-nums">
              총 <strong className="text-slate-900">{filteredItems.length}건</strong> 중{' '}
              {(safePage - 1) * PUBLIC_PAGE_SIZE + 1}–
              {Math.min(safePage * PUBLIC_PAGE_SIZE, filteredItems.length)}건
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
      </main>

      {/* Public Guidance Footer */}
      <footer className="bg-white border-t border-slate-200 mt-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 space-y-1.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-900">
              광주시 시민체육센터 분실물 수령 및 보관 안내
            </div>
            <a
              href={telHref}
              className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline tabular-nums"
            >
              <Phone className="w-3.5 h-3.5" />
              문의전화 {settings.contactPhone}
            </a>
          </div>
          <p className="leading-relaxed">
            · 수령 장소: {settings.pickupLocation} · 보관 기간:{' '}
            {settings.retentionLabel} · {settings.pickupGuide}
          </p>
          <p className="text-slate-500 leading-relaxed">
            · {settings.disposalNotice}
          </p>
          <p className="text-slate-700 leading-relaxed pt-1 border-t border-slate-100">
            ·{' '}
            <strong className="font-semibold text-slate-900">
              [법적 책임 안내]
            </strong>{' '}
            {LOST_FOUND_LEGAL_WARNING}
          </p>
        </div>
      </footer>

      {/* Public Detail & Enlarged Photo Modal */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-xl"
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
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-100 flex items-center justify-center max-h-80 overflow-hidden">
              {lightboxItem.hidePhoto ? (
                <div className="p-8 text-center space-y-2">
                  <ShieldCheck className="w-10 h-10 text-blue-700 mx-auto" />
                  <div className="text-xs font-bold text-slate-800">
                    개인정보 · 귀중품 사진 보호
                  </div>
                  <p className="text-[11px] text-slate-500">
                    안내데스크에서 본인 확인 후 직접 열람 및 수령하실 수 있습니다.
                  </p>
                </div>
              ) : lightboxItem.photoDataUrl ? (
                <img
                  src={lightboxItem.photoDataUrl}
                  alt={lightboxItem.title}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-80 object-contain"
                />
              ) : (
                <div className="p-8 text-center text-xs text-slate-400">
                  등록된 사진이 없습니다.
                </div>
              )}
            </div>

            <div className="p-4 space-y-2 text-xs text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  상태:{' '}
                  <strong
                    className={
                      lightboxItem.status === 'stored'
                        ? 'text-blue-700'
                        : 'text-emerald-700'
                    }
                  >
                    {lightboxItem.status === 'stored' ? '보관중' : '반환 완료'}
                  </strong>
                </span>
                <span>
                  보관처: <strong>{lightboxItem.storagePlace}</strong>
                </span>
              </div>
              {lightboxItem.description && (
                <p className="text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
                  {lightboxItem.description}
                </p>
              )}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>본인 물품인 경우 안내데스크로 방문·문의해 주세요.</span>
                <a
                  href={telHref}
                  className="font-bold text-blue-700 hover:underline tabular-nums shrink-0"
                >
                  {settings.contactPhone}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
