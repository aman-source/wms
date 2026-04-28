import React from 'react';

export function IOSStatusBar({ dark = false }: { dark?: boolean }) {
  return null;
}

export function IOSGlassPill({ children }: { children: React.ReactNode; dark?: boolean; style?: React.CSSProperties }) {
  return (
    <div style={{
      height: 44, minWidth: 44, borderRadius: 9999,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(12px)',
      padding: '0 4px',
    }}>
      {children}
    </div>
  );
}

interface IOSDeviceProps {
  children: React.ReactNode;
  width?: number;
  height?: number;
  dark?: boolean;
  title?: string;
  keyboard?: boolean;
}

export function IOSDevice({ children, dark = false }: IOSDeviceProps) {
  return (
    <div className="wms pwa-shell" style={{
      width: '100%',
      minHeight: '100dvh',
      background: dark ? 'var(--ink-0, #1a1a1a)' : 'var(--paper, #f7f6f3)',
      display: 'flex',
      flexDirection: 'column',
      fontFamily: 'var(--font-sans, -apple-system, system-ui, sans-serif)',
      WebkitFontSmoothing: 'antialiased',
      overflow: 'auto',
    }}>
      <style>{`
        .pwa-inner {
          width: 100%;
          max-width: 960px;
          margin: 0 auto;
          flex: 1;
          display: flex;
          flex-direction: column;
          padding: env(safe-area-inset-top, 0) 16px env(safe-area-inset-bottom, 0);
          box-sizing: border-box;
        }
        @media (min-width: 768px) {
          .pwa-inner {
            padding: 24px 32px;
          }
        }
        @media (max-width: 480px) {
          .pwa-inner {
            padding: env(safe-area-inset-top, 8px) 12px env(safe-area-inset-bottom, 8px);
          }
        }
      `}</style>
      <div className="pwa-inner">
        {children}
      </div>
    </div>
  );
}
