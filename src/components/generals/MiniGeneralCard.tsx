import React from 'react';
import type { General } from '../../types';
import { BronzePlaqueCard } from './BronzePlaqueCard';

interface MiniGeneralCardProps {
  general: General;
  onClick?: () => void;
}

export const MiniGeneralCard: React.FC<MiniGeneralCardProps> = ({ general, onClick }) => {
  return (
    <div className="relative w-[92px] h-[168px] flex justify-center overflow-visible select-none shrink-0">
      <div className="shrink-0 origin-top scale-[0.52]">
        <BronzePlaqueCard general={general} size="md" onClick={onClick} />
      </div>
    </div>
  );
};
