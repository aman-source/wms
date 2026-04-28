'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, setToken } from '@/lib/api';
import Icon from '@/components/ui/Icon';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedWh, setSelectedWh] = useState('CF-01');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ access_token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(res.access_token);
      document.cookie = `warden_warehouse=${selectedWh}; path=/; SameSite=Strict`;
      router.push('/dashboard');
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes('423')) {
        setError('Account locked. Contact administrator.');
      } else {
        setError(err instanceof Error ? err.message : 'Login failed');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="wms" style={{minHeight:'100vh',background:'var(--paper)',display:'grid',gridTemplateColumns:'1fr 1fr'}}>
      <style>{`
        .login-art {
          background: var(--ink-0); color: #fff;
          padding: 48px; display: flex; flex-direction: column; justify-content: space-between;
          position: relative; overflow: hidden;
        }
        .login-art .grid-bg {
          position: absolute; inset: 0;
          background-image:
            linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px);
          background-size: 24px 24px;
        }
        .login-art .mark { position:relative; width:40px; height:40px; border-radius:6px; background:var(--amber); display:grid; place-items:center; font-family:var(--font-mono); font-size:18px; font-weight:700; color:#fff;}
        .login-art h2 { position:relative; font-size:36px; letter-spacing:-0.02em; margin:0 0 14px; line-height:1.1; color:#fff;}
        .login-art p { position:relative; color:rgba(255,255,255,0.7); font-size:14px; max-width:420px; line-height:1.5;}
        .login-art .stats { position:relative; display:grid; grid-template-columns:repeat(3,1fr); gap:24px; padding-top:24px; border-top:1px solid rgba(255,255,255,0.08);}
        .login-art .stats .s { font-family:var(--font-mono);}
        .login-art .stats .n { font-size:22px; color:#fff;}
        .login-art .stats .l { font-size:10px; letter-spacing:0.1em; text-transform:uppercase; color:rgba(255,255,255,0.5); margin-top:4px;}

        .login-form { display:grid; place-items:center; padding:48px;}
        .login-box { width: 380px;}
        .login-box h1 { font-size:24px; letter-spacing:-0.015em; margin:0 0 4px;}
        .login-box .lead { color:var(--ink-3); font-size:13px; margin-bottom:24px;}
        .login-box label { display:block; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--ink-3); margin-bottom:6px;}
        .login-box .field { margin-bottom:14px;}
        .login-box input { width:100%; height:40px; padding:0 12px; border:1px solid var(--line-2); border-radius:var(--r-2); background:var(--surface); font-size:14px; color:var(--ink-1); outline:none;}
        .login-box input:focus { border-color:var(--ink-1);}
        .login-box .wh-picker { display:grid; grid-template-columns:1fr 1fr; gap:8px;}
        .login-box .wh-option { padding:10px 12px; border:1px solid var(--line-2); border-radius:var(--r-2); cursor:pointer; background:var(--surface);}
        .login-box .wh-option[data-sel="1"] { border-color:var(--ink-0); background:#fff; box-shadow:inset 0 0 0 1px var(--ink-0);}
        .login-box .wh-option .code { font-family:var(--font-mono); font-size:11px; color:var(--ink-3); letter-spacing:0.04em;}
        .login-box .wh-option .name { font-size:13px; color:var(--ink-0); margin-top:2px; font-weight:500;}
      `}</style>

      <div className="login-art">
        <div className="grid-bg"/>
        <div style={{position:'relative'}}>
          <div className="mark">W</div>
          <div className="mono t-xs" style={{color:'rgba(255,255,255,0.6)',marginTop:10,letterSpacing:'0.1em'}}>WARDEN · WMS · v{`${process.env.NEXT_PUBLIC_APP_VERSION ?? '0.1.0'}`}</div>
        </div>
        <div>
          <h2>The warehouse is a ledger of trust.</h2>
          <p>Every scan is a transaction. Every task has an actor. Every bin knows what&apos;s in it — and when.</p>
          <div className="stats">
            <div className="s"><div className="n">—</div><div className="l">Tasks · today</div></div>
            <div className="s"><div className="n">—</div><div className="l">Fill rate · 30d</div></div>
            <div className="s"><div className="n">—</div><div className="l">Zones · online</div></div>
          </div>
        </div>
      </div>

      <form className="login-form" onSubmit={handleLogin}>
        <div className="login-box">
          <h1>Sign in to Warden</h1>
          <div className="lead">Supervisor access · Cedar Falls DC</div>

          <div className="field">
            <label>Work email</label>
            <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/>
          </div>
          <div className="field">
            <label>Password</label>
            <input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/>
          </div>

          {/* Warehouse selection stored in cookie on login */}
          <div className="field" style={{marginTop:18}}>
            <label>Warehouse</label>
            <div className="wh-picker">
              <div className="wh-option" data-sel={selectedWh === 'CF-01' ? '1' : '0'} onClick={() => setSelectedWh('CF-01')}>
                <div className="code">CF‑01</div>
                <div className="name">Cedar Falls DC</div>
              </div>
              <div className="wh-option" data-sel={selectedWh === 'BR-02' ? '1' : '0'} onClick={() => setSelectedWh('BR-02')}>
                <div className="code">BR‑02</div>
                <div className="name">Brookside X-dock</div>
              </div>
            </div>
          </div>

          {error && <div style={{color:'var(--red-ink)',fontSize:12,marginTop:8,padding:'6px 10px',background:'var(--red-bg)',borderRadius:'var(--r-2)'}}>{error}</div>}

          <button type="submit" className="btn btn-lg btn-primary" style={{width:'100%',marginTop:14}} disabled={loading}>
            {loading ? 'Signing in…' : <><span>Sign in</span> <Icon name="arrow-r" size={14}/></>}
          </button>
        </div>
      </form>
    </div>
  );
}
