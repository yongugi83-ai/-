import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Printer,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { ParsedScheduleData } from '../types/schedule';
import {
  decodeUploadedCsvBuffer,
  formatMonthLabel,
  getMonthRange,
  parseScheduleCsv,
} from '../utils/csvParser';

export type CsvModuleTarget =
  | 'work_schedule'
  | 'court_daily'
  | 'facility_events'
  | 'student_workers'
  | 'complaints'
  | 'training_status';

interface CsvManagerViewProps {
  currentData: ParsedScheduleData;
  availableMonths: string[];
  selectedMonth: string;
  onSelectMonth: (yearMonth: string) => void;
  isEditor: boolean;
  hasCustomEdits: boolean;
  onImportModuleCsv: (target: CsvModuleTarget, csvText: string) => Promise<void>;
  onExportCsv: (targetMonth?: string | 'all') => void;
  onResetOriginal: () => Promise<void>;
}

const SHEET_OPTIONS: Array<{
  id: CsvModuleTarget;
  label: string;
  hint: string;
}> = [
  {
    id: 'work_schedule',
    label: '직원 근무표 (월별·일일)',
    hint: '기존 광주시 시민체육센터 근무표 CSV 양식 (일자 행 기준, 월 1일~말일 단위 자동 정렬)',
  },
  {
    id: 'court_daily',
    label: '일일입장 코트 배정표',
    hint: '테니스 1~12코트, 배드민턴, 탁구, 다목적체육관, 강사 연락처 CSV',
  },
  {
    id: 'facility_events',
    label: '시설 행사 · 휴관 일정',
    hint: '양벌 테니스 돔, 다목적 체육관, 배드민턴, 탁구 월간 행사표 CSV',
  },
  {
    id: 'student_workers',
    label: '(시민) 근로장학생 근무일정표',
    hint: '근로장학생 월별 근무일정표 CSV',
  },
  {
    id: 'complaints',
    label: '민원접수처리부',
    hint: '민원접수처리부 CSV (민원인 개인정보는 자동 제외)',
  },
  {
    id: 'training_status',
    label: '필수 교육 이수 현황',
    hint: '직원별 필수 교육 과정 및 수료/미수료 현황 CSV',
  },
];

export const CsvManagerView: React.FC<CsvManagerViewProps> = ({
  currentData,
  availableMonths,
  selectedMonth,
  onSelectMonth,
  isEditor,
  hasCustomEdits,
  onImportModuleCsv,
  onExportCsv,
  onResetOriginal,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedTarget, setSelectedTarget] =
    useState<CsvModuleTarget>('work_schedule');
  const [pasteValue, setPasteValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const monthRange = useMemo(
    () => getMonthRange(selectedMonth),
    [selectedMonth]
  );

  const applyCsvCandidate = async (rawText: string, sourceLabel: string) => {
    if (!isEditor) return;
    setBusy(true);
    try {
      if (selectedTarget === 'work_schedule') {
        const parsed = parseScheduleCsv(rawText);
        if (parsed.weeks.length === 0 || parsed.allDays.length === 0) {
          setFeedback({
            type: 'error',
            message:
              '근무표 날짜("일자" 행)를 인식할 수 없습니다. 광주시 시민체육센터 근무표 CSV 양식인지 확인해 주세요.',
          });
          return;
        }
      }
      await onImportModuleCsv(selectedTarget, rawText);
      const targetMeta = SHEET_OPTIONS.find((s) => s.id === selectedTarget);
      setFeedback({
        type: 'success',
        message: `${sourceLabel} 데이터를 [${targetMeta?.label ?? ''}] 시트에 반영하고 실시간 DB에 저장했습니다.`,
      });
      setPasteValue('');
    } catch {
      setFeedback({
        type: 'error',
        message: 'CSV 파일을 해석하거나 저장하는 중 오류가 발생했습니다.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const decoded = decodeUploadedCsvBuffer(buffer);
    await applyCsvCandidate(decoded, file.name);
    e.target.value = '';
  };

  const selectedMeta =
    SHEET_OPTIONS.find((s) => s.id === selectedTarget) ?? SHEET_OPTIONS[0];

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Export & Print (Available to everyone) */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 h-fit">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              근무표 내보내기 및 인쇄 (월 단위)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              매월 1일부터 말일까지 월 단위로 근무표를 엑셀 호환 CSV 파일로 내려받거나 인쇄할 수 있습니다.
            </p>
          </div>

          <div>
            <label
              htmlFor="csv-month-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              내보내기 대상 월 선택
            </label>
            <select
              id="csv-month-select"
              value={selectedMonth}
              onChange={(e) => onSelectMonth(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
            >
              {availableMonths.map((ym) => {
                const r = getMonthRange(ym);
                return (
                  <option key={ym} value={ym}>
                    {formatMonthLabel(ym)} ({r.start} ~ {r.end})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-slate-500">기준 월 기간 (1일~말일)</div>
              <div className="font-mono tabular-nums font-bold text-slate-900 mt-1">
                {monthRange.start} ~ {monthRange.end}
              </div>
            </div>
            <div>
              <div className="text-slate-500">전체 등록 규모</div>
              <div className="font-mono tabular-nums font-bold text-slate-900 mt-1">
                {availableMonths.length}개월 · {currentData.allDays.length}일
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onExportCsv(selectedMonth)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              <Download className="w-4 h-4" />
              {monthRange.month}월 근무표 CSV 다운로드
            </button>

            {availableMonths.length > 1 && (
              <button
                type="button"
                onClick={() => onExportCsv('all')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Download className="w-4 h-4" />
                전체 월 CSV 다운로드
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Printer className="w-4 h-4" />
              인쇄하기
            </button>

            {isEditor && hasCustomEdits && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await onResetOriginal();
                  setFeedback({
                    type: 'success',
                    message: '최초 첨부된 원본 근무표 데이터로 복원되었습니다.',
                  });
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                첨부 원본으로 초기화
              </button>
            )}
          </div>
        </section>

        {/* Upload New CSV (Editors Only) */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              시트별 CSV 파일 일괄 갱신 (관리자 전용)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              업데이트할 시트를 선택한 뒤 CSV 파일을 올리면 모든 직원 화면이 실시간으로 갱신됩니다. (UTF-8 및 엑셀 EUC-KR 자동 인식)
            </p>
          </div>

          {!isEditor ? (
            <div className="p-8 border border-slate-200 rounded-xl bg-slate-50 text-center space-y-2">
              <Lock className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-sm font-bold text-slate-700">
                조회 전용 모드입니다
              </div>
              <p className="text-xs text-slate-500">
                CSV 업로드 및 데이터 수정은 메인 관리자 또는 지정된 부관리자 로그인 시에만 사용할 수 있습니다.
              </p>
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="csv-target-select"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  업데이트 대상 시트 선택
                </label>
                <select
                  id="csv-target-select"
                  value={selectedTarget}
                  onChange={(e) =>
                    setSelectedTarget(e.target.value as CsvModuleTarget)
                  }
                  className="w-full px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {SHEET_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {selectedMeta.hint}
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />

              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-7 px-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50/60 hover:bg-slate-50 hover:border-blue-400 transition-colors flex flex-col items-center justify-center gap-2 text-center disabled:opacity-50"
              >
                <FileSpreadsheet className="w-7 h-7 text-blue-700" />
                <div className="text-sm font-semibold text-slate-800">
                  클릭하여 [{selectedMeta.label}] CSV 파일 선택
                </div>
                <div className="text-xs text-slate-500">
                  구글 스프레드시트/엑셀에서 &ldquo;CSV(쉼표로 분리)&rdquo;로 저장한 파일 지원
                </div>
              </button>

              <div className="pt-2">
                <label
                  htmlFor="csv-paste-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  또는 CSV 텍스트 직접 붙여넣기
                </label>
                <textarea
                  id="csv-paste-input"
                  rows={4}
                  value={pasteValue}
                  onChange={(e) => setPasteValue(e.target.value)}
                  placeholder="선택한 시트의 CSV 내용을 여기에 붙여넣으세요..."
                  className="w-full px-3 py-2 text-xs font-mono text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    disabled={!pasteValue.trim() || busy}
                    onClick={() => void applyCsvCandidate(pasteValue, '직접 입력')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    선택 시트에 적용
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Meeting Proposal Download */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-blue-50 text-blue-700 shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              실무 도입 미팅용 제안서 (Word 문서)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              광주도시관리공사 로고, 주요 기능 요약, 기대 효과, 시범 도입 일정 및 미팅 체크리스트가 정리된 워드(.docx) 파일입니다.
            </p>
          </div>
        </div>
        <a
          href="/civic-center-proposal.docx"
          download="광주시_시민체육센터_통합운영포털_도입제안서.docx"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          제안서 워드(.docx) 다운로드
        </a>
      </section>
    </div>
  );
};
