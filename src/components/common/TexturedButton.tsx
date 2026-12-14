import React from 'react';

export type TexturedButtonVariant = 'primary' | 'secondary' | 'icon';
export type TexturedButtonSize = 'sm' | 'md' | 'lg';

const TEXTURE_MAP: Record<TexturedButtonVariant, string> = {
  primary: '/ui/btn_primary_crimson.png',
  secondary: '/ui/btn_secondary_obsidian.png',
  icon: '/ui/btn_compact_seal.png',
};

const SIZE_CLASSES: Record<TexturedButtonVariant, Record<TexturedButtonSize, string>> = {
  primary: {
    sm: 'px-5 py-2 text-xs font-serif font-bold tracking-wide text-[#FCF4E4]',
    md: 'px-7 py-2.5 text-sm font-serif font-bold tracking-wide text-[#FCF4E4]',
    lg: 'px-9 py-3.5 text-base font-serif font-bold tracking-wide text-[#FCF4E4]',
  },
  secondary: {
    sm: 'px-5 py-2 text-xs font-desc font-semibold tracking-wide text-[#F2E9D8]',
    md: 'px-6 py-2.5 text-sm font-serif font-bold tracking-wide text-[#F2E9D8]',
    lg: 'px-8 py-3.5 text-base font-serif font-bold tracking-wide text-[#F2E9D8]',
  },
  icon: {
    sm: 'h-9 w-9 p-0 text-[#F2E9D8]',
    md: 'h-10 w-10 p-0 text-[#F2E9D8]',
    lg: 'h-12 w-12 p-0 text-[#F2E9D8]',
  },
};

export interface TexturedButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: TexturedButtonVariant;
  size?: TexturedButtonSize;
}

/**
 * Nút bấm dùng texture thẻ bài/ấn đồng cổ phong thay cho nút bo góc phẳng.
 */
export const TexturedButton: React.FC<TexturedButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  disabled = false,
  className = '',
  children,
  ...rest
}) => {
  const sizeClass = SIZE_CLASSES[variant][size];
  const stateClass = disabled
    ? 'opacity-45 grayscale-[35%] cursor-not-allowed'
    : 'cursor-pointer hover:scale-[1.02] hover:text-[#FDE68A] active:scale-[0.98] motion-reduce:hover:scale-100 motion-reduce:active:scale-100';

  return (
    <button
      type={type}
      disabled={disabled}
      className={`relative inline-flex items-center justify-center bg-transparent border-0 transition-transform duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9a463] ${sizeClass} ${stateClass} ${className}`}
      {...rest}
    >
      <img
        src={TEXTURE_MAP[variant]}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
      />
      <span className="relative z-10 inline-flex items-center justify-center gap-2 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
        {children}
      </span>
    </button>
  );
};
