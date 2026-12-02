import React, { useMemo, useState } from 'react';
import { Clock, Search, X } from 'lucide-react';
import type {
  StudentWorkerDay,
  StudentWorkerEntry,
  StudentWorkersPayload,
} from '../types/portal';
import { formatKoreanDate } from '../utils/csvParser';

interface StudentWorkersViewProps {
  data: StudentWorkersPayload;
  todayIso?: string;
  isEditor: boolean;
  registeredStudentWorkers?: string[];
  onSave: (next: StudentWorkersPayload) => Promise<void>;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const StudentWorkersView: React.FC<StudentWorkersViewProps> = ({
  data,
  todayIso,
  isEditor,
  registeredStudentWorkers = [],
  onSave,
}) => {
  const [selectedMonthId, setSelectedMonthId] = useState<string>(() => {
    if (todayIso) {
      const ym = todayIso.slice(0, 7);
      const matched = data.months.find((m) =>
        m.weeks.some((w) => w.days.some((d) => d.isoDate.startsWith(ym)))
      );
      if (matched) return matched.id;
    }
    return data.months[0]?.id ?? '';
  });
  const [highlightStudent, setHighlightStudent] = useState('');
  const [editingDay, setEditingDay] = useState<{
    monthId: string;
    weekIndex: number;
    day: StudentWorkerDay;
    rawText: string;
  } | null>(null);

  const activeMonth = useMemo(
    () =>
      data.months.find((m) => m.id === selectedMonthId) ?? data.months[0],
    [data.months, selectedMonthId]
  );

  const studentCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeMonth) return [];
    for (const w of activeMonth.weeks) {
      for (const d of w.days) {
        for (const e of d.entries) {
          map.set(e.name, (map.get(e.name) ?? 0) + 1);
        }
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [activeMonth]);

  if (!activeMonth) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        근로장학생 일정 데이터가 없습니다.
      </div>
    );
  }

  const handleOpenEdit = (weekIndex: number, day: StudentWorkerDay) => {
    if (!isEditor) return;
    const rawText = day.isClosed
      ? '휴관'
      : day.entries
          .map((e) => (e.hours ? `${e.name}(${e.hours})` : e.name))
          .join('\n');
    setEditingDay({
      monthId: activeMonth.id,
      weekIndex,
      day,
      rawText,
    });
  };

  const handleSaveDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDay) return;
    const trimmed = editingDay.rawText.trim();
    let isClosed = false;
    const entries: StudentWorkerEntry[] = [];

    if (trimmed === '휴관') {
      isClosed = true;
    } else if (trimmed) {
      for (const line of trimmed.split(/\n|,/)) {
        const t = line.trim();
        if (!t) continue;
        const m = t.match(/^([^(]+)\(([^)]*)\)$/);
        if (m) {
          entries.push({ name: m[1].trim(), hours: m[2].trim() });
        } else {
          entries.push({ name: t, hours: '' });
        }
      }
    }

    const nextMonths = data.months.map((m) =>
      m.id === editingDay.monthId
        ? {
            ...m,
            weeks: m.weeks.map((w) =>
              w.weekIndex === editingDay.weekIndex
                ? {
                    ...w,
                    days: w.days.map((d) =>
                      d.isoDate === editingDay.day.isoDate
                        ? { ...d, isClosed, entries }
                        : d
                    ),
                  }
                : w
            ),
          }
        : m
    );

    await onSave({ ...data, months: nextMonths });
    setEditingDay(null);
  };

  return (
    <div className="space-y-6">
      {/* Month Switcher & Student Filter */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {data.months.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMonthId(m.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  activeMonth.id === m.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.title.replace(/^(광주시\s*)?시민체육(관|센터)\s*근로장학생\s*/, '')}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {studentCounts.map(([name, count]) => {
              const active = highlightStudent === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() =>
                    setHighlightStudent(active ? '' : name)
                  }
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {name} · {count}일
                </button>
              );
            })}

            <div className="relative w-40">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={highlightStudent}
                onChange={(e) => setHighlightStudent(e.target.value)}
                placeholder="이름 강조"
                aria-label="근로장학생 이름 검색"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>

        {/* Rules Notice */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-xs">
          <div className="lg:col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-3.5 whitespace-pre-line text-slate-700 leading-relaxed">
            <div className="font-bold text-slate-900 mb-1 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              근무 수칙 및 정비 보조 시간
            </div>
            {activeMonth.rulesNotice}
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-slate-700 space-y-1.5">
            <div className="font-bold text-slate-900">주말 운영 · 테니스장 상주시간</div>
            {activeMonth.weekendHoursNotice && (
              <div className="font-mono tabular-nums text-slate-600">
                {activeMonth.weekendHoursNotice}
              </div>
            )}
            {data.tennisStandbyRules.map((r, i) => (
              <div key={i} className="font-mono tabular-nums">
                <span className="font-semibold text-slate-800">{r.dayLabel}:</span>{' '}
                {r.timeLabel}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Weekly Calendar Grid */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="text-sm font-bold text-slate-900">
            {activeMonth.title}
          </h3>
          {isEditor && (
            <span className="text-xs text-slate-500">
              날짜 칸을 클릭하여 근무시간을 수정할 수 있습니다
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-center">
                {WEEKDAYS.map((w, idx) => (
                  <th
                    key={w}
                    className={`py-2.5 border-r border-slate-200 last:border-r-0 w-[14.28%] ${
                      idx === 0
                        ? 'text-rose-700'
                        : idx === 6
                        ? 'text-blue-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {w}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {activeMonth.weeks.map((week) => {
                const slots = Array.from({ length: 7 }, (_, dow) =>
                  week.days.find((d) => {
                    const [y, m, day] = d.isoDate.split('-').map(Number);
                    return new Date(y, m - 1, day).getDay() === dow;
                  })
                );

                return (
                  <tr key={week.weekIndex} className="align-top">
                    {slots.map((day, dow) => {
                      if (!day) {
                        return (
                          <td
                            key={`empty-${week.weekIndex}-${dow}`}
                            className="p-2.5 border-r border-slate-200 last:border-r-0 bg-slate-50/40 min-h-28"
                          />
                        );
                      }

                      const hasMatch =
                        highlightStudent.trim().length > 0 &&
                        day.entries.some((e) =>
                          e.name.includes(highlightStudent.trim())
                        );

                      return (
                        <td
                          key={day.isoDate}
                          onClick={() => handleOpenEdit(week.weekIndex, day)}
                          className={`p-2.5 border-r border-slate-200 last:border-r-0 min-h-28 transition-colors ${
                            day.isClosed
                              ? 'bg-rose-50/50'
                              : hasMatch
                              ? 'bg-blue-50/80 ring-1 ring-inset ring-blue-400'
                              : ''
                          } ${isEditor ? 'cursor-pointer hover:bg-blue-50/40' : ''}`}
                        >
                          <div
                            className={`text-xs font-mono tabular-nums font-bold mb-2 ${
                              dow === 0
                                ? 'text-rose-700'
                                : dow === 6
                                ? 'text-blue-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {day.isoDate.slice(5)}
                          </div>

                          {day.isClosed ? (
                            <div className="text-xs font-bold text-rose-700">
                              휴관
                            </div>
                          ) : day.entries.length > 0 ? (
                            <div className="space-y-1.5">
                              {day.entries.map((entry, idx) => {
                                const isHl =
                                  highlightStudent.trim().length > 0 &&
                                  entry.name.includes(highlightStudent.trim());
                                return (
                                  <div
                                    key={`${entry.name}-${idx}`}
                                    className={`text-xs rounded px-1.5 py-1 border ${
                                      isHl
                                        ? 'bg-blue-100 border-blue-300 text-blue-950 font-bold'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                    }`}
                                  >
                                    <div className="font-semibold">
                                      {entry.name}
                                    </div>
                                    {entry.hours && (
                                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                        {entry.hours}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-300">-</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {editingDay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  근로장학생 근무 수정
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatKoreanDate(editingDay.day.isoDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDay(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDay} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  근무자 및 시간 (한 줄에 한 명씩 입력, 또는 &ldquo;휴관&rdquo;)
                </label>
                <textarea
                  rows={5}
                  value={editingDay.rawText}
                  onChange={(e) =>
                    setEditingDay({ ...editingDay, rawText: e.target.value })
                  }
                  placeholder={`김민기(08:00~17:00)\n김하연(09:00~16:00)`}
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              {registeredStudentWorkers.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    등록된 근로장학생 빠른 추가 (직원별 조회·통계 연동)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {registeredStudentWorkers.map((studentName) => (
                      <button
                        key={studentName}
                        type="button"
                        onClick={() => {
                          const base =
                            editingDay.rawText.trim() === '휴관'
                              ? ''
                              : editingDay.rawText.trim();
                          const nextLine = `${studentName}(09:00~18:00)`;
                          setEditingDay({
                            ...editingDay,
                            rawText: base ? `${base}\n${nextLine}` : nextLine,
                          });
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap"
                      >
                        + {studentName}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingDay(null)}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
