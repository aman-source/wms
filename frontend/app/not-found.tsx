import Link from 'next/link';
export default function NotFound() {
  return (
    <div style={{ padding: 32, textAlign: 'center' }}>
      <h2 style={{ fontWeight: 600, marginBottom: 16 }}>Page Not Found</h2>
      <p style={{ color: '#666', marginBottom: 24 }}>The page you are looking for does not exist.</p>
      <Link href="/dashboard" style={{ color: '#F5A623' }}>Go to Dashboard</Link>
    </div>
  );
}
