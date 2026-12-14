import React from 'react';
import type { General } from '../../types';
import { BronzePlaqueCard } from './BronzePlaqueCard';

interface MiniGeneralCardProps {
  general: General;
  onClick?: () => void;
}

export const MiniGeneralCard: React.FC<MiniGeneralCardProps> = ({ general, onClick }) => {
  return (
    <div className="relative w-[92px] h-[174px] flex justify-center overflow-visible select-none shrink-0">
      <div className="shrink-0 origin-top scale-[0.72]">
        <BronzePlaqueCard general={general} size="sm" onClick={onClick} />
      </div>
    </div>
  );
};
