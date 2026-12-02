import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Phone, Printer, X } from 'lucide-react';
import type { LostFoundSettingsPayload } from '../types/portal';
import {
  LOST_FOUND_LEGAL_WARNING,
  getPublicLostFoundUrl,
} from '../services/communityLostSync';

interface LostFoundQrPosterModalProps {
  settings: LostFoundSettingsPayload;
  onClose: () => void;
}

export const LostFoundQrPosterModal: React.FC<LostFoundQrPosterModalProps> = ({
  settings,
  onClose,
}) => {
  const [targetUrl, setTargetUrl] = useState<string>(() =>
    getPublicLostFoundUrl()
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(targetUrl.trim() || getPublicLostFoundUrl(), {
      width: 340,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [targetUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl print:max-w-none print:max-h-none print:overflow-visible print:border-0 print:shadow-none print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Non-print toolbar */}
        <div className="print:hidden sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              분실물 안내 QR코드 포스터 (A4 인쇄용)
            </h3>
            <p className="text-[11px] text-slate-500">
              로비, 탈의실·샤워실 입구, 테니스장 게시판 등에 부착해 사용하세요.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              A4 인쇄
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Link copy strip (non-print) */}
        <div className="print:hidden px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-600">
            외부 공개 접속 주소 (QR코드에 연결되는 링크)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-800"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  복사됨
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  링크 복사
                </>
              )}
            </button>
          </div>
        </div>

        {/* Printable A4 Poster Area */}
        <div className="p-6 sm:p-10 print:p-8 text-center space-y-6 bg-white">
          <div className="flex flex-col items-center gap-2">
            <img
              src="/assets/aistudio/image_6c46b955.png"
              alt="광주도시관리공사 로고"
              className="h-10 w-auto object-contain"
            />
            <div className="text-sm font-bold text-slate-600 tracking-tight">
              광주시 시민체육센터
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              분실물 실시간 확인 안내
            </h1>
            <p className="text-sm text-slate-600">
              물건을 두고 가셨나요? 스마트폰 카메라로 아래 QR코드를 비추면
              <br className="hidden sm:inline" />
              센터에 보관 중인 분실물을 바로 확인하실 수 있습니다.
            </p>
          </div>

          <div className="inline-flex flex-col items-center p-5 border-2 border-slate-900 rounded-2xl bg-white">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="광주시 시민체육센터 분실물 조회 QR코드"
                className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
              />
            ) : (
              <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400">
                QR코드 생성 중...
              </div>
            )}
            <div className="mt-2 text-xs font-bold text-slate-800">
              스마트폰 기본 카메라로 스캔하세요
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 max-w-lg mx-auto text-left pt-2">
            <div className="p-3 border border-slate-200 rounded-xl bg-slate-50/70">
              <div className="text-xs font-extrabold text-blue-700 mb-1">
                01. QR 스캔
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                별도 로그인 없이 실시간 분실물 목록 열기
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-xl bg-slate-50/70">
              <div className="text-xs font-extrabold text-blue-700 mb-1">
                02. 물품 검색
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                습득 장소·날짜·품목명으로 본인 물품 확인
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-xl bg-slate-50/70">
              <div className="text-xs font-extrabold text-blue-700 mb-1">
                03. 방문 수령
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                {settings.pickupLocation}에서 본인 확인 후 수령
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5 max-w-lg mx-auto space-y-2 text-xs text-slate-600">
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm font-bold text-slate-900">
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-blue-700" />
                안내데스크 문의: {settings.contactPhone}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                |
              </span>
              <span>보관 기간: {settings.retentionLabel}</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {settings.pickupGuide} {settings.disposalNotice}
            </p>
            <p className="text-[10px] text-slate-600 leading-relaxed pt-1">
              ※ {LOST_FOUND_LEGAL_WARNING}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
