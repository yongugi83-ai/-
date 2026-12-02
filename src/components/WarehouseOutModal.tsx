import React, { useMemo, useState } from 'react';
import { Minus, PackageMinus, Plus, Search, X } from 'lucide-react';
import type {
  WarehouseCatalogPayload,
  WarehouseItem,
  WarehouseTxnRecord,
  WorkLogTeamId,
} from '../types/portal';
import {
  computeWarehouseStocks,
  USAGE_PLACE_PRESETS,
} from '../data/warehouseAndWorkLogData';

interface WarehouseOutModalProps {
  catalog: WarehouseCatalogPayload;
  txns: WarehouseTxnRecord[];
  defaultDate: string;
  defaultWarehouseId?: string;
  defaultItemId?: string;
  defaultTeamId?: WorkLogTeamId | '';
  staffName: string;
  photoMap?: Map<string, string>;
  onClose: () => void;
  onSubmit: (payload: {
    date: string;
    warehouseId: string;
    item: WarehouseItem;
    qty: number;
    usagePlace: string;
    teamId: string;
    note: string;
  }) => Promise<void>;
}

export const WarehouseOutModal: React.FC<WarehouseOutModalProps> = ({
  catalog,
  txns,
  defaultDate,
  defaultWarehouseId,
  defaultItemId,
  defaultTeamId = '',
  staffName,
  photoMap,
  onClose,
  onSubmit,
}) => {
  const activeItems = useMemo(
    () => catalog.items.filter((i) => i.active !== false),
    [catalog.items]
  );

  const initialItem = useMemo(
    () => activeItems.find((i) => i.id === defaultItemId) ?? null,
    [activeItems, defaultItemId]
  );

  const [date, setDate] = useState(defaultDate);
  const [warehouseId, setWarehouseId] = useState<string>(
    initialItem?.warehouseId ?? defaultWarehouseId ?? 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string>(
    initialItem?.id ?? ''
  );
  const [qty, setQty] = useState<number>(1);
  const [usagePlace, setUsagePlace] = useState<string>('남자화장실(실내)');
  const [customPlace, setCustomPlace] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stockMap = useMemo(
    () => computeWarehouseStocks(activeItems, txns, date.slice(0, 7)),
    [activeItems, txns, date]
  );

  const warehouseNameMap = useMemo(() => {
    const map = new Map<string, string>();
    catalog.warehouses.forEach((w) => map.set(w.id, w.name));
    return map;
  }, [catalog.warehouses]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (warehouseId !== 'all' && item.warehouseId !== warehouseId) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.zone.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q)
      );
    });
  }, [activeItems, warehouseId, searchQuery]);

  const selectedItem = useMemo(
    () => activeItems.find((i) => i.id === selectedItemId) ?? null,
    [activeItems, selectedItemId]
  );

  const selectedStock = selectedItem
    ? stockMap.get(selectedItem.id)?.currentStock ?? 0
    : 0;

  const effectivePlace =
    usagePlace === '__custom__' ? customPlace.trim() : usagePlace;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedItem) {
      setErrorMsg('반출할 물품을 선택해 주세요.');
      return;
    }
    if (!Number.isInteger(qty) || qty < 1) {
      setErrorMsg('수량은 1 이상의 정수로 입력해 주세요.');
      return;
    }
    if (qty > selectedStock) {
      setErrorMsg(
        `현재 재고(${selectedStock}${selectedItem.unit})보다 많이 반출할 수 없습니다.`
      );
      return;
    }
    if (!effectivePlace) {
      setErrorMsg('사용처를 선택하거나 직접 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        date,
        warehouseId: selectedItem.warehouseId,
        item: selectedItem,
        qty,
        usagePlace: effectivePlace,
        teamId: defaultTeamId,
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '반출 등록 중 오류가 발생했습니다.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="창고 물품 반출 등록"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2">
            <PackageMinus className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              창고 물품 반출 등록
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">
                반출 일자
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full h-10 px-3 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-700">
                반출 담당자
              </label>
              <div className="h-10 px-3 flex items-center text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg">
                {staffName || '로그인 직원'}
              </div>
            </div>
          </div>

          {/* Warehouse & Item Picker */}
          {!initialItem ? (
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="창고 선택"
                  value={warehouseId}
                  onChange={(e) => {
                    setWarehouseId(e.target.value);
                    setSelectedItemId('');
                  }}
                  className="h-10 px-2.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="all">전체 창고 (5개소)</option>
                  {catalog.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="품명 또는 보관장소 검색 (예: 휴지, 핸드타올, 락스)"
                    className="w-full h-10 pl-8 pr-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg max-h-44 overflow-y-auto divide-y divide-slate-100">
                {filteredItems.length === 0 ? (
                  <div className="p-4 text-center text-slate-500">
                    조건에 맞는 재고 품목이 없습니다.
                  </div>
                ) : (
                  filteredItems.map((item) => {
                    const st = stockMap.get(item.id)?.currentStock ?? 0;
                    const isPicked = selectedItemId === item.id;
                    const disabled = st <= 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setSelectedItemId(item.id);
                          setQty(1);
                        }}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                          isPicked
                            ? 'bg-blue-50 text-blue-950'
                            : disabled
                            ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                            : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {photoMap?.get(item.id) && (
                            <img
                              src={photoMap.get(item.id)}
                              alt={item.name}
                              className="w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0 bg-slate-100"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold truncate">
                              {item.name}
                              <span className="font-normal text-slate-500 ml-1">
                                ({item.unit})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {warehouseNameMap.get(item.warehouseId)} · {item.zone}
                              {item.note ? ` · ${item.note}` : ''}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-mono tabular-nums font-bold shrink-0 ${
                            st <= 0
                              ? 'text-rose-600'
                              : st <= item.minStock
                              ? 'text-amber-700'
                              : 'text-slate-900'
                          }`}
                        >
                          잔고 {st}
                          {item.unit}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                {photoMap?.get(initialItem.id) && (
                  <img
                    src={photoMap.get(initialItem.id)}
                    alt={initialItem.name}
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {initialItem.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {warehouseNameMap.get(initialItem.warehouseId)} · {initialItem.zone}
                    {initialItem.note ? ` · ${initialItem.note}` : ''}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[11px] text-slate-500">현재 재고</div>
                <div className="text-sm font-mono tabular-nums font-bold text-slate-900">
                  {selectedStock} {initialItem.unit}
                </div>
              </div>
            </div>
          )}

          {/* Quantity */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700">반출 수량</label>
              {selectedItem && (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  반출 후 예상 잔고:{' '}
                  <strong className="text-slate-900">
                    {Math.max(0, selectedStock - qty)}
                    {selectedItem.unit}
                  </strong>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                className="h-10 w-10 inline-flex items-center justify-center border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700"
                aria-label="수량 1 감소"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={1}
                max={Math.max(1, selectedStock)}
                value={qty}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setQty(Number.isNaN(v) ? 1 : Math.max(1, v));
                }}
                className="w-24 h-10 px-3 text-center text-sm font-mono tabular-nums font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={() =>
                  setQty((prev) =>
                    selectedStock > 0 ? Math.min(selectedStock, prev + 1) : prev + 1
                  )
                }
                className="h-10 w-10 inline-flex items-center justify-center border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700"
                aria-label="수량 1 증가"
              >
                <Plus className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold text-slate-600">
                {selectedItem?.unit ?? '개'}
              </span>
            </div>
          </div>

          {/* Usage Place Presets */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700">
              사용처 선택
            </label>
            <div className="flex flex-wrap gap-1.5">
              {USAGE_PLACE_PRESETS.map((place) => {
                const active = usagePlace === place;
                return (
                  <button
                    key={place}
                    type="button"
                    onClick={() => setUsagePlace(place)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {place}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setUsagePlace('__custom__')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  usagePlace === '__custom__'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                직접 입력
              </button>
            </div>
            {usagePlace === '__custom__' && (
              <input
                type="text"
                maxLength={60}
                value={customPlace}
                onChange={(e) => setCustomPlace(e.target.value)}
                placeholder="사용처를 직접 입력하세요 (예: 다목적체육관, 기계실)"
                className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 mt-1.5"
              />
            )}
          </div>

          {/* Note */}
          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">
              비고 (선택)
            </label>
            <input
              type="text"
              maxLength={160}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="예: 오전 보충, 코트 청소 교체용"
              className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedItem || selectedStock <= 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-45"
            >
              {submitting ? '저장 중...' : '반출 등록 및 재고 차감'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
