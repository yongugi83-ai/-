import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ComplaintRecord, ComplaintsPayload } from '../types/portal';

interface ComplaintsViewProps {
  data: ComplaintsPayload;
  isEditor: boolean;
  onSave: (next: ComplaintsPayload) => Promise<void>;
}

export const ComplaintsView: React.FC<ComplaintsViewProps> = ({
  data,
  isEditor,
  onSave,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | '처리완료' | '처리중'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [selectedRecord, setSelectedRecord] = useState<ComplaintRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<ComplaintRecord | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const years = useMemo(() => {
    const set = new Set<string>();
    for (const r of data.records) {
      const m = r.monthGroup.match(/^(\d{4}년)/);
      if (m) set.add(m[1]);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data.records]);

  const monthGroups = useMemo(() => {
    const set = new Set<string>();
    for (const r of data.records) {
      if (!r.monthGroup) continue;
      if (yearFilter !== 'all' && !r.monthGroup.startsWith(yearFilter)) continue;
      set.add(r.monthGroup);
    }
    return Array.from(set);
  }, [data.records, yearFilter]);

  const types = useMemo(() => {
    const set = new Set<string>();
    for (const r of data.records) {
      if (r.type) set.add(r.type);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [data.records]);

  const stats = useMemo(() => {
    const total = data.records.length;
    const completed = data.records.filter((r) => r.status === '처리완료').length;
    const pending = total - completed;
    return { total, completed, pending };
  }, [data.records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.records.filter((r) => {
      if (yearFilter !== 'all' && !r.monthGroup.startsWith(yearFilter)) {
        return false;
      }
      if (monthFilter !== 'all' && r.monthGroup !== monthFilter) {
        return false;
      }
      if (statusFilter !== 'all' && r.status !== statusFilter) {
        return false;
      }
      if (typeFilter !== 'all' && r.type !== typeFilter) {
        return false;
      }
      if (q) {
        const hay = `${r.receiptNo} ${r.category} ${r.type} ${r.content} ${r.resolution} ${r.assignee}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.records, yearFilter, monthFilter, statusFilter, typeFilter, searchQuery]);

  const openCreateModal = () => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    setIsCreating(true);
    setEditingRecord({
      id: `cmp-${Date.now()}`,
      monthGroup: `${yyyy}년 ${today.getMonth() + 1}월`,
      receiptNo: String(data.records.length + 1),
      receiptDate: `${yyyy}-${mm}-${dd}`,
      department: '광주시 시민체육센터',
      dueLimit: '',
      method: '전화/현장',
      type: '단순민원',
      category: '시설',
      content: '',
      resolution: '',
      resolvedDate: '',
      processingDays: '',
      assignee: '',
      status: '처리중',
    });
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !editingRecord.content.trim()) return;

    const normalized: ComplaintRecord = {
      ...editingRecord,
      status: editingRecord.resolution.trim() || editingRecord.resolvedDate.trim()
        ? editingRecord.status
        : editingRecord.status,
    };

    const nextRecords = isCreating
      ? [normalized, ...data.records]
      : data.records.map((r) => (r.id === normalized.id ? normalized : r));

    await onSave({ records: nextRecords });
    setEditingRecord(null);
    setIsCreating(false);
    if (selectedRecord?.id === normalized.id) {
      setSelectedRecord(normalized);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    await onSave({
      records: data.records.filter((r) => r.id !== id),
    });
    setConfirmDeleteId(null);
    if (selectedRecord?.id === id) {
      setSelectedRecord(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <section className="grid grid-cols-3 divide-x divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">누적 접수 민원</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {stats.total}건
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">처리 완료</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {stats.completed}건
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">처리 중 · 확인 필요</div>
          <div className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1">
            {stats.pending}건
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="연도 선택"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setMonthFilter('all');
              }}
              className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">전체 연도</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              aria-label="월 선택"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">전체 월</option>
              {monthGroups.map((mg) => (
                <option key={mg} value={mg}>
                  {mg}
                </option>
              ))}
            </select>

            <select
              aria-label="민원 유형 선택"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">전체 유형</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', '처리완료', '처리중'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? '전체 상태' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="민원내용·처리결과·담당자 검색"
                aria-label="민원 검색"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {isEditor && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                새 민원 등록
              </button>
            )}
          </div>
        </div>

        <div className="text-xs text-slate-500">
          민원인 개인정보는 비공개 처리되었으며, 항목을 클릭하면 전체 민원 내용과 처리 답변을 확인할 수 있습니다. (검색 결과{' '}
          <span className="font-mono tabular-nums font-bold text-slate-800">
            {filteredRecords.length}
          </span>
          건)
        </div>
      </section>

      {/* Table (PC) / Cards (Mobile) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4 whitespace-nowrap">접수일 · 월</th>
                <th className="py-3 px-3 whitespace-nowrap">유형 · 분류</th>
                <th className="py-3 px-4">민원 내용</th>
                <th className="py-3 px-4">처리 결과 요약</th>
                <th className="py-3 px-3 whitespace-nowrap">담당자</th>
                <th className="py-3 px-4 whitespace-nowrap">상태</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.map((rec) => (
                <tr
                  key={rec.id}
                  onClick={() => setSelectedRecord(rec)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors align-top"
                >
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-mono tabular-nums font-semibold text-slate-900">
                      {rec.receiptDate || rec.monthGroup}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      No.{rec.receiptNo} · {rec.method || '접수'}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-800">
                      {rec.type || '-'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {rec.category || '-'}
                    </div>
                  </td>
                  <td className="py-3 px-4 max-w-md">
                    <p className="text-slate-800 line-clamp-2 leading-relaxed">
                      {rec.content}
                    </p>
                  </td>
                  <td className="py-3 px-4 max-w-md">
                    <p className="text-slate-600 line-clamp-2 leading-relaxed">
                      {rec.resolution || '답변 대기 중'}
                    </p>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap font-medium text-slate-800">
                    {rec.assignee || '-'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {rec.status === '처리완료' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        처리완료
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Clock className="w-3.5 h-3.5" />
                        처리중
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {filteredRecords.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    조건에 해당하는 민원 기록이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile List */}
        <div className="md:hidden divide-y divide-slate-200">
          {filteredRecords.map((rec) => (
            <button
              key={rec.id}
              type="button"
              onClick={() => setSelectedRecord(rec)}
              className="w-full text-left p-4 hover:bg-slate-50 space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {rec.receiptDate || rec.monthGroup} · {rec.type || '민원'}
                </span>
                <span
                  className={`font-semibold ${
                    rec.status === '처리완료'
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {rec.status}
                </span>
              </div>
              <p className="text-xs text-slate-800 line-clamp-2 leading-relaxed">
                {rec.content}
              </p>
              <div className="text-[11px] text-slate-500 flex items-center justify-between">
                <span>담당: {rec.assignee || '미지정'}</span>
                <span>{rec.category}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Detail Drawer / Modal */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  {selectedRecord.monthGroup} · 접수번호 {selectedRecord.receiptNo} ·{' '}
                  {selectedRecord.receiptDate}
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-0.5">
                  {selectedRecord.type || '민원'} ({selectedRecord.category || '기타'})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRecord(null);
                  setConfirmDeleteId(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <div className="text-slate-500">접수 경로</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedRecord.method || '-'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">담당자</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedRecord.assignee || '-'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">처리 일자</div>
                  <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {selectedRecord.resolvedDate || '-'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">처리 상태</div>
                  <div
                    className={`font-bold mt-0.5 ${
                      selectedRecord.status === '처리완료'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {selectedRecord.status}
                  </div>
                </div>
              </div>

              <div>
                <div className="font-bold text-slate-800 mb-1.5">민원 접수 내용</div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg whitespace-pre-line text-slate-800 leading-relaxed">
                  {selectedRecord.content}
                </div>
              </div>

              <div>
                <div className="font-bold text-slate-800 mb-1.5">처리 및 답변 내용</div>
                <div className="p-4 bg-blue-50/40 border border-blue-200 rounded-lg whitespace-pre-line text-slate-800 leading-relaxed">
                  {selectedRecord.resolution || '아직 등록된 처리 내용이 없습니다.'}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              {isEditor ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreating(false);
                      setEditingRecord({ ...selectedRecord });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    내용 · 답변 수정
                  </button>
                  {confirmDeleteId === selectedRecord.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDeleteRecord(selectedRecord.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700"
                      >
                        삭제 확인
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                      >
                        취소
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedRecord.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      삭제
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-xs text-slate-400">조회 전용 모드</span>
              )}

              <button
                type="button"
                onClick={() => {
                  setSelectedRecord(null);
                  setConfirmDeleteId(null);
                }}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal (Editors Only) */}
      {editingRecord && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {isCreating ? '새 민원 등록' : '민원 처리 내역 수정'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setIsCreating(false);
                }}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSaveRecord}
              className="p-5 overflow-y-auto space-y-4 text-xs"
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    접수일
                  </label>
                  <input
                    type="text"
                    value={editingRecord.receiptDate}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        receiptDate: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    민원 유형
                  </label>
                  <input
                    type="text"
                    value={editingRecord.type}
                    onChange={(e) =>
                      setEditingRecord({ ...editingRecord, type: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    분류
                  </label>
                  <input
                    type="text"
                    value={editingRecord.category}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        category: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    담당자
                  </label>
                  <input
                    type="text"
                    value={editingRecord.assignee}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        assignee: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    처리 완료일
                  </label>
                  <input
                    type="text"
                    value={editingRecord.resolvedDate}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        resolvedDate: e.target.value,
                      })
                    }
                    placeholder="2026-11-26"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    처리 상태
                  </label>
                  <select
                    value={editingRecord.status}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        status: e.target.value as '처리완료' | '처리중',
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="처리중">처리중</option>
                    <option value="처리완료">처리완료</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  민원 접수 내용
                </label>
                <textarea
                  rows={4}
                  required
                  value={editingRecord.content}
                  onChange={(e) =>
                    setEditingRecord({
                      ...editingRecord,
                      content: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  처리 결과 · 답변 내용
                </label>
                <textarea
                  rows={4}
                  value={editingRecord.resolution}
                  onChange={(e) =>
                    setEditingRecord({
                      ...editingRecord,
                      resolution: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditingRecord(null);
                    setIsCreating(false);
                  }}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  저장하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
