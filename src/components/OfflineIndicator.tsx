import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-black/90 px-3 py-1.5 text-xs font-medium text-[#ffb020] shadow-lg">
      <span className="h-2 w-2 rounded-full bg-[#ffb020] animate-pulse" />
      Offline Mode — Ready for race use
    </div>
  );
};
