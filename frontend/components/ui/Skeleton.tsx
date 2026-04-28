'use client';

export function SkeletonLine({ width = '100%', height = 14 }: { width?: string | number; height?: number }) {
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 4,
        background: 'linear-gradient(90deg, var(--line) 25%, var(--line-2) 50%, var(--line) 75%)',
        backgroundSize: '200% 100%',
        animation: 'skel 1.5s ease-in-out infinite',
      }}
    />
  );
}

export function SkeletonBlock({ rows = 5, gap = 10 }: { rows?: number; gap?: number }) {
  const widths = ['100%', '85%', '92%', '78%', '95%', '88%', '70%', '96%'];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap }}>
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonLine key={i} width={widths[i % widths.length]} />
      ))}
    </div>
  );
}

export function SkeletonTable({ cols = 5, rows = 8 }: { cols?: number; rows?: number }) {
  return (
    <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 16 }}>
        {Array.from({ length: cols }, (_, i) => (
          <SkeletonLine key={i} width={i === 0 ? 120 : `${60 + Math.random() * 80}px`} height={10} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} style={{ display: 'flex', gap: 16, opacity: 1 - r * 0.08 }}>
          {Array.from({ length: cols }, (_, c) => (
            <SkeletonLine key={c} width={c === 0 ? 120 : `${50 + Math.random() * 90}px`} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SkeletonCard({ height = 120 }: { height?: number }) {
  return (
    <div
      style={{
        height,
        borderRadius: 'var(--r-3)',
        border: '1px solid var(--line)',
        background: 'var(--surface)',
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <SkeletonLine width="40%" height={18} />
      <SkeletonLine width="70%" />
      <SkeletonLine width="55%" />
    </div>
  );
}

export function SkeletonDashboard() {
  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 12 }}>
        {[1, 2, 3, 4].map(i => (
          <div key={i} style={{ flex: 1 }}>
            <SkeletonCard height={90} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 16 }}>
        <div style={{ flex: 2 }}><SkeletonCard height={240} /></div>
        <div style={{ flex: 1 }}><SkeletonCard height={240} /></div>
      </div>
      <div style={{ display: 'flex', gap: 16 }}>
        <div style={{ flex: 1 }}><SkeletonCard height={200} /></div>
        <div style={{ flex: 1 }}><SkeletonCard height={200} /></div>
      </div>
    </div>
  );
}

export function SkeletonDetail() {
  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <SkeletonLine width={200} height={24} />
        <SkeletonLine width={80} height={22} />
        <SkeletonLine width={80} height={22} />
      </div>
      <div style={{ display: 'flex', gap: 16 }}>
        <div style={{ flex: 2 }}><SkeletonCard height={300} /></div>
        <div style={{ flex: 1 }}><SkeletonCard height={300} /></div>
      </div>
    </div>
  );
}
