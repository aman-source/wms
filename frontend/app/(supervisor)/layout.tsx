import type { ReactNode } from 'react';
import { AppProvider } from '@/lib/AppContext';

export default function SupervisorLayout({ children }: { children: ReactNode }) {
  return <AppProvider>{children}</AppProvider>;
}
