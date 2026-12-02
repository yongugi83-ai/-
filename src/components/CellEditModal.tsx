import React, { useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { CellData, RosterGroup } from '../types/schedule';
import { formatKoreanDate, parseAssignmentCell, serializeCellEntries } from '../utils/csvParser';

export interface EditCellTarget {
  isoDate: string;
  fieldKey:
    | 'duty'
    | 'facilityRegular'
    | 'deskStaggeredAm'
    | 'deskStaggeredPm'
    | 'deskRegular'
    | 'cleaningStaggeredAm'
    | 'cleaningStaggeredPm'
    | 'cleaningRegular';
  fieldLabel: string;
  cell: CellData;
  suggestedStaff: string[];
}

interface CellEditModalProps {
  target: EditCellTarget;
  roster?: RosterGroup;
  onClose: () => void;
  onSave: (isoDate: string, fieldKey: EditCellTarget['fieldKey'], nextCell: CellData) => void;
}

const QUICK_NOTES = ['10:00~19:00', '10:00~18:00', '09:00~18:00', '08:30~18:00', '~13:30', '공가'];

export const CellEditModal: React.FC<CellEditModalProps> = ({
  target,
  roster,
  onClose,
  onSave,
}) => {
  const [textValue, setTextValue] = useState<string>(() => serializeCellEntries(target.cell));
  const [showAllStaff, setShowAllStaff] = useState(false);

  const parsedPreview = parseAssignmentCell(textValue);

  const allStaffPool = useMemo(() => {
    if (!roster) return target.suggestedStaff;
    const set = new Set<string>([
      ...target.suggestedStaff,
      ...roster.facilityDuty,
      ...(roster.electricalDuty ?? []),
      ...roster.desk,
      ...roster.cleaning,
      ...(roster.generalAdmin ?? []),
      ...(roster.studentWorkers ?? []),
    ]);
    return Array.from(set);
  }, [roster, target.suggestedStaff]);

  const displayedPool = showAllStaff ? allStaffPool : target.suggestedStaff;

  const handleToggleStaff = (staffName: string) => {
    const current = parseAssignmentCell(textValue);
    if (current.isClosed) {
      setTextValue(staffName);
      return;
    }
    const exists = current.entries.some((e) => e.name === staffName);
    if (exists) {
      const nextEntries = current.entries.filter((e) => e.name !== staffName);
      setTextValue(
        nextEntries.map((e) => (e.note ? `${e.name}(${e.note})` : e.name)).join(', ')
      );
    } else {
      const nextEntries = [...current.entries, { name: staffName }];
      setTextValue(
        nextEntries.map((e) => (e.note ? `${e.name}(${e.note})` : e.name)).join(', ')
      );
    }
  };

  const handleRemoveEntryAt = (index: number) => {
    const current = parseAssignmentCell(textValue);
    const nextEntries = current.entries.filter((_, idx) => idx !== index);
    setTextValue(
      nextEntries.map((e) => (e.note ? `${e.name}(${e.note})` : e.name)).join(', ')
    );
  };

  const handleApplyNoteToLast = (note: string) => {
    const current = parseAssignmentCell(textValue);
    if (current.entries.length === 0) return;
    const nextEntries = current.entries.map((e, idx) =>
      idx === current.entries.length - 1 ? { ...e, note } : e
    );
    setTextValue(
      nextEntries.map((e) => (e.note ? `${e.name}(${e.note})` : e.name)).join(', ')
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(target.isoDate, target.fieldKey, parseAssignmentCell(textValue));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
      <div
        className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden max-h-[90vh] flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cell-edit-title"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 id="cell-edit-title" className="text-base font-bold text-slate-900">
              근무자 배정 관리 (입력 · 수정 · 삭제)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {formatKoreanDate(target.isoDate)} · {target.fieldLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label
              htmlFor="shift-cell-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              배정 인원 및 특이사항 (쉼표 또는 줄바꿈으로 직접 입력/수정)
            </label>
            <textarea
              id="shift-cell-input"
              rows={2}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder="예: 조동철(10:00~19:00) 또는 김수인, 이미영(~13:30) 또는 휴관"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {/* Currently assigned workers with individual delete */}
          {parsedPreview.entries.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-slate-600 mb-1.5">
                현재 배정된 근무자 (개별 삭제 가능)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {parsedPreview.entries.map((entry, idx) => (
                  <div
                    key={`${entry.name}-${idx}`}
                    className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md border text-xs font-semibold ${
                      entry.isLeave
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-blue-50 border-blue-200 text-blue-900'
                    }`}
                  >
                    <span>
                      {entry.name}
                      {entry.note ? `(${entry.note})` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveEntryAt(idx)}
                      aria-label={`${entry.name} 배정 삭제`}
                      className="p-0.5 rounded hover:bg-white/70 text-slate-500 hover:text-rose-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600">
                {showAllStaff ? '전체 직원 빠른 선택' : '해당 파트 인원 빠른 선택'}
              </span>
              {roster && allStaffPool.length > target.suggestedStaff.length && (
                <button
                  type="button"
                  onClick={() => setShowAllStaff((prev) => !prev)}
                  className="text-[11px] font-semibold text-blue-700 hover:text-blue-800"
                >
                  {showAllStaff ? '해당 파트만 보기' : '전체 부서 직원 보기'}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {displayedPool.map((name) => {
                const selected = parsedPreview.entries.some((e) => e.name === name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleToggleStaff(name)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setTextValue(parsedPreview.isClosed ? '' : '휴관')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  parsedPreview.isClosed
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                }`}
              >
                휴관 처리
              </button>
              <button
                type="button"
                onClick={() => setTextValue('')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                전체 비우기
              </button>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-600 mb-2">
              마지막 인원에 근무시간 · 상태 메모 적용
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_NOTES.map((note) => (
                <button
                  key={note}
                  type="button"
                  disabled={parsedPreview.entries.length === 0}
                  onClick={() => handleApplyNoteToLast(note)}
                  className="px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                >
                  {note}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              취소
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
            >
              변경 저장
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
