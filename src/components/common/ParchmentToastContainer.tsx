import React from 'react';
import { X, AlertTriangle, CheckCircle, Info, Flame } from 'lucide-react';
import { useDialogStore } from '../../store/dialogStore';
import type { ToastType } from '../../store/dialogStore';

const ICONS: Record<ToastType, React.ReactNode> = {
  info: <Info size={16} className="text-[#3b82f6] shrink-0" />,
  success: <CheckCircle size={16} className="text-[#15803d] shrink-0" />,
  warning: <AlertTriangle size={16} className="text-[#b45309] shrink-0" />,
  error: <Flame size={16} className="text-[#b91c1c] shrink-0" />,
};

const BORDER_COLORS: Record<ToastType, string> = {
  info: 'border-l-2 border-[#3b82f6]/50',
  success: 'border-l-2 border-[#15803d]/50',
  warning: 'border-l-2 border-[#b45309]/60',
  error: 'border-l-2 border-[#8c2d19]/70',
};

export const ParchmentToastContainer: React.FC = () => {
  const toasts = useDialogStore((state) => state.toasts);
  const removeToast = useDialogStore((state) => state.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-[84px] left-1/2 -translate-x-1/2 z-[2850] flex flex-col gap-2 pointer-events-none max-w-sm w-full px-3 select-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto relative px-5 py-3.5 text-[#261304] transition-all duration-200 animate-in fade-in slide-in-from-top-3 filter drop-shadow-[0_10px_20px_rgba(0,0,0,0.65)]"
        >
          <img
            src="/parchment_torn_panel.png"
            alt="Thông báo giấy gió"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />

          <div className={`relative z-10 flex items-start gap-2.5 pl-2 ${BORDER_COLORS[toast.type]}`}>
            <div className="mt-0.5">
              {ICONS[toast.type]}
            </div>

            <div className="flex-1 text-xs font-serif leading-relaxed pr-1 whitespace-pre-line font-semibold text-[#261304]">
              {toast.message}
            </div>

            <button
              onClick={() => removeToast(toast.id)}
              className="relative group w-5 h-5 flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer shrink-0 -mr-1 -mt-0.5"
              title="Đóng"
            >
              <img
                src="/ink_blot_red.png"
                alt=""
                className="absolute inset-0 w-full h-full object-contain pointer-events-none opacity-0 group-hover:opacity-90 transition-opacity"
              />
              <span className="relative z-10 text-[#6e4927] group-hover:text-[#fcf4e4] transition-colors">
                <X size={13} strokeWidth={2.5} />
              </span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
