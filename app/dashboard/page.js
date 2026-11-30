'use client';
import { useEffect, useState, useMemo } from 'react';
import AppShell from '../../components/AppShell';
import { supabase } from '../../lib/supabase';
import { money, toUSD, INFLOW, OUTFLOW } from '../../lib/format';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, Legend } from 'recharts';

const COLORS = ['#b3122a', '#4aa3ff', '#12805c', '#e8a317', '#7b3fa0', '#ff7aa8'];

// A bar with a lighter top face and a side shadow, to look like a 3D column
function Column3D(props) {
  const { x, y, width, height, fill } = props;
  if (!height || height <= 0) return null;
  const depth = Math.min(10, width / 3);
  return (
    <g>
      <rect x={x + depth} y={y - depth * 0.6} width={width} height={height} fill="rgba(20,17,15,0.12)" rx={3} />
      <rect x={x} y={y} width={width} height={height} fill={fill} rx={3} />
      <polygon points={`${x},${y} ${x + depth},${y - depth * 0.6} ${x + width + depth},${y - depth * 0.6} ${x + width},${y}`} fill="rgba(255,255,255,0.45)" />
      <polygon points={`${x + width},${y} ${x + width + depth},${y - depth * 0.6} ${x + width + depth},${y - depth * 0.6 + height} ${x + width},${y + height}`} fill="rgba(0,0,0,0.28)" />
    </g>
  );
}
const GreenColumn = (p) => <Column3D {...p} fill="url(#gIn)" />;
const RedColumn = (p) => <Column3D {...p} fill="url(#gOut)" />;

export default function Dashboard() {
  const [tx, setTx] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [projects, setProjects] = useState([]);
  const [currency, setCurrency] = useState('USD');
  const [rate, setRate] = useState(120);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [t, a, p, prof] = await Promise.all([
        supabase.from('transactions').select('*').order('tx_date', { ascending: false }),
        supabase.from('accounts').select('*'),
        supabase.from('projects').select('*'),
        supabase.from('profiles').select('preferred_currency').maybeSingle(),
      ]);
      setTx(t.data || []); setAccounts(a.data || []); setProjects(p.data || []);
      if (prof.data?.preferred_currency) setCurrency(prof.data.preferred_currency);
      setLoading(false);
    }
    load();
  }, []);

  const conv = (usd) => (currency === 'USD' ? usd : usd * rate);
  const toDisplay = (amount, cur) => {
    const usd = cur === 'USD' ? Number(amount || 0) : Number(amount || 0) / rate;
    return conv(usd);
  };

  const stats = useMemo(() => {
    let invested = 0, withdrawn = 0, received = 0, savings = 0;
    tx.forEach((t) => {
      const v = toUSD(t, rate);
      if (t.type === 'deposit') invested += v;
      if (t.type === 'withdraw') withdrawn += v;
      if (t.type === 'payment_received') received += v;
      if (t.type === 'savings') savings += v;
    });
    return { invested, withdrawn, received, savings };
  }, [tx, rate]);

  const projectStats = useMemo(() => {
    let net = 0, wins = 0, losses = 0;
    const rows = projects.map((p) => {
      const pl = Number(p.received || 0) - Number(p.spent || 0) - Number(p.fees || 0);
      const plDisplay = toDisplay(pl, p.currency);
      net += plDisplay;
      if (pl > 0) wins += 1;
      if (pl < 0) losses += 1;
      return { ...p, pl: plDisplay };
    });
    return { net, wins, losses, rows };
  }, [projects, currency, rate]);

  const monthly = useMemo(() => {
    const map = {};
    tx.forEach((t) => {
      const m = (t.tx_date || '').slice(0, 7);
      if (!m) return;
      map[m] = map[m] || { month: m, in: 0, out: 0 };
      const v = toUSD(t, rate);
      if (INFLOW.includes(t.type)) map[m].in += v;
      if (OUTFLOW.includes(t.type)) map[m].out += v;
    });
    return Object.values(map).sort((a, b) => a.month.localeCompare(b.month)).slice(-12)
      .map((r) => ({ ...r, in: +conv(r.in).toFixed(2), out: +conv(r.out).toFixed(2) }));
  }, [tx, rate, currency]);

  const byAccount = useMemo(() => {
    const map = {};
    tx.filter((t) => t.type === 'deposit').forEach((t) => {
      const name = accounts.find((a) => a.id === t.account_id)?.name || 'Unassigned';
      map[name] = (map[name] || 0) + toUSD(t, rate);
    });
    return Object.entries(map).map(([name, v]) => ({ name, value: +conv(v).toFixed(2) }));
  }, [tx, accounts, rate, currency]);

  const totalInvested = byAccount.reduce((s, r) => s + r.value, 0);
  const sym = currency === 'USD' ? '$' : '৳';
  const activeCount = projects.filter((p) => p.status === 'ongoing').length;
  const statusLabel = { ongoing: 'Ongoing', paused: 'Paused', completed: 'Completed', not_started: 'Not started' };

  if (loading) return <AppShell><p className="sub">Loading...</p></AppShell>;

  const tip = { background: '#fff', border: '1px solid #e4ded8', borderRadius: 10, color: '#14110f', boxShadow: '0 8px 24px rgba(20,17,15,0.12)' };

  return (
    <AppShell>
      <div className="header-row">
        <div>
          <h1>Dashboard</h1>
          <p className="sub" style={{ marginBottom: 0 }}>Your complete money picture, in one place.</p>
        </div>
        <div className="row" style={{ maxWidth: 360 }}>
          <div>
            <label style={{ marginTop: 0 }}>Show totals in</label>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="USD">US Dollar ($)</option>
              <option value="BDT">Taka (৳)</option>
            </select>
          </div>
          <div>
            <label style={{ marginTop: 0 }}>BDT per 1 USD</label>
            <input type="number" value={rate} onChange={(e) => setRate(Number(e.target.value) || 1)} />
          </div>
        </div>
      </div>

      <div className="grid grid-4">
        <div className="card"><div className="stat-label">Total invested</div><div className="stat-value">{money(conv(stats.invested), currency)}</div></div>
        <div className="card"><div className="stat-label">Total withdrawn</div><div className="stat-value">{money(conv(stats.withdrawn), currency)}</div></div>
        <div className="card"><div className="stat-label">Payments received</div><div className="stat-value green">{money(conv(stats.received), currency)}</div></div>
        <div className="card"><div className="stat-label">Savings kept</div><div className="stat-value amber">{money(conv(stats.savings), currency)}</div></div>
        <div className="card"><div className="stat-label">Active projects</div><div className="stat-value">{activeCount}</div></div>
        <div className="card">
          <div className="stat-label">Projects net result</div>
          <div className={'stat-value ' + (projectStats.net >= 0 ? 'green' : 'red')}>{(projectStats.net >= 0 ? '+' : '-') + money(Math.abs(projectStats.net), currency)}</div>
          <div className="sub" style={{ marginBottom: 0, fontSize: 12 }}>{projectStats.wins} profitable · {projectStats.losses} at a loss</div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="header-row" style={{ marginBottom: 12 }}>
          <h2 style={{ marginBottom: 0 }}>All projects, profit and loss</h2>
          <div className={projectStats.net >= 0 ? 'green' : 'red'} style={{ fontWeight: 800, fontSize: 18 }}>
            Total: {(projectStats.net >= 0 ? '+' : '-') + money(Math.abs(projectStats.net), currency)}
          </div>
        </div>
        {projectStats.rows.length === 0 ? <p className="sub" style={{ marginBottom: 0 }}>No projects yet. Add one from the Projects page.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Project</th><th>Status</th><th>Stage</th><th style={{ textAlign: 'right' }}>Profit / Loss</th></tr></thead>
              <tbody>
                {projectStats.rows.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.name}</b></td>
                    <td><span className={'badge ' + p.status}>{statusLabel[p.status]}</span></td>
                    <td>{p.stage || '-'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={p.pl >= 0 ? 'green' : 'red'}>{(p.pl >= 0 ? '+' : '-') + money(Math.abs(p.pl), currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-2" style={{ marginTop: 18 }}>
        <div className="card">
          <h2>Money in vs. out (monthly)</h2>
          <div style={{ height: 300 }}>
            {monthly.length === 0 ? <p className="sub">No transactions yet.</p> : (
              <ResponsiveContainer>
                <BarChart data={monthly} barGap={6} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3ddc97" /><stop offset="100%" stopColor="#0d6b4b" /></linearGradient>
                    <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ff5d73" /><stop offset="100%" stopColor="#8c0f22" /></linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e4ded8" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" stroke="#6b625b" fontSize={12} tickLine={false} />
                  <YAxis stroke="#6b625b" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tip} cursor={{ fill: 'rgba(179,18,42,0.06)' }} formatter={(v) => sym + Number(v).toLocaleString()} />
                  <Legend />
                  <Bar dataKey="in" name="Money in" shape={<GreenColumn />} maxBarSize={36} />
                  <Bar dataKey="out" name="Money out" shape={<RedColumn />} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card">
          <h2>Where your investment went</h2>
          <div style={{ height: 300, position: 'relative' }}>
            {byAccount.length === 0 ? <p className="sub">No deposits yet.</p> : (<>
              <ResponsiveContainer>
                <PieChart>
                  <defs>
                    <filter id="pieShadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#14110f" floodOpacity="0.3" /></filter>
                  </defs>
                  <Pie data={byAccount} dataKey="value" nameKey="name" innerRadius={72} outerRadius={108} paddingAngle={3} cornerRadius={6} stroke="#fff" strokeWidth={2} style={{ filter: 'url(#pieShadow)' }}>
                    {byAccount.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={tip} formatter={(v) => sym + Number(v).toLocaleString()} />
                  <Legend verticalAlign="bottom" />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ position: 'absolute', top: '40%', left: 0, right: 0, textAlign: 'center', pointerEvents: 'none' }}>
                <div className="stat-label">Total</div>
                <div style={{ fontSize: 22, fontWeight: 800 }}>{money(totalInvested, currency)}</div>
              </div>
            </>)}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
