import React from 'react';

export type TexturedButtonVariant = 'primary' | 'secondary' | 'icon';
export type TexturedButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<TexturedButtonVariant, string> = {
  primary: 'ui-btn-primary',
  secondary: 'ui-btn-secondary',
  icon: 'ui-btn-icon',
};

const SIZE_CLASSES: Record<TexturedButtonVariant, Record<TexturedButtonSize, string>> = {
  primary: {
    sm: 'px-5 py-2 text-xs font-serif font-bold tracking-wide',
    md: 'px-7 py-2.5 text-sm font-serif font-bold tracking-wide',
    lg: 'ui-btn-lg px-9 py-3.5 text-base font-serif font-bold tracking-wide',
  },
  secondary: {
    sm: 'px-5 py-2 text-xs font-desc font-semibold tracking-wide',
    md: 'px-6 py-2.5 text-sm font-serif font-bold tracking-wide',
    lg: 'ui-btn-lg px-8 py-3.5 text-base font-serif font-bold tracking-wide',
  },
  icon: {
    sm: 'h-9 w-9 p-0',
    md: 'h-10 w-10 p-0',
    lg: 'h-12 w-12 p-0',
  },
};

export interface TexturedButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: TexturedButtonVariant;
  size?: TexturedButtonSize;
}

/**
 * Nút bấm dùng texture 9-slice (CSS border-image) giúp giữ nguyên góc vát & họa tiết đồng ở mọi chiều rộng.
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
  const variantClass = VARIANT_CLASSES[variant];
  const sizeClass = SIZE_CLASSES[variant][size];
  const stateClass = disabled
    ? 'grayscale-[35%]'
    : 'cursor-pointer hover:scale-[1.02] active:scale-[0.98] motion-reduce:hover:scale-100 motion-reduce:active:scale-100';

  return (
    <button
      type={type}
      disabled={disabled}
      data-textured-btn=""
      className={`relative inline-flex items-center justify-center transition-transform duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9a463] ${variantClass} ${sizeClass} ${stateClass} ${className}`}
      {...rest}
    >
      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {children}
      </span>
    </button>
  );
};
