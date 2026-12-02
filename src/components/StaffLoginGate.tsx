import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import type { ParsedScheduleData } from '../types/schedule';
import { PWAInstallButton } from './PWAInstallButton';

interface StaffLoginGateProps {
  roster: ParsedScheduleData['roster'];
  extraStaffNames: string[];
  authError: string | null;
  onLoginStaff: (
    staffName: string,
    pin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onLoginGoogle: () => Promise<void>;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15_000;

export const StaffLoginGate: React.FC<StaffLoginGateProps> = ({
  roster,
  extraStaffNames,
  authError,
  onLoginStaff,
  onLoginGoogle,
}) => {
  const [selectedName, setSelectedName] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [failedCount, setFailedCount] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number>(0);

  const groupedNames = useMemo(() => {
    const used = new Set<string>();
    const dedup = (arr: string[]) => {
      const out: string[] = [];
      for (const raw of arr) {
        const clean = raw.replace(/\s+/g, ' ').trim();
        const key = clean.replace(/\s+/g, '');
        if (clean && !used.has(key)) {
          used.add(key);
          out.push(clean);
        }
      }
      return out;
    };

    const facility = dedup(roster.facilityDuty);
    const electricalDuty = dedup(roster.electricalDuty ?? []);
    const desk = dedup(roster.desk);
    const cleaning = dedup(roster.cleaning);
    const generalAdmin = dedup(roster.generalAdmin ?? []);
    const studentWorkers = dedup(roster.studentWorkers ?? []);
    const others = dedup(extraStaffNames).sort((a, b) => a.localeCompare(b, 'ko'));

    return {
      facility,
      electricalDuty,
      desk,
      cleaning,
      generalAdmin,
      studentWorkers,
      others,
    };
  }, [roster, extraStaffNames]);

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const now = Date.now();
    if (lockedUntil > now) {
      const remainSec = Math.ceil((lockedUntil - now) / 1000);
      setFormError(`로그인 시도가 너무 많습니다. ${remainSec}초 후 다시 시도해 주세요.`);
      return;
    }

    if (!selectedName.trim()) {
      setFormError('본인 이름을 선택해 주세요.');
      return;
    }
    if (!pin.trim()) {
      setFormError('비밀번호를 입력해 주세요. (최초 비밀번호: 0000)');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onLoginStaff(selectedName, pin);
      if (!res.ok) {
        const nextFail = failedCount + 1;
        if (nextFail >= MAX_FAILED_ATTEMPTS) {
          setFailedCount(0);
          setLockedUntil(Date.now() + LOCKOUT_MS);
          setFormError(
            '비밀번호를 5회 잘못 입력했습니다. 15초 후 다시 시도해 주세요.'
          );
        } else {
          setFailedCount(nextFail);
          setFormError(res.error ?? '로그인에 실패했습니다.');
        }
      } else {
        setFailedCount(0);
        setPin('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setFormError(null);
    setGoogleLoading(true);
    try {
      await onLoginGoogle();
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        {/* Brand Header */}
        <div className="px-6 pt-7 pb-5 border-b border-slate-100 text-center space-y-2.5">
          <div className="flex justify-center">
            <img
              src="/assets/aistudio/image_6c46b955.png"
              alt="광주도시관리공사 로고"
              className="h-9 w-auto object-contain"
            />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              광주시 시민체육센터
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              통합 근무관리 포털 · 직원 및 관리자 로그인
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Staff Name + PIN Login Form */}
          <form onSubmit={handleStaffSubmit} className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <UserCheck className="w-4 h-4 text-blue-700" />
              <span>일반 직원 간편 로그인</span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="staff-login-name"
                  className="block font-semibold text-slate-700 mb-1.5"
                >
                  직원 이름
                </label>
                <select
                  id="staff-login-name"
                  required
                  value={selectedName}
                  onChange={(e) => {
                    setSelectedName(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">본인 이름을 선택하세요</option>
                  {groupedNames.facility.length > 0 && (
                    <optgroup label="시설 · 당직">
                      {groupedNames.facility.map((n) => (
                        <option key={`fac-${n}`} value={n}>
                          {n}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedNames.electricalDuty.length > 0 && (
                    <optgroup label="전기 · 당직">
                      {groupedNames.electricalDuty.map((n) => (
                        <option key={`elec-${n}`} value={n}>
                          {n}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedNames.desk.length > 0 && (
                    <optgroup label="안내데스크">
                      {groupedNames.desk.map((n) => (
                        <option key={`desk-${n}`} value={n}>
                          {n}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedNames.cleaning.length > 0 && (
                    <optgroup label="환경관리">
                      {groupedNames.cleaning.map((n) => (
                        <option key={`clean-${n}`} value={n}>
                          {n}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedNames.generalAdmin.length > 0 && (
                    <optgroup label="일반사무관리">
                      {groupedNames.generalAdmin.map((n) => (
                        <option key={`admin-${n}`} value={n}>
                          {n}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedNames.studentWorkers.length > 0 && (
                    <optgroup label="근로장학생">
                      {groupedNames.studentWorkers.map((n) => (
                        <option key={`sw-${n}`} value={n}>
                          {n}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedNames.others.length > 0 && (
                    <optgroup label="기타 등록 직원">
                      {groupedNames.others.map((n) => (
                        <option key={`etc-${n}`} value={n}>
                          {n}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="staff-login-pin"
                  className="block font-semibold text-slate-700 mb-1.5"
                >
                  비밀번호
                </label>
                <div className="relative">
                  <input
                    id="staff-login-pin"
                    type={showPin ? 'text' : 'password'}
                    required
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="비밀번호 입력 (최초: 0000)"
                    autoComplete="current-password"
                    className="w-full min-h-[42px] px-3 py-2 pr-10 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPin ? '비밀번호 숨기기' : '비밀번호 보기'}
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 transition-colors disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              {submitting ? '확인 중...' : '직원 로그인'}
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed text-center">
              최초 비밀번호는 <span className="font-mono font-semibold text-slate-700">0000</span>이며, 로그인 후 좌측 메뉴에서 직접 변경할 수 있습니다.
            </p>
          </form>

          {/* Divider */}
          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="px-3 text-[11px] font-semibold text-slate-400">
              관리자 · 부관리자
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {/* Admin Google Login */}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={googleLoading}
              onClick={() => void handleGoogleClick()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.29v3.1A12 12 0 0 0 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.29a12 12 0 0 0 0 10.8l3.99-3.1z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l3.99 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
                />
              </svg>
              <span>{googleLoading ? 'Google 로그인 중...' : 'Google 계정으로 로그인'}</span>
            </button>

            {authError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-snug">
                {authError}
              </div>
            )}

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>근무표 편집 · 구글 시트 연동 · 권한 관리는 관리자 로그인 필요</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-col items-center gap-2.5">
        <PWAInstallButton variant="login" />
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Lock className="w-3 h-3" />
          <span>광주시 시민체육센터 내부 직원 전용 포털</span>
        </div>
      </div>
    </div>
  );
};
