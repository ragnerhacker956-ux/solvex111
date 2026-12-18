import React, { useEffect, useState } from 'react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      className="position-fixed start-50 translate-middle-x px-3 py-2 rounded-pill d-flex align-items-center gap-2 small fw-semibold shadow"
      role="status"
      aria-live="polite"
      style={{
        bottom: 'calc(70px + env(safe-area-inset-bottom, 0px))',
        zIndex: 1090,
        backgroundColor: '#78350f',
        border: '1px solid rgba(251,191,36,0.45)',
        color: '#fef3c7',
      }}
    >
      <span
        className="rounded-circle flex-shrink-0"
        style={{ width: 8, height: 8, backgroundColor: '#fbbf24' }}
      />
      <span>Sem conexão — modo offline</span>
    </div>
  );
};
