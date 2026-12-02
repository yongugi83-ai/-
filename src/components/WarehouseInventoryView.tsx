import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ClipboardList,
  Download,
  Edit3,
  FileSpreadsheet,
  Image as ImageIcon,
  Package,
  PackageMinus,
  PackagePlus,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  WarehouseCatalogPayload,
  WarehouseItem,
  WarehouseItemPhotoRecord,
  WarehouseTxnRecord,
} from '../types/portal';
import {
  computeWarehouseStocks,
  ITEM_UNIT_PRESETS,
} from '../data/warehouseAndWorkLogData';
import {
  cancelWarehouseTxn,
  createBatchInboundTxns,
  createWarehouseTxn,
  deleteWarehouseItemPhoto,
  saveWarehouseItemPhoto,
  subscribeWarehouseItemPhotos,
} from '../services/opsSync';
import { compressImageFileToDataUrl } from '../utils/imageCompress';
import { WarehouseOutModal } from './WarehouseOutModal';

interface WarehouseInventoryViewProps {
  catalog: WarehouseCatalogPayload;
  txns: WarehouseTxnRecord[];
  todayIso: string;
  isEditor: boolean;
  currentUserName: string;
  onSaveCatalog: (next: WarehouseCatalogPayload) => Promise<void>;
}

type WarehouseTab = 'stock' | 'ledger' | 'report';

function formatMonthKo(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  return `${m[1]}년 ${Number(m[2])}월`;
}

function downloadCsvFile(filename: string, rows: string[][]): void {
  const escaped = rows
    .map((row) =>
      row
        .map((cell) => {
          const s = String(cell ?? '');
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    )
    .join('\r\n');
  const blob = new Blob(['\uFEFF' + escaped], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const WarehouseInventoryView: React.FC<WarehouseInventoryViewProps> = ({
  catalog,
  txns,
  todayIso,
  isEditor,
  currentUserName,
  onSaveCatalog,
}) => {
  const [subTab, setSubTab] = useState<WarehouseTab>('stock');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(
    catalog.warehouses[0]?.id ?? 'all'
  );
  const [selectedZone, setSelectedZone] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const [targetMonth, setTargetMonth] = useState<string>(todayIso.slice(0, 7));
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<
    'all' | 'out' | 'in' | 'adjust'
  >('all');
  const [ledgerSearch, setLedgerSearch] = useState('');

  // Modals
  const [outModalItem, setOutModalItem] = useState<WarehouseItem | null>(null);
  const [outModalOpen, setOutModalOpen] = useState(false);

  const [editItemModal, setEditItemModal] = useState<{
    mode: 'create' | 'edit';
    item?: WarehouseItem;
  } | null>(null);

  const [stockActionModal, setStockActionModal] = useState<{
    mode: 'in' | 'adjust';
    item: WarehouseItem;
  } | null>(null);

  const [batchInboundOpen, setBatchInboundOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmCancelTxnId, setConfirmCancelTxnId] = useState<string | null>(
    null
  );
  const [itemPhotoRecords, setItemPhotoRecords] = useState<
    Map<string, WarehouseItemPhotoRecord>
  >(() => new Map());
  const [previewPhoto, setPreviewPhoto] = useState<{
    item: WarehouseItem;
    photoUrl: string;
    currentStock: number;
  } | null>(null);

  useEffect(() => {
    const unsub = subscribeWarehouseItemPhotos((map) => {
      setItemPhotoRecords(map);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!previewPhoto) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewPhoto(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [previewPhoto]);

  const photoUrlMap = useMemo(() => {
    const m = new Map<string, string>();
    itemPhotoRecords.forEach((rec, id) => {
      if (rec.photoDataUrl) m.set(id, rec.photoDataUrl);
    });
    return m;
  }, [itemPhotoRecords]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3200);
  };

  const activeItems = useMemo(
    () =>
      catalog.items
        .filter((i) => i.active !== false)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [catalog.items]
  );

  const stockMap = useMemo(
    () => computeWarehouseStocks(activeItems, txns, targetMonth),
    [activeItems, txns, targetMonth]
  );

  const warehouseMap = useMemo(() => {
    const m = new Map<string, (typeof catalog.warehouses)[number]>();
    catalog.warehouses.forEach((w) => m.set(w.id, w));
    return m;
  }, [catalog.warehouses]);

  // Per-warehouse counts & low-stock counts
  const warehouseStats = useMemo(() => {
    const stats = new Map<string, { total: number; low: number }>();
    catalog.warehouses.forEach((w) => stats.set(w.id, { total: 0, low: 0 }));
    for (const item of activeItems) {
      const entry = stats.get(item.warehouseId);
      if (!entry) continue;
      entry.total += 1;
      const st = stockMap.get(item.id);
      if (st && (st.status === '부족' || st.status === '품절')) {
        entry.low += 1;
      }
    }
    return stats;
  }, [catalog.warehouses, activeItems, stockMap]);

  // Dynamic zones for selected warehouse
  const availableZones = useMemo(() => {
    const set = new Set<string>();
    if (selectedWarehouseId !== 'all') {
      const wh = warehouseMap.get(selectedWarehouseId);
      wh?.zones.forEach((z) => set.add(z));
    }
    activeItems.forEach((i) => {
      if (selectedWarehouseId === 'all' || i.warehouseId === selectedWarehouseId) {
        if (i.zone) set.add(i.zone);
      }
    });
    return Array.from(set);
  }, [selectedWarehouseId, warehouseMap, activeItems]);

  const filteredStockRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeItems
      .filter((item) => {
        if (
          selectedWarehouseId !== 'all' &&
          item.warehouseId !== selectedWarehouseId
        ) {
          return false;
        }
        if (selectedZone !== 'all' && item.zone !== selectedZone) {
          return false;
        }
        const computed = stockMap.get(item.id);
        if (
          onlyLowStock &&
          computed &&
          computed.status !== '부족' &&
          computed.status !== '품절'
        ) {
          return false;
        }
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.zone.toLowerCase().includes(q) ||
          item.note.toLowerCase().includes(q) ||
          (warehouseMap.get(item.warehouseId)?.name ?? '')
            .toLowerCase()
            .includes(q)
        );
      })
      .map((item) => stockMap.get(item.id)!)
      .filter(Boolean);
  }, [
    activeItems,
    selectedWarehouseId,
    selectedZone,
    onlyLowStock,
    searchQuery,
    stockMap,
    warehouseMap,
  ]);

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return txns.filter((t) => {
      if (targetMonth && t.month !== targetMonth) return false;
      if (
        selectedWarehouseId !== 'all' &&
        t.warehouseId !== selectedWarehouseId
      ) {
        return false;
      }
      if (ledgerTypeFilter !== 'all' && t.type !== ledgerTypeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.itemName.toLowerCase().includes(q) ||
        t.usagePlace.toLowerCase().includes(q) ||
        t.staffName.toLowerCase().includes(q) ||
        t.zone.toLowerCase().includes(q) ||
        t.note.toLowerCase().includes(q)
      );
    });
  }, [txns, targetMonth, selectedWarehouseId, ledgerTypeFilter, ledgerSearch]);

  const totalLowCount = useMemo(() => {
    let c = 0;
    filteredStockRows.forEach((r) => {
      if (r.status === '부족' || r.status === '품절') c += 1;
    });
    return c;
  }, [filteredStockRows]);

  const selectedWarehouseObj =
    selectedWarehouseId === 'all'
      ? null
      : warehouseMap.get(selectedWarehouseId) ?? null;

  const handleWithdrawSubmit = async (payload: {
    date: string;
    warehouseId: string;
    item: WarehouseItem;
    qty: number;
    usagePlace: string;
    teamId: string;
    note: string;
  }) => {
    await createWarehouseTxn({
      date: payload.date,
      warehouseId: payload.warehouseId,
      itemId: payload.item.id,
      itemName: payload.item.name,
      unit: payload.item.unit,
      zone: payload.item.zone,
      type: 'out',
      qty: payload.qty,
      usagePlace: payload.usagePlace,
      teamId: payload.teamId,
      staffName: currentUserName || '직원',
      note: payload.note,
    });
    showToast(
      `${payload.item.name} ${payload.qty}${payload.item.unit} 반출이 등록되었습니다.`
    );
  };

  const handleCancelTxn = async (txn: WarehouseTxnRecord) => {
    await cancelWarehouseTxn(txn.txnId, currentUserName || '직원');
    setConfirmCancelTxnId(null);
    showToast(`${txn.itemName} 내역이 취소되어 재고가 자동 원복되었습니다.`);
  };

  const handleExportReportCsv = () => {
    const whTitle = selectedWarehouseObj?.name ?? '전체 창고';
    const zoneTitle = selectedZone === 'all' ? '전체 구역' : selectedZone;
    const header = [
      'NO',
      '창고명',
      '품명',
      '규격',
      '이월량',
      '입고량',
      '출고량',
      '조정량',
      '재고량',
      '재고상태',
      '보관장소',
      '비고',
    ];
    const dataRows = filteredStockRows.map((row, idx) => [
      String(idx + 1),
      warehouseMap.get(row.item.warehouseId)?.name ?? '',
      row.item.name,
      row.item.unit,
      String(row.carryOver),
      String(row.monthIn),
      String(row.monthOut),
      row.monthAdjust === 0 ? '' : String(row.monthAdjust),
      String(row.monthEndStock),
      row.status,
      row.item.zone,
      row.item.note,
    ]);
    downloadCsvFile(
      `재고관리현황표_${targetMonth}_${whTitle}_${zoneTitle}.csv`,
      [header, ...dataRows]
    );
  };

  return (
    <div className="space-y-4">
      {/* Screen Workspace (hidden in print) */}
      <div className="space-y-4 print:hidden">
        {/* 5 Warehouses Selector Strip */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                5개 창고 통합 재고 관리
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                일반 직원은 재고 조회 및 반출 등록이 가능하며, 신규 품목 등록·입고·실사 조정은 관리자·부관리자 전용입니다.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOutModalItem(null);
                  setOutModalOpen(true);
                }}
                className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <PackageMinus className="w-3.5 h-3.5" />
                물품 반출 등록
              </button>
              {isEditor && (
                <>
                  <button
                    type="button"
                    onClick={() => setBatchInboundOpen(true)}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    월간 일괄 입고
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditItemModal({ mode: 'create' })}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    신규 품목 등록
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 5 Warehouses + All Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedWarehouseId('all');
                setSelectedZone('all');
              }}
              className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                selectedWarehouseId === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="text-xs font-bold truncate">전체 창고 통합</div>
              <div
                className={`text-[11px] tabular-nums mt-0.5 ${
                  selectedWarehouseId === 'all'
                    ? 'text-slate-300'
                    : 'text-slate-500'
                }`}
              >
                총 {activeItems.length}개 품목
              </div>
            </button>

            {catalog.warehouses.map((wh, index) => {
              const active = selectedWarehouseId === wh.id;
              const st = warehouseStats.get(wh.id) ?? { total: 0, low: 0 };
              return (
                <button
                  key={wh.id}
                  type="button"
                  onClick={() => {
                    setSelectedWarehouseId(wh.id);
                    setSelectedZone('all');
                  }}
                  className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold truncate" title={wh.name}>
                    {index + 1}. {wh.name}
                  </div>
                  <div
                    className={`text-[11px] tabular-nums mt-0.5 flex items-center justify-between gap-1 ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    <span>{st.total}품목</span>
                    {st.low > 0 && (
                      <span
                        className={`font-semibold ${
                          active ? 'text-amber-300' : 'text-amber-700'
                        }`}
                      >
                        부족 {st.low}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {feedback && (
            <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {feedback}
            </div>
          )}
        </section>

        {/* Sub-Tabs Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setSubTab('stock')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                subTab === 'stock'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              재고 현황 ({filteredStockRows.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('ledger')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                subTab === 'ledger'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              입·출고 장부 ({filteredLedger.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('report')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                subTab === 'report'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              월별 재고관리 현황표
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label
              htmlFor="warehouse-month-picker"
              className="font-semibold text-slate-600 whitespace-nowrap"
            >
              집계 월
            </label>
            <input
              id="warehouse-month-picker"
              type="month"
              value={targetMonth}
              onChange={(e) => e.target.value && setTargetMonth(e.target.value)}
              className="h-9 px-2.5 text-xs font-mono tabular-nums font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* TAB 1: CURRENT STOCK & ZONES */}
        {subTab === 'stock' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Search & Shelf Zone Filters */}
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="품명, 보관장소(예: 입구 정면 1단), 비고 검색..."
                    className="w-full h-9 pl-9 pr-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setOnlyLowStock((v) => !v)}
                  className={`h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                    onlyLowStock
                      ? 'bg-amber-50 text-amber-900 border-amber-300'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  부족·품절 품목만 보기 ({totalLowCount})
                </button>
              </div>

              {availableZones.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 mr-1">
                    보관장소:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedZone('all')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      selectedZone === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    전체
                  </button>
                  {availableZones.map((zone) => (
                    <button
                      key={zone}
                      type="button"
                      onClick={() => setSelectedZone(zone)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        selectedZone === zone
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {zone}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Stock Table */}
            {filteredStockRows.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <div className="text-sm font-bold text-slate-800">
                  등록된 재고 품목이 없습니다
                </div>
                <p className="text-xs text-slate-500">
                  {selectedWarehouseObj
                    ? `${selectedWarehouseObj.name}에 아직 등록된 품목이 없거나 검색 조건에 맞는 품목이 없습니다.`
                    : '검색 조건에 맞는 품목이 없습니다.'}
                </p>
                {isEditor && (
                  <button
                    type="button"
                    onClick={() => setEditItemModal({ mode: 'create' })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    첫 품목 등록하기
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                        보관장소
                      </th>
                      <th className="py-2.5 px-3 text-left font-bold">품명</th>
                      <th className="py-2.5 px-2 text-center font-bold whitespace-nowrap">
                        규격
                      </th>
                      <th className="py-2.5 px-2 text-right font-bold whitespace-nowrap">
                        이월
                      </th>
                      <th className="py-2.5 px-2 text-right font-bold whitespace-nowrap">
                        입고
                      </th>
                      <th className="py-2.5 px-2 text-right font-bold whitespace-nowrap">
                        출고
                      </th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                        현재고
                      </th>
                      <th className="py-2.5 px-2 text-center font-bold whitespace-nowrap">
                        상태
                      </th>
                      <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                        비고
                      </th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                        작업
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStockRows.map((row) => (
                      <tr
                        key={row.item.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {selectedWarehouseId === 'all' && (
                            <div className="text-[10px] text-slate-400">
                              {warehouseMap.get(row.item.warehouseId)?.name}
                            </div>
                          )}
                          <span className="font-medium text-slate-700">
                            {row.item.zone}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {photoUrlMap.get(row.item.id) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPhoto({
                                    item: row.item,
                                    photoUrl: photoUrlMap.get(row.item.id)!,
                                    currentStock: row.currentStock,
                                  })
                                }
                                title="물품 사진 크게 보기"
                                aria-label={`${row.item.name} 사진 크게 보기`}
                                className="w-9 h-9 rounded-md overflow-hidden border border-slate-200 hover:border-blue-500 shrink-0 bg-slate-100 transition-colors cursor-pointer"
                              >
                                <img
                                  src={photoUrlMap.get(row.item.id)}
                                  alt={row.item.name}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            )}
                            <span className="break-keep">{row.item.name}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center text-slate-600 whitespace-nowrap">
                          {row.item.unit}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500">
                          {row.carryOver}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700">
                          {row.monthIn > 0 ? `+${row.monthIn}` : '-'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-blue-700">
                          {row.monthOut > 0 ? `-${row.monthOut}` : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {row.currentStock}
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <span
                            className={`text-xs font-bold ${
                              row.status === '품절'
                                ? 'text-rose-700'
                                : row.status === '부족'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 max-w-[140px] truncate">
                          {row.item.note || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={row.currentStock <= 0}
                              onClick={() => {
                                setOutModalItem(row.item);
                                setOutModalOpen(true);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md disabled:opacity-40"
                            >
                              반출
                            </button>
                            {isEditor && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStockActionModal({
                                      mode: 'in',
                                      item: row.item,
                                    })
                                  }
                                  className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                                >
                                  입고
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStockActionModal({
                                      mode: 'adjust',
                                      item: row.item,
                                    })
                                  }
                                  title="월말 실사 재고 조정"
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                                >
                                  <Scale className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditItemModal({
                                      mode: 'edit',
                                      item: row.item,
                                    })
                                  }
                                  title="품목 정보 수정"
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: IN/OUT TRANSACTION LEDGER */}
        {subTab === 'ledger' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center gap-2.5">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                {(
                  [
                    { id: 'all', label: '전체' },
                    { id: 'out', label: '반출(출고)' },
                    { id: 'in', label: '입고' },
                    { id: 'adjust', label: '실사조정' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLedgerTypeFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap ${
                      ledgerTypeFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="품명, 사용처, 담당자, 비고 검색..."
                  className="w-full h-9 pl-8 pr-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {filteredLedger.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                {formatMonthKo(targetMonth)}에 기록된 입·출고 내역이 없습니다.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                        일자
                      </th>
                      <th className="py-2.5 px-2 text-center font-bold whitespace-nowrap">
                        구분
                      </th>
                      <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                        창고 · 보관장소
                      </th>
                      <th className="py-2.5 px-3 text-left font-bold">품명</th>
                      <th className="py-2.5 px-2 text-right font-bold whitespace-nowrap">
                        수량
                      </th>
                      <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                        사용처
                      </th>
                      <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                        담당자
                      </th>
                      <th className="py-2.5 px-3 text-left font-bold">비고</th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                        관리
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLedger.map((txn) => {
                      const canCancel =
                        !txn.cancelled && (isEditor || txn.type === 'out');
                      return (
                        <tr
                          key={txn.txnId}
                          className={
                            txn.cancelled
                              ? 'bg-slate-50/70 text-slate-400 line-through'
                              : 'hover:bg-slate-50/60'
                          }
                        >
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            {txn.date}
                          </td>
                          <td className="py-2.5 px-2 text-center whitespace-nowrap font-bold">
                            <span
                              className={
                                txn.cancelled
                                  ? 'text-slate-400'
                                  : txn.type === 'in'
                                  ? 'text-emerald-700'
                                  : txn.type === 'out'
                                  ? 'text-blue-700'
                                  : 'text-amber-700'
                              }
                            >
                              {txn.type === 'in'
                                ? '입고'
                                : txn.type === 'out'
                                ? '반출'
                                : '실사조정'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="text-[10px] text-slate-400">
                              {warehouseMap.get(txn.warehouseId)?.name}
                            </div>
                            <div>{txn.zone}</div>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            {txn.itemName}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                            {txn.type === 'in'
                              ? `+${txn.qty}`
                              : txn.type === 'out'
                              ? `-${txn.qty}`
                              : txn.qty > 0
                              ? `+${txn.qty}`
                              : String(txn.qty)}
                            {txn.unit}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {txn.usagePlace}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {txn.staffName}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {txn.cancelled
                              ? `취소됨 (${txn.cancelledBy || '직원'})`
                              : txn.note || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {canCancel ? (
                              confirmCancelTxnId === txn.txnId ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleCancelTxn(txn)}
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 rounded"
                                  >
                                    취소 확정
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelTxnId(null)}
                                    className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 rounded"
                                  >
                                    닫기
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelTxnId(txn.txnId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  취소
                                </button>
                              )
                            ) : (
                              <span className="text-[11px] text-slate-300">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: MONTHLY REPORT TABLE (Matches Uploaded `재고관리 현황표`) */}
        {subTab === 'report' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-slate-900">
                  {formatMonthKo(targetMonth)} 재고관리 현황표 ·{' '}
                  {selectedWarehouseObj?.name ?? '전체 창고'}
                  {selectedZone !== 'all' ? ` (${selectedZone})` : ''}
                </h3>
                <p className="text-[11px] text-slate-500">
                  상단 결재란(관리자 주임 · 담당자 · 책임자 · 센터장) 포함 A4 가로 인쇄 및 엑셀(CSV) 내보내기를 지원합니다.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {availableZones.length > 0 && (
                  <select
                    aria-label="현황표 보관장소 필터"
                    value={selectedZone}
                    onChange={(e) => setSelectedZone(e.target.value)}
                    className="h-9 px-2.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="all">전체 보관장소</option>
                    {availableZones.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={handleExportReportCsv}
                  className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV 다운로드
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  A4 가로 인쇄 · PDF
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th
                      rowSpan={2}
                      className="py-2 px-2 text-center font-bold border-r border-slate-200 w-10"
                    >
                      NO
                    </th>
                    <th
                      rowSpan={2}
                      className="py-2 px-3 text-left font-bold border-r border-slate-200"
                    >
                      품명
                    </th>
                    <th
                      rowSpan={2}
                      className="py-2 px-2 text-center font-bold border-r border-slate-200"
                    >
                      규격
                    </th>
                    <th
                      colSpan={3}
                      className="py-1.5 px-2 text-center font-bold border-b border-r border-slate-200"
                    >
                      입출고내역
                    </th>
                    <th
                      colSpan={2}
                      className="py-1.5 px-2 text-center font-bold border-b border-r border-slate-200"
                    >
                      재고내역
                    </th>
                    <th
                      rowSpan={2}
                      className="py-2 px-3 text-center font-bold border-r border-slate-200"
                    >
                      보관장소
                    </th>
                    <th rowSpan={2} className="py-2 px-3 text-center font-bold">
                      비고
                    </th>
                  </tr>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-1.5 px-2 text-center font-semibold border-r border-slate-200">
                      이월량
                    </th>
                    <th className="py-1.5 px-2 text-center font-semibold border-r border-slate-200">
                      입고량
                    </th>
                    <th className="py-1.5 px-2 text-center font-semibold border-r border-slate-200">
                      출고량
                    </th>
                    <th className="py-1.5 px-2 text-center font-semibold border-r border-slate-200">
                      재고량
                    </th>
                    <th className="py-1.5 px-2 text-center font-semibold border-r border-slate-200">
                      재고상태
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredStockRows.map((row, idx) => (
                    <tr key={row.item.id} className="hover:bg-slate-50/60">
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-500 border-r border-slate-100">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-900 border-r border-slate-100">
                        {row.item.name}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-600 border-r border-slate-100">
                        {row.item.unit}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums border-r border-slate-100">
                        {row.carryOver}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-emerald-700 border-r border-slate-100">
                        {row.monthIn > 0 ? row.monthIn : ''}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-blue-700 border-r border-slate-100">
                        {row.monthOut > 0 ? row.monthOut : ''}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums font-bold text-slate-900 border-r border-slate-100">
                        {row.monthEndStock}
                      </td>
                      <td
                        className={`py-2 px-2 text-center font-bold border-r border-slate-100 ${
                          row.status === '품절'
                            ? 'text-rose-700'
                            : row.status === '부족'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {row.status}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {row.item.zone}
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        {row.monthAdjust !== 0
                          ? `${row.item.note ? `${row.item.note} · ` : ''}실사 ${
                              row.monthAdjust > 0
                                ? `+${row.monthAdjust}`
                                : row.monthAdjust
                            }`
                          : row.item.note}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {/* Dedicated A4 Landscape Print Sheet (Matches Uploaded `재고관리 현황표` PDF 1:1) */}
      <div className="hidden print:block text-black bg-white p-2">
        <div className="flex items-start justify-between mb-3">
          <div className="flex-1 text-center pt-3">
            <h1 className="text-2xl font-bold tracking-widest">
              재고관리 현황표
            </h1>
          </div>
          <table className="border-collapse border border-black text-[10px] w-[260px] shrink-0">
            <thead>
              <tr className="border-b border-black">
                <th className="border-r border-black py-1 px-2 text-center font-semibold">
                  관리자
                </th>
                <th className="border-r border-black py-1 px-2 text-center font-semibold">
                  담당자
                </th>
                <th className="border-r border-black py-1 px-2 text-center font-semibold">
                  책임자
                </th>
                <th className="py-1 px-2 text-center font-semibold">센터장</th>
              </tr>
            </thead>
            <tbody>
              <tr className="h-10">
                <td className="border-r border-black text-center align-middle">
                  주 임
                </td>
                <td className="border-r border-black text-center align-middle" />
                <td className="border-r border-black text-center align-middle" />
                <td className="text-center align-middle" />
              </tr>
            </tbody>
          </table>
        </div>

        <table className="w-full border-collapse border-2 border-black text-[10px]">
          <thead>
            <tr className="border-b border-black">
              <th className="border-r border-black py-1 px-1 text-center bg-slate-100">
                기간
              </th>
              <th
                colSpan={2}
                className="border-r border-black py-1 px-2 text-center font-mono tabular-nums"
              >
                {targetMonth.replace('-', '년 ')}월 01일 ~
              </th>
              <th className="border-r border-black py-1 px-1 text-center bg-slate-100">
                창고명
              </th>
              <th
                colSpan={2}
                className="border-r border-black py-1 px-2 text-center font-bold"
              >
                {selectedWarehouseObj?.name ?? '전체 창고'}
              </th>
              <th className="border-r border-black py-1 px-1 text-center bg-slate-100">
                제품 위치
              </th>
              <th colSpan={3} className="py-1 px-2 text-center font-bold">
                {selectedZone === 'all' ? '전체 구역' : selectedZone}
              </th>
            </tr>
            <tr className="border-b border-black bg-slate-100">
              <th
                rowSpan={2}
                className="border-r border-black py-1 px-1 text-center w-8"
              >
                NO
              </th>
              <th
                rowSpan={2}
                className="border-r border-black py-1 px-2 text-center"
              >
                품명
              </th>
              <th
                rowSpan={2}
                className="border-r border-black py-1 px-1 text-center w-12"
              >
                규격
              </th>
              <th
                colSpan={3}
                className="border-r border-b border-black py-1 px-1 text-center"
              >
                입출고내역
              </th>
              <th
                colSpan={2}
                className="border-r border-b border-black py-1 px-1 text-center"
              >
                재고내역
              </th>
              <th
                rowSpan={2}
                className="border-r border-black py-1 px-2 text-center"
              >
                보관장소
              </th>
              <th rowSpan={2} className="py-1 px-2 text-center">
                비고
              </th>
            </tr>
            <tr className="border-b-2 border-black bg-slate-100">
              <th className="border-r border-black py-1 px-1 text-center w-12">
                이월량
              </th>
              <th className="border-r border-black py-1 px-1 text-center w-12">
                입고량
              </th>
              <th className="border-r border-black py-1 px-1 text-center w-12">
                출고량
              </th>
              <th className="border-r border-black py-1 px-1 text-center w-12">
                재고량
              </th>
              <th className="border-r border-black py-1 px-1 text-center w-14">
                재고상태
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredStockRows.map((row, idx) => (
              <tr key={row.item.id} className="border-b border-black">
                <td className="border-r border-black py-1 px-1 text-center font-mono tabular-nums">
                  {idx + 1}
                </td>
                <td className="border-r border-black py-1 px-2">
                  {row.item.name}
                </td>
                <td className="border-r border-black py-1 px-1 text-center">
                  {row.item.unit}
                </td>
                <td className="border-r border-black py-1 px-1 text-center font-mono tabular-nums">
                  {row.carryOver}
                </td>
                <td className="border-r border-black py-1 px-1 text-center font-mono tabular-nums">
                  {row.monthIn > 0 ? row.monthIn : ''}
                </td>
                <td className="border-r border-black py-1 px-1 text-center font-mono tabular-nums">
                  {row.monthOut > 0 ? row.monthOut : ''}
                </td>
                <td className="border-r border-black py-1 px-1 text-center font-mono tabular-nums font-bold">
                  {row.monthEndStock}
                </td>
                <td className="border-r border-black py-1 px-1 text-center">
                  {row.status}
                </td>
                <td className="border-r border-black py-1 px-2 text-center whitespace-nowrap">
                  {row.item.zone}
                </td>
                <td className="py-1 px-2">{row.item.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal 1: Quick Outbound Withdrawal (All Staff & Editors) */}
      {outModalOpen && (
        <WarehouseOutModal
          catalog={catalog}
          txns={txns}
          defaultDate={todayIso}
          defaultWarehouseId={selectedWarehouseId}
          defaultItemId={outModalItem?.id}
          staffName={currentUserName}
          photoMap={photoUrlMap}
          onClose={() => {
            setOutModalOpen(false);
            setOutModalItem(null);
          }}
          onSubmit={handleWithdrawSubmit}
        />
      )}

      {/* Modal 2: Editor-Only Add/Edit Item */}
      {editItemModal && isEditor && (
        <WarehouseItemEditorModal
          mode={editItemModal.mode}
          item={editItemModal.item}
          initialPhotoUrl={
            editItemModal.item
              ? photoUrlMap.get(editItemModal.item.id) ?? ''
              : ''
          }
          catalog={catalog}
          defaultWarehouseId={
            selectedWarehouseId === 'all'
              ? catalog.warehouses[0]?.id ?? 'wh_sunken_general'
              : selectedWarehouseId
          }
          todayIso={todayIso}
          staffName={currentUserName || '관리자'}
          onClose={() => setEditItemModal(null)}
          onSave={async (nextCatalog, msg, photoAction) => {
            await onSaveCatalog(nextCatalog);
            if (photoAction) {
              if (photoAction.type === 'save' && photoAction.photoDataUrl) {
                await saveWarehouseItemPhoto({
                  itemId: photoAction.itemId,
                  warehouseId: photoAction.warehouseId,
                  photoDataUrl: photoAction.photoDataUrl,
                  updatedDate: todayIso,
                  updatedByName: currentUserName || '관리자',
                });
              } else if (photoAction.type === 'delete') {
                await deleteWarehouseItemPhoto(photoAction.itemId);
              }
            }
            setEditItemModal(null);
            showToast(msg);
          }}
        />
      )}

      {/* Lightbox: Full-Size Item Photo Preview */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`${previewPhoto.item.name} 물품 사진`}
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">
                  {previewPhoto.item.name}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {warehouseMap.get(previewPhoto.item.warehouseId)?.name ?? ''} ·{' '}
                  {previewPhoto.item.zone} · 현재고{' '}
                  <strong className="font-mono text-slate-800">
                    {previewPhoto.currentStock}
                    {previewPhoto.item.unit}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="사진 닫기"
                className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950/5 flex items-center justify-center">
              <img
                src={previewPhoto.photoUrl}
                alt={previewPhoto.item.name}
                className="max-h-[65vh] w-auto max-w-full rounded-lg object-contain bg-white border border-slate-200"
              />
            </div>
            {previewPhoto.item.note && (
              <div className="px-4 py-2.5 border-t border-slate-200 text-xs text-slate-600 bg-white">
                <span className="font-semibold text-slate-500 mr-1.5">비고</span>
                {previewPhoto.item.note}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 3: Editor-Only Single Inbound or Physical Audit Adjust */}
      {stockActionModal && isEditor && (
        <SingleStockActionModal
          mode={stockActionModal.mode}
          item={stockActionModal.item}
          currentStock={
            stockMap.get(stockActionModal.item.id)?.currentStock ?? 0
          }
          todayIso={todayIso}
          staffName={currentUserName || '관리자'}
          catalog={catalog}
          onClose={() => setStockActionModal(null)}
          onSaveCatalog={onSaveCatalog}
          onDone={(msg) => {
            setStockActionModal(null);
            showToast(msg);
          }}
        />
      )}

      {/* Modal 4: Editor-Only Monthly Batch Inbound */}
      {batchInboundOpen && isEditor && (
        <BatchInboundModal
          catalog={catalog}
          defaultWarehouseId={
            selectedWarehouseId === 'all'
              ? catalog.warehouses[0]?.id ?? 'wh_sunken_general'
              : selectedWarehouseId
          }
          todayIso={todayIso}
          staffName={currentUserName || '관리자'}
          onClose={() => setBatchInboundOpen(false)}
          onDone={(msg) => {
            setBatchInboundOpen(false);
            showToast(msg);
          }}
        />
      )}
    </div>
  );
};

// =============================================================================
// Editor-Only Sub-Modal: Create / Edit / Archive Warehouse Item
// =============================================================================

interface WarehouseItemPhotoAction {
  type: 'save' | 'delete';
  itemId: string;
  warehouseId: string;
  photoDataUrl?: string;
}

interface WarehouseItemEditorModalProps {
  mode: 'create' | 'edit';
  item?: WarehouseItem;
  initialPhotoUrl?: string;
  catalog: WarehouseCatalogPayload;
  defaultWarehouseId: string;
  todayIso: string;
  staffName: string;
  onClose: () => void;
  onSave: (
    nextCatalog: WarehouseCatalogPayload,
    msg: string,
    photoAction?: WarehouseItemPhotoAction
  ) => Promise<void>;
}

const WarehouseItemEditorModal: React.FC<WarehouseItemEditorModalProps> = ({
  mode,
  item,
  initialPhotoUrl = '',
  catalog,
  defaultWarehouseId,
  onClose,
  onSave,
}) => {
  const [warehouseId, setWarehouseId] = useState(
    item?.warehouseId ?? defaultWarehouseId
  );
  const [zone, setZone] = useState(item?.zone ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState(item?.unit ?? '개');
  const [baseQty, setBaseQty] = useState<number>(item?.baseQty ?? 0);
  const [minStock, setMinStock] = useState<number>(item?.minStock ?? 1);
  const [note, setNote] = useState(item?.note ?? '');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>(initialPhotoUrl);
  const [photoDirty, setPhotoDirty] = useState(false);
  const [photoCompressing, setPhotoCompressing] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const wh = catalog.warehouses.find((w) => w.id === warehouseId);
  const zoneSuggestions = useMemo(() => {
    const set = new Set<string>(wh?.zones ?? []);
    catalog.items
      .filter((i) => i.warehouseId === warehouseId && i.zone)
      .forEach((i) => set.add(i.zone));
    return Array.from(set);
  }, [wh, catalog.items, warehouseId]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setPhotoCompressing(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: 800,
        maxChars: 180_000,
      });
      setPhotoDataUrl(compressed);
      setPhotoDirty(true);
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : '사진을 처리하지 못했습니다. 다른 사진으로 다시 시도해 주세요.'
      );
    } finally {
      setPhotoCompressing(false);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoDataUrl('');
    setPhotoDirty(true);
    setPhotoError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanZone = zone.trim() || zoneSuggestions[0] || '기본 구역';
    if (!cleanName || photoCompressing) return;

    setSaving(true);
    setPhotoError(null);
    try {
      const nextWarehouses = catalog.warehouses.map((w) =>
        w.id === warehouseId && !w.zones.includes(cleanZone)
          ? { ...w, zones: [...w.zones, cleanZone] }
          : w
      );

      const hasPhotoNow = Boolean(photoDataUrl);
      let nextItems: WarehouseItem[];
      let targetItemId: string;

      if (mode === 'edit' && item) {
        targetItemId = item.id;
        nextItems = catalog.items.map((it) =>
          it.id === item.id
            ? {
                ...it,
                warehouseId,
                zone: cleanZone,
                areaGroup: cleanZone.split('(')[0].trim() || cleanZone,
                name: cleanName,
                unit: unit.trim() || '개',
                baseQty: Math.max(0, Math.trunc(baseQty)),
                minStock: Math.max(0, Math.trunc(minStock)),
                note: note.trim(),
                hasPhoto: hasPhotoNow,
              }
            : it
        );
      } else {
        targetItemId = `item_${Date.now().toString(36)}_${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        const newItem: WarehouseItem = {
          id: targetItemId,
          warehouseId,
          areaGroup: cleanZone.split('(')[0].trim() || cleanZone,
          zone: cleanZone,
          name: cleanName,
          unit: unit.trim() || '개',
          baseMonth: '2026-01',
          baseQty: Math.max(0, Math.trunc(baseQty)),
          minStock: Math.max(0, Math.trunc(minStock)),
          note: note.trim(),
          sortOrder: catalog.items.length + 1,
          active: true,
          hasPhoto: hasPhotoNow,
        };
        nextItems = [...catalog.items, newItem];
      }

      let photoAction: WarehouseItemPhotoAction | undefined;
      if (photoDirty || (mode === 'create' && hasPhotoNow)) {
        if (hasPhotoNow) {
          photoAction = {
            type: 'save',
            itemId: targetItemId,
            warehouseId,
            photoDataUrl,
          };
        } else if (initialPhotoUrl) {
          photoAction = {
            type: 'delete',
            itemId: targetItemId,
            warehouseId,
          };
        }
      } else if (
        mode === 'edit' &&
        item &&
        hasPhotoNow &&
        item.warehouseId !== warehouseId
      ) {
        photoAction = {
          type: 'save',
          itemId: targetItemId,
          warehouseId,
          photoDataUrl,
        };
      }

      await onSave(
        { warehouses: nextWarehouses, items: nextItems },
        mode === 'edit'
          ? `${cleanName} 품목 정보가 수정되었습니다.`
          : `${cleanName} 신규 품목이 등록되었습니다.`,
        photoAction
      );
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveItem = async () => {
    if (!item) return;
    setSaving(true);
    try {
      const nextItems = catalog.items.map((it) =>
        it.id === item.id ? { ...it, active: false, hasPhoto: false } : it
      );
      await onSave(
        { ...catalog, items: nextItems },
        `${item.name} 품목이 목록에서 숨김(삭제) 처리되었습니다.`,
        initialPhotoUrl
          ? {
              type: 'delete',
              itemId: item.id,
              warehouseId: item.warehouseId,
            }
          : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 shrink-0">
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            {mode === 'edit' ? '품목 정보 수정' : '신규 창고 품목 등록'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs"
        >
          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">창고</label>
            <select
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              className="w-full h-10 px-3 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg"
            >
              {catalog.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">
              보관장소 (구역·선반명 · 직접 입력 가능)
            </label>
            <input
              type="text"
              list="zone-suggestions-list"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              placeholder="예: 입구 정면(2단), 선반 A, 코트 비품 구역"
              required
              className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg"
            />
            <datalist id="zone-suggestions-list">
              {zoneSuggestions.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2 space-y-1">
              <label className="block font-semibold text-slate-700">품명</label>
              <input
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: LED 형광등(20W), 롤 휴지"
                required
                className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">
                규격(단위)
              </label>
              <input
                type="text"
                list="unit-presets-list"
                maxLength={20}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                required
                className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg"
              />
              <datalist id="unit-presets-list">
                {ITEM_UNIT_PRESETS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">
                초기 이월 수량
              </label>
              <input
                type="number"
                min={0}
                value={baseQty}
                onChange={(e) => setBaseQty(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">
                부족 알림 기준 (안전재고)
              </label>
              <input
                type="number"
                min={0}
                value={minStock}
                onChange={(e) => setMinStock(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">
              비고 (예: 박스당 10개, 잔여량 1/2)
            </label>
            <input
              type="text"
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg"
            />
          </div>

          {/* Item Reference Photo Upload */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <label className="block font-semibold text-slate-700">
                물품 사진 (선택)
              </label>
              <span className="text-[11px] text-slate-400">
                목록 및 반출 화면에 함께 표시됩니다
              </span>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhotoSelect(e)}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handlePhotoSelect(e)}
              className="hidden"
            />

            {photoDataUrl ? (
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center gap-3">
                <img
                  src={photoDataUrl}
                  alt="물품 사진 미리보기"
                  className="w-16 h-16 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-700">
                    물품 사진이 첨부되었습니다
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={photoCompressing || saving}
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                    >
                      <Camera className="w-3 h-3" />
                      다시 촬영
                    </button>
                    <button
                      type="button"
                      disabled={photoCompressing || saving}
                      onClick={() => galleryInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                    >
                      <ImageIcon className="w-3 h-3" />
                      사진 변경
                    </button>
                    <button
                      type="button"
                      disabled={photoCompressing || saving}
                      onClick={handleRemovePhoto}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-md"
                    >
                      <Trash2 className="w-3 h-3" />
                      사진 삭제
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={photoCompressing || saving}
                  onClick={() => cameraInputRef.current?.click()}
                  className="h-10 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {photoCompressing ? '사진 압축 중...' : '카메라 촬영'}
                </button>
                <button
                  type="button"
                  disabled={photoCompressing || saving}
                  onClick={() => galleryInputRef.current?.click()}
                  className="h-10 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  앨범 · 파일 선택
                </button>
              </div>
            )}

            {photoError && (
              <p className="text-[11px] font-medium text-rose-600">
                {photoError}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            {mode === 'edit' && item ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleArchiveItem()}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                품목 삭제
              </button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving || photoCompressing}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {saving ? '저장 중...' : mode === 'edit' ? '수정 저장' : '품목 등록'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

// =============================================================================
// Editor-Only Sub-Modal: Single Inbound OR Physical Stock Audit Adjust
// =============================================================================

interface SingleStockActionModalProps {
  mode: 'in' | 'adjust';
  item: WarehouseItem;
  currentStock: number;
  todayIso: string;
  staffName: string;
  catalog: WarehouseCatalogPayload;
  onClose: () => void;
  onSaveCatalog: (next: WarehouseCatalogPayload) => Promise<void>;
  onDone: (msg: string) => void;
}

const SingleStockActionModal: React.FC<SingleStockActionModalProps> = ({
  mode,
  item,
  currentStock,
  todayIso,
  staffName,
  catalog,
  onClose,
  onSaveCatalog,
  onDone,
}) => {
  const [date, setDate] = useState(todayIso);
  const [qty, setQty] = useState<number>(mode === 'in' ? 1 : currentStock);
  const [note, setNote] = useState(mode === 'in' ? '정기 구매 입고' : '');
  const [itemNote, setItemNote] = useState(item.note ?? '');
  const [saving, setSaving] = useState(false);

  const delta = mode === 'adjust' ? qty - currentStock : qty;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (mode === 'in') {
        if (qty < 1) return;
        await createWarehouseTxn({
          date,
          warehouseId: item.warehouseId,
          itemId: item.id,
          itemName: item.name,
          unit: item.unit,
          zone: item.zone,
          type: 'in',
          qty,
          usagePlace: '정기 구매 입고',
          staffName,
          note: note.trim(),
        });
        onDone(`${item.name} ${qty}${item.unit} 입고가 등록되었습니다.`);
      } else {
        if (delta !== 0) {
          await createWarehouseTxn({
            date,
            warehouseId: item.warehouseId,
            itemId: item.id,
            itemName: item.name,
            unit: item.unit,
            zone: item.zone,
            type: 'adjust',
            qty: delta,
            usagePlace: '월말 실사 조정',
            staffName,
            note:
              note.trim() ||
              `실사 수량 조정 (${currentStock} → ${qty}${item.unit})`,
          });
        }
        if (itemNote.trim() !== (item.note ?? '').trim()) {
          const nextItems = catalog.items.map((it) =>
            it.id === item.id ? { ...it, note: itemNote.trim() } : it
          );
          await onSaveCatalog({ ...catalog, items: nextItems });
        }
        onDone(
          `${item.name} 실사 재고가 ${qty}${item.unit}(으)로 반영되었습니다.`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            {mode === 'in' ? '물품 입고 등록' : '창고 실사 재고 조정'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-5 space-y-3.5 text-xs"
        >
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-center justify-between">
            <div>
              <div className="font-bold text-slate-900">{item.name}</div>
              <div className="text-[11px] text-slate-500">{item.zone}</div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500">장부 현재고</div>
              <div className="font-mono tabular-nums font-bold text-slate-900">
                {currentStock}
                {item.unit}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">일자</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full h-10 px-2.5 font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">
                {mode === 'in'
                  ? `입고 수량 (${item.unit})`
                  : `실제 확인 수량 (${item.unit})`}
              </label>
              <input
                type="number"
                min={mode === 'in' ? 1 : 0}
                value={qty}
                onChange={(e) => setQty(Math.max(0, parseInt(e.target.value, 10) || 0))}
                required
                className="w-full h-10 px-3 font-mono tabular-nums font-bold border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {mode === 'adjust' && (
            <div className="text-xs font-semibold text-slate-700">
              자동 조정 차이:{' '}
              <span
                className={`font-mono tabular-nums ${
                  delta > 0
                    ? 'text-emerald-700'
                    : delta < 0
                    ? 'text-rose-700'
                    : 'text-slate-500'
                }`}
              >
                {delta > 0 ? `+${delta}` : delta}
                {item.unit}
              </span>
            </div>
          )}

          {mode === 'adjust' && (
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">
                품목 비고 / 개봉 잔여량 메모 (예: 1/2, 1/3, 박스당 10개)
              </label>
              <input
                type="text"
                maxLength={120}
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
                className="w-full h-10 px-3 border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">
              {mode === 'in' ? '입고 사유 / 비고' : '실사 조정 사유'}
            </label>
            <input
              type="text"
              maxLength={160}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                mode === 'in' ? '예: 11월 정기 소모품 구매 반입' : '예: 월말 실사 확인'
              }
              className="w-full h-10 px-3 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving || (mode === 'in' && qty < 1)}
              className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? '저장 중...' : mode === 'in' ? '입고 확정' : '실사 반영'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =============================================================================
// Editor-Only Sub-Modal: Monthly Batch Inbound Registration
// =============================================================================

interface BatchInboundModalProps {
  catalog: WarehouseCatalogPayload;
  defaultWarehouseId: string;
  todayIso: string;
  staffName: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}

const BatchInboundModal: React.FC<BatchInboundModalProps> = ({
  catalog,
  defaultWarehouseId,
  todayIso,
  staffName,
  onClose,
  onDone,
}) => {
  const [warehouseId, setWarehouseId] = useState(defaultWarehouseId);
  const [date, setDate] = useState(todayIso);
  const [note, setNote] = useState(`${Number(todayIso.slice(5, 7))}월 정기 구매 반입`);
  const [search, setSearch] = useState('');
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.items.filter((i) => {
      if (i.active === false) return false;
      if (i.warehouseId !== warehouseId) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) || i.zone.toLowerCase().includes(q)
      );
    });
  }, [catalog.items, warehouseId, search]);

  const filledEntries = useMemo(() => {
    return Object.entries(qtyMap)
      .filter(([, q]) => q > 0)
      .map(([itemId, q]) => {
        const item = catalog.items.find((i) => i.id === itemId);
        return item ? { item, qty: q } : null;
      })
      .filter((x): x is { item: WarehouseItem; qty: number } => Boolean(x));
  }, [qtyMap, catalog.items]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (filledEntries.length === 0) return;
    setSaving(true);
    try {
      await createBatchInboundTxns(
        filledEntries.map(({ item, qty }) => ({
          date,
          warehouseId: item.warehouseId,
          itemId: item.id,
          itemName: item.name,
          unit: item.unit,
          zone: item.zone,
          qty,
          usagePlace: '정기 구매 입고',
          staffName,
          note: note.trim(),
        }))
      );
      onDone(`${filledEntries.length}개 품목 일괄 입고가 완료되었습니다.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              월간 정기 물품 일괄 입고
            </h3>
            <p className="text-[11px] text-slate-500">
              구매 반입된 품목의 입고 수량만 입력한 뒤 한 번에 저장하세요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 flex flex-col overflow-hidden text-xs"
        >
          <div className="p-4 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
            <select
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              className="h-9 px-2.5 font-semibold bg-slate-50 border border-slate-300 rounded-lg"
            >
              {catalog.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="h-9 px-2.5 font-mono tabular-nums border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="입고 비고"
              className="h-9 px-2.5 border border-slate-300 rounded-lg"
            />
            <div className="sm:col-span-3 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="품명 또는 보관장소 필터..."
                className="w-full h-9 pl-8 pr-3 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                해당 창고에 등록된 품목이 없습니다. 먼저 신규 품목을 등록해 주세요.
              </div>
            ) : (
              items.map((it) => {
                const v = qtyMap[it.id] ?? 0;
                return (
                  <div
                    key={it.id}
                    className={`px-4 py-2 flex items-center justify-between gap-3 ${
                      v > 0 ? 'bg-emerald-50/50' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {it.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {it.zone} · 단위: {it.unit}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={9999}
                        value={v === 0 ? '' : v}
                        placeholder="0"
                        onChange={(e) => {
                          const num = Math.max(
                            0,
                            parseInt(e.target.value, 10) || 0
                          );
                          setQtyMap((prev) => ({ ...prev, [it.id]: num }));
                        }}
                        className="w-20 h-8 px-2 text-right font-mono tabular-nums font-bold bg-white border border-slate-300 rounded-md"
                      />
                      <span className="w-8 text-slate-500">{it.unit}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
            <span className="font-semibold text-slate-700">
              입력된 품목:{' '}
              <strong className="text-emerald-700 tabular-nums">
                {filledEntries.length}개
              </strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving || filledEntries.length === 0}
                className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-45"
              >
                {saving
                  ? '일괄 저장 중...'
                  : `${filledEntries.length}개 품목 일괄 입고`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
