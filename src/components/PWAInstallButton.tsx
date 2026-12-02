import React, { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  Monitor,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'login';
  onAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onAction,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showGuide]);

  // Already running in standalone installed PWA mode -> hide completely
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        onAction?.();
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonLabel = isInstallable ? '앱 설치' : '앱 설치 · 바로가기';

  const buttonClass =
    variant === 'sidebar'
      ? 'w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap'
      : variant === 'login'
      ? 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap'
      : 'inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={buttonClass}
        title="PC 바탕화면 또는 스마트폰 홈 화면에 앱으로 설치"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>
          {variant === 'header' && !isInstallable ? '앱 설치' : buttonLabel}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                  {isIOS || isAndroid ? (
                    <Smartphone className="w-4 h-4 text-blue-700" />
                  ) : (
                    <Monitor className="w-4 h-4 text-blue-700" />
                  )}
                </div>
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="text-sm font-bold text-slate-900"
                  >
                    앱 설치 · 바로가기 만들기
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    상단 주소창 없이 전체화면 앱으로 실행할 수 있습니다
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="닫기"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-slate-700 leading-relaxed">
              {isInAppBrowser && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5 text-amber-900">
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    카카오톡 등 앱 내부 브라우저로 열려 있습니다
                  </div>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    우측 상단 <strong>⋮</strong> (또는 우측 하단 메뉴)를 눌러{' '}
                    <strong>「다른 브라우저로 열기」</strong>(Chrome · 삼성 인터넷 · Safari)로
                    이동한 뒤 설치하면 상단 주소창이 완전히 사라집니다.
                  </p>
                </div>
              )}

              {isIOS ? (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Share className="w-3.5 h-3.5 text-blue-700" />
                    아이폰 · 아이패드 (Safari)
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-700">
                    <li>
                      Safari 하단(또는 상단)의 <strong>공유 버튼(□↑)</strong>을
                      누릅니다.
                    </li>
                    <li>
                      아래로 내려 <strong>「홈 화면에 추가」</strong>를 선택합니다.
                    </li>
                    <li>
                      오른쪽 위 <strong>「추가」</strong>를 누르면 홈 화면에 아이콘이
                      생성됩니다.
                    </li>
                  </ol>
                </div>
              ) : isAndroid ? (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-blue-700" />
                    안드로이드 (Chrome · 삼성 인터넷)
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-700">
                    <li>
                      브라우저 우측 상단 <strong>⋮</strong> (또는 하단 <strong>≡</strong>)
                      메뉴를 누릅니다.
                    </li>
                    <li>
                      <strong>「앱 설치」</strong> 또는{' '}
                      <strong>「홈 화면에 추가」</strong>를 선택합니다.
                    </li>
                    <li>
                      홈 화면에 생긴 <strong>시민체육센터</strong> 아이콘으로 실행하면
                      상단 주소창 없이 전체화면으로 열립니다.
                    </li>
                  </ol>
                  <p className="pt-1 text-[11px] text-slate-500">
                    ※ 시크릿 모드가 아닌 일반 Chrome에서 페이지를 한 번{' '}
                    <strong>새로고침</strong>한 뒤 시도하면 앱 설치가 정상 활성화됩니다.
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-blue-700" />
                    PC 바탕화면 앱 설치 (Chrome · Edge)
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-700">
                    <li>
                      <strong>Chrome</strong>: 주소창 오른쪽 끝 <strong>설치 아이콘</strong>{' '}
                      또는 우측 상단 <strong>⋮ → 전송, 저장 및 공유 → 앱으로 설치(바로가기 만들기)</strong>를
                      클릭합니다.
                    </li>
                    <li>
                      <strong>Edge</strong>: 우측 상단 <strong>⋯ → 앱 → 이 사이트를 앱으로 설치</strong>를
                      클릭합니다.
                    </li>
                    <li>
                      바탕화면에 생성된 <strong>시민체육센터</strong> 아이콘을 더블클릭하면
                      독립 프로그램 창으로 바로 열립니다.
                    </li>
                  </ol>
                </div>
              )}

              <div className="text-[11px] text-slate-500">
                ※ 설치된 아이콘으로 실행하면 모바일 상단 주소창과 PC 브라우저 탭 없이
                깨끗한 전용 화면으로 이용하실 수 있습니다.
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowGuide(false);
                  onAction?.();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
