'use client';
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div style={{ padding: 32, textAlign: 'center' }}>
      <h2 style={{ fontWeight: 600, marginBottom: 16 }}>Something went wrong</h2>
      <p style={{ color: '#666', marginBottom: 24 }}>{process.env.NODE_ENV === 'development' ? error.message : 'An unexpected error occurred. Please refresh the page.'}</p>
      <button onClick={reset} style={{ padding: '8px 16px', background: '#F5A623', border: 'none', borderRadius: 6, cursor: 'pointer' }}>Try again</button>
    </div>
  );
}
