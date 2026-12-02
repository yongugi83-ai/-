import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, X } from 'lucide-react';

interface ChangeStaffPinModalProps {
  staffName: string;
  isDefaultPin: boolean;
  onClose: () => void;
  onSubmit: (
    currentPin: string,
    nextPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const ChangeStaffPinModal: React.FC<ChangeStaffPinModalProps> = ({
  staffName,
  isDefaultPin,
  onClose,
  onSubmit,
}) => {
  const [currentPin, setCurrentPin] = useState(isDefaultPin ? '0000' : '');
  const [nextPin, setNextPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPins, setShowPins] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setDoneMsg(null);

    if (nextPin.trim().length < 4 || nextPin.trim().length > 20) {
      setErrorMsg('새 비밀번호는 4자 이상 20자 이하로 입력해 주세요.');
      return;
    }
    if (nextPin.trim() !== confirmPin.trim()) {
      setErrorMsg('새 비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmit(currentPin, nextPin);
      if (res.ok) {
        setDoneMsg('비밀번호가 안전하게 변경되었습니다. 다음 로그인부터 새 비밀번호를 사용해 주세요.');
        setCurrentPin('');
        setNextPin('');
        setConfirmPin('');
      } else {
        setErrorMsg(res.error ?? '비밀번호 변경에 실패했습니다.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                내 비밀번호 변경
              </h3>
              <p className="text-[11px] text-slate-500">
                대상 직원: <span className="font-semibold text-slate-800">{staffName}</span>
              </p>
            </div>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          {doneMsg ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2.5 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{doneMsg}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                확인
              </button>
            </div>
          ) : (
            <>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  현재 비밀번호 {isDefaultPin && <span className="text-slate-400 font-normal">(초기값: 0000)</span>}
                </label>
                <div className="relative">
                  <input
                    type={showPins ? 'text' : 'password'}
                    required
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    placeholder="현재 비밀번호 입력"
                    autoComplete="current-password"
                    className="w-full px-3 py-2.5 pr-9 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPins((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPins ? '비밀번호 숨기기' : '비밀번호 보기'}
                  >
                    {showPins ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  새 비밀번호 (4~20자)
                </label>
                <input
                  type={showPins ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={20}
                  value={nextPin}
                  onChange={(e) => setNextPin(e.target.value)}
                  placeholder="0000 외의 새 비밀번호"
                  autoComplete="new-password"
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  새 비밀번호 확인
                </label>
                <input
                  type={showPins ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={20}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  placeholder="새 비밀번호 다시 입력"
                  autoComplete="new-password"
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 leading-snug">
                  {errorMsg}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {submitting ? '변경 중...' : '비밀번호 변경'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
