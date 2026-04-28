'use client';

import React from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import Icon from '@/components/ui/Icon';
import { clearToken } from '@/lib/api';
import { useApp } from '@/lib/AppContext';

interface NavItemProps {
  icon: string;
  label: string;
  badge?: number | string | null;
  active?: boolean;
  hint?: string;
}

const NAV_ROUTES: Record<string, string> = {
  dashboard:     '/dashboard',
  tasks:         '/tasks',
  exceptions:    '/exceptions',
  inventory:     '/inventory',
  'cycle-counts':'/cycle-counts',
  inbound:       '/inbound',
  outbound:      '/outbound/orders',
  returns:       '/returns',
  master:        '/master',
  users:         '/users',
  reports:       '/reports',
  settings:      '/settings',
};

export function NavItem({ icon, label, badge, active, hint, navKey }: NavItemProps & { navKey?: string }) {
  const href = navKey ? (NAV_ROUTES[navKey] ?? '#') : '#';
  return (
    <Link href={href} className="supnav-item" data-active={active ? '1' : '0'}>
      <Icon name={icon} size={15} />
      <span>{label}</span>
      {badge != null && <span className="supnav-badge mono">{badge}</span>}
      {hint && <span className="supnav-hint mono">{hint}</span>}
    </Link>
  );
}

interface SubnavItem {
  label: string;
  active?: boolean;
  href?: string;
  onClick?: () => void;
}

interface SupervisorShellProps {
  active?: string;
  breadcrumbs?: string[];
  headerRight?: React.ReactNode;
  children?: React.ReactNode;
  subnav?: SubnavItem[];
}

export default function SupervisorShell({
  active = 'dashboard',
  breadcrumbs = ['Dashboard'],
  headerRight,
  children,
  subnav,
}: SupervisorShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, warehouse, tasksBadge, exceptionsBadge } = useApp();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchVal, setSearchVal] = React.useState('');
  const [navLoading, setNavLoading] = React.useState(false);
  const prevPath = React.useRef(pathname);

  // Show loading bar briefly when pathname changes (page navigated)
  React.useEffect(() => {
    if (prevPath.current !== pathname) {
      prevPath.current = pathname;
      setNavLoading(true);
      const t = setTimeout(() => setNavLoading(false), 400);
      return () => clearTimeout(t);
    }
  }, [pathname]);

  // Derive active key from pathname — instant, no waiting for page render
  function isActive(key: string): boolean {
    if (key === 'dashboard')  return pathname === '/dashboard';
    if (key === 'tasks')      return pathname.startsWith('/tasks');
    if (key === 'exceptions') return pathname.startsWith('/exceptions');
    if (key === 'inventory')  return pathname.startsWith('/inventory');
    if (key === 'cycle-counts') return pathname.startsWith('/cycle-counts');
    if (key === 'inbound')    return pathname.startsWith('/inbound');
    if (key === 'outbound')   return pathname.startsWith('/outbound');
    if (key === 'returns')    return pathname.startsWith('/returns');
    if (key === 'master')     return pathname.startsWith('/master');
    if (key === 'users')      return pathname.startsWith('/users');
    if (key === 'reports')    return pathname.startsWith('/reports');
    if (key === 'settings')   return pathname.startsWith('/settings');
    return false;
  }

  const displayName = user?.name ?? user?.role ?? 'User';
  const avatarInitials = displayName.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
  const warehouseName = warehouse?.name ?? 'Warehouse';
  const warehouseCode = warehouse?.code ?? '—';

  function handleLogout() {
    clearToken();
    router.push('/login');
  }

  return (
    <div className="wms supshell">
      <style>{`
        .supshell { display: grid; grid-template-columns: 232px 1fr; height: 100dvh; height: 100%; background: var(--paper); }

        /* Sidebar */
        .supshell .sidebar { border-right: 1px solid var(--line-2); background: var(--paper-2); display: flex; flex-direction: column; overflow-y: auto; }
        .supshell .sb-brand {
          padding: 14px 16px 10px;
          display: flex; align-items: center; gap: 10px;
        }
        .supshell .sb-brand .mark {
          width: 22px; height: 22px; border-radius: 4px;
          background: var(--ink-0); color: #fff;
          display: grid; place-items: center;
          font-family: var(--font-mono); font-size: 11px; font-weight: 700;
          letter-spacing: -0.02em;
        }
        .supshell .sb-brand .name { font-size: 13px; font-weight: 600; letter-spacing: -0.01em; }
        .supshell .sb-brand .plant { font-family: var(--font-mono); font-size: 10px; color: var(--ink-3); letter-spacing: 0.04em; text-transform: uppercase; }

        .supshell .sb-wh {
          margin: 4px 12px 12px; padding: 8px 10px;
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: var(--r-2);
          display: flex; align-items: center; gap: 8px;
          font-size: 12px;
        }
        .supshell .sb-wh .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--green); }
        .supshell .sb-wh .code { font-family: var(--font-mono); font-size: 11px; color: var(--ink-2); }
        .supshell .sb-wh .swap { margin-left: auto; color: var(--ink-3); }

        .supshell .sb-section {
          padding: 10px 16px 4px;
          font-size: 10px; font-weight: 500; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-3);
        }
        .supshell .supnav-item {
          display: flex; align-items: center; gap: 10px;
          padding: 6px 14px 6px 16px;
          margin: 1px 8px;
          border-radius: var(--r-2);
          text-decoration: none;
          color: var(--ink-2);
          font-size: 13px;
        }
        .supshell .supnav-item:hover { background: rgba(42,38,31,0.04); color: var(--ink-1); }
        .supshell .supnav-item[data-active="1"] { background: var(--surface); color: var(--ink-0); font-weight: 500; box-shadow: var(--shadow-1); }
        .supshell .supnav-badge { margin-left: auto; font-size: 10px; color: var(--ink-3); background: var(--paper); border: 1px solid var(--line); padding: 1px 5px; border-radius: 3px; }
        .supshell .supnav-hint { margin-left: auto; font-size: 10px; color: var(--ink-3); }

        .supshell .sb-foot { margin-top: auto; padding: 12px 16px; border-top: 1px solid var(--line); display: flex; align-items: center; gap: 10px; }
        .supshell .avatar {
          width: 26px; height: 26px; border-radius: 50%;
          background: var(--ink-1); color: #fff;
          display: grid; place-items: center;
          font-family: var(--font-mono); font-size: 11px; font-weight: 600;
        }

        /* Main */
        .supshell .main { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
        .supshell .tbar {
          height: 48px;
          padding: 0 20px;
          border-bottom: 1px solid var(--line-2);
          background: var(--surface);
          display: flex; align-items: center; gap: 16px;
        }
        .supshell .tbar .crumbs { font-size: 12px; color: var(--ink-2); display: flex; align-items: center; gap: 6px; }
        .supshell .tbar .crumbs .sep { color: var(--ink-3); }
        .supshell .tbar .crumbs .last { color: var(--ink-0); font-weight: 500; }
        .supshell .tbar .live {
          display: inline-flex; align-items: center; gap: 6px;
          font-family: var(--font-mono); font-size: 11px; color: var(--green-ink);
          padding: 2px 8px; background: var(--green-bg); border: 1px solid #bfd3b3; border-radius: 3px;
        }
        .supshell .tbar .live::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--green); box-shadow: 0 0 0 0 rgba(63,122,74,0.4); animation: pulse 1.8s infinite; }
        @keyframes pulse { 0%{box-shadow: 0 0 0 0 rgba(63,122,74,0.45);} 70%{box-shadow:0 0 0 6px rgba(63,122,74,0);} 100%{box-shadow:0 0 0 0 rgba(63,122,74,0);} }
        .supshell .tbar .search {
          margin-left: 16px;
          width: min(280px, 40%); flex-shrink: 1; height: 30px;
          display: flex; align-items: center; gap: 8px;
          padding: 0 10px;
          border: 1px solid var(--line-2);
          border-radius: var(--r-2);
          background: var(--paper);
          color: var(--ink-3);
          font-size: 12px;
        }
        .supshell .tbar .right { margin-left: auto; display: flex; align-items: center; gap: 8px; }

        .supshell .subnav {
          height: 38px; padding: 0 20px;
          border-bottom: 1px solid var(--line);
          background: var(--surface);
          display: flex; align-items: center; gap: 2px;
        }
        .supshell .subnav a {
          padding: 6px 10px; font-size: 12px; color: var(--ink-2); text-decoration: none;
          border-bottom: 2px solid transparent; margin-bottom: -1px; height: 100%;
          display: flex; align-items: center;
        }
        .supshell .subnav a[data-active="1"] { color: var(--ink-0); border-bottom-color: var(--amber); font-weight: 500; }

        .supshell .content { flex: 1; overflow: auto; }

        /* Top nav-loading bar */
        .supshell .nav-bar {
          position: absolute; top: 0; left: 0; right: 0; height: 2px;
          background: var(--amber); z-index: 100;
          animation: navslide 400ms ease-out forwards;
        }
        @keyframes navslide { from { transform: scaleX(0); transform-origin: left; } to { transform: scaleX(1); transform-origin: left; opacity: 0; } }
      `}</style>

      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sb-brand">
          <div className="mark">W</div>
          <div>
            <div className="name">Warden</div>
            <div className="plant">WMS · OPS</div>
          </div>
        </div>

        <div className="sb-wh">
          <span className="dot"></span>
          <div>
            <div className="strong t-sm">{warehouseName}</div>
            <div className="code">{warehouseCode}</div>
          </div>
          <Icon name="chev-d" size={12} color="var(--ink-3)" />
        </div>

        <div className="sb-section">Operations</div>
        <NavItem icon="grid"      label="Dashboard"    active={isActive('dashboard')}  hint="G D"   navKey="dashboard" />
        <NavItem icon="clipboard" label="Tasks"        active={isActive('tasks')}      badge={tasksBadge}       navKey="tasks" />
        <NavItem icon="alert"     label="Exceptions"   active={isActive('exceptions')} badge={exceptionsBadge}  navKey="exceptions" />
        <NavItem icon="box"       label="Inventory"    active={isActive('inventory')}               navKey="inventory" />
        <NavItem icon="check"     label="Cycle counts" active={isActive('cycle-counts')}            navKey="cycle-counts" />
        <NavItem icon="truck"     label="Inbound"      active={isActive('inbound')}                 navKey="inbound" />
        <NavItem icon="activity"  label="Outbound"     active={isActive('outbound')}                navKey="outbound" />
        <NavItem icon="repeat"    label="Returns"      active={isActive('returns')}                 navKey="returns" />

        {user?.role !== 'user' && <>
        <div className="sb-section">Admin</div>
        <NavItem icon="layers"    label="Master data"  active={isActive('master')}                  navKey="master" />
        <NavItem icon="users"     label="Users & zones" active={isActive('users')}                  navKey="users" />
        <NavItem icon="chart"     label="Reports"      active={isActive('reports')}                 navKey="reports" />
        <NavItem icon="settings"  label="Settings"     active={isActive('settings')}                navKey="settings" />
        </>}

        <div className="sb-foot" style={{cursor:'pointer'}} onClick={handleLogout} title="Sign out">
          <div className="avatar">{avatarInitials || '?'}</div>
          <div style={{minWidth:0}}>
            <div className="t-sm strong" style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{displayName || 'Loading…'}</div>
            <div className="t-xs muted">{user ? `${user.role} · ${warehouseCode}` : '—'}</div>
          </div>
          <Icon name="chev-d" size={12} color="var(--ink-3)" />
        </div>
      </aside>

      {/* Main */}
      <main className="main" style={{position:'relative'}}>
        {navLoading && <div className="nav-bar" key={pathname} />}
        <header className="tbar">
          <div className="crumbs">
            {breadcrumbs.map((b, i) => (
              <React.Fragment key={i}>
                {i > 0 && <span className="sep">/</span>}
                <span className={i === breadcrumbs.length - 1 ? 'last' : ''}>{b}</span>
              </React.Fragment>
            ))}
          </div>
          {/* LIVE · SSE badge removed */}
          {searchOpen ? (
            <input
              autoFocus
              className="input"
              placeholder="Search orders, SKUs, bins, tasks…"
              value={searchVal}
              onChange={e => setSearchVal(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') { setSearchOpen(false); setSearchVal(''); }
                if (e.key === 'Enter' && searchVal.trim()) {
                  router.push(`/tasks?q=${encodeURIComponent(searchVal.trim())}`);
                  setSearchOpen(false); setSearchVal('');
                }
              }}
              onBlur={() => { if (!searchVal) setSearchOpen(false); }}
              style={{width:'min(300px,40%)', height:30, fontSize:12, marginLeft:16}}
            />
          ) : (
            <button className="search" onClick={() => setSearchOpen(true)} type="button" aria-label="Search" style={{marginLeft:16}}>
              <Icon name="search" size={13} />
              <span>Search orders, SKUs, tasks…</span>
            </button>
          )}
          <div className="right">
            {headerRight}
            <button
              className="btn btn-ghost"
              aria-label="exceptions"
              title={exceptionsBadge ? `${exceptionsBadge} exceptions` : 'No exceptions'}
              onClick={() => router.push('/exceptions')}
              style={{position:'relative'}}
            >
              <Icon name="bell" size={14}/>
              {exceptionsBadge != null && exceptionsBadge > 0 && (
                <span style={{
                  position:'absolute', top:2, right:2,
                  width:14, height:14, borderRadius:'50%',
                  background:'var(--red)', color:'#fff',
                  fontSize:9, fontFamily:'var(--font-mono)',
                  display:'grid', placeItems:'center', fontWeight:700,
                }}>{exceptionsBadge > 9 ? '9+' : exceptionsBadge}</span>
              )}
            </button>
          </div>
        </header>
        {subnav && (
          <nav className="subnav">
            {subnav.map((s, i) => (
              s.href
                ? <a key={i} href={s.href} data-active={s.active ? '1' : '0'}>{s.label}</a>
                : s.onClick
                  ? <a key={i} href="#" data-active={s.active ? '1' : '0'} onClick={(e) => { e.preventDefault(); s.onClick!(); }}>{s.label}</a>
                  : <a key={i} href="#" data-active={s.active ? '1' : '0'} onClick={(e) => e.preventDefault()}>{s.label}</a>
            ))}
          </nav>
        )}
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
