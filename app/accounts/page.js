'use client';
import { useEffect, useMemo, useState } from 'react';
import AppShell from '../../components/AppShell';
import { supabase } from '../../lib/supabase';
import { money } from '../../lib/format';

const RATE = 120;
const TYPES = {
  bank: { label: 'Bank', icon: '🏦', from: '#1f3a5f', to: '#3d6ea5' },
  crypto: { label: 'Crypto', icon: '₿', from: '#3b2a0b', to: '#b8860b' },
  stock: { label: 'Stock', icon: '📈', from: '#0f3d2e', to: '#1f8a64' },
  freelance: { label: 'Freelance', icon: '💼', from: '#3a1b4f', to: '#7b3fa0' },
  savings: { label: 'Savings', icon: '🐷', from: '#5a1220', to: '#b3122a' },
  mobile_banking: { label: 'Mobile', icon: '📱', from: '#1b3a3f', to: '#2a8a96' },
  other: { label: 'Other', icon: '◆', from: '#2a2a2e', to: '#55555c' },
};
const empty = { name: '', type: 'bank', currency: 'USD', notes: '' };

function toCurrency(tx, accCurrency) {
  const amount = Number(tx.amount || 0);
  if (tx.currency === accCurrency) return amount;
  const rate = Number(tx.usd_rate) || RATE;
  return accCurrency === 'USD' ? amount / rate : amount * rate;
}

export default function Accounts() {
  const [accounts, setAccounts] = useState([]);
  const [tx, setTx] = useState([]);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const [a, t] = await Promise.all([
      supabase.from('accounts').select('*').order('created_at'),
      supabase.from('transactions').select('*').order('tx_date', { ascending: false }),
    ]);
    setAccounts(a.data || []); setTx(t.data || []); setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const stats = useMemo(() => {
    const map = {};
    accounts.forEach((a) => {
      let inflow = 0, outflow = 0, fees = 0, last = null;
      tx.filter((t) => t.account_id === a.id).forEach((t) => {
        const v = toCurrency(t, a.currency);
        if (['deposit', 'savings', 'income', 'payment_received'].includes(t.type)) inflow += v;
        if (['withdraw', 'expense'].includes(t.type)) outflow += v;
        fees += Number(t.fee || 0);
        if (!last || t.tx_date > last) last = t.tx_date;
      });
      map[a.id] = { inflow, outflow, fees, balance: inflow - outflow - fees, last };
    });
    return map;
  }, [accounts, tx]);

  const totalUSD = accounts.reduce((s, a) => {
    const b = stats[a.id]?.balance || 0;
    return s + (a.currency === 'USD' ? b : b / RATE);
  }, 0);
  const totalIn = accounts.reduce((s, a) => s + (a.currency === 'USD' ? stats[a.id]?.inflow || 0 : (stats[a.id]?.inflow || 0) / RATE), 0);
  const totalOut = accounts.reduce((s, a) => s + (a.currency === 'USD' ? stats[a.id]?.outflow || 0 : (stats[a.id]?.outflow || 0) / RATE), 0);

  const shown = accounts.filter((a) => tab === 'all' || a.type === tab);
  const tabs = ['all', ...Object.keys(TYPES).filter((k) => accounts.some((a) => a.type === k))];
  const sel = accounts.find((a) => a.id === selected);
  const selTx = sel ? tx.filter((t) => t.account_id === sel.id) : [];

  async function save(e) {
    e.preventDefault(); setError('');
    const q = editId ? supabase.from('accounts').update(form).eq('id', editId) : supabase.from('accounts').insert(form);
    const { error } = await q;
    if (error) return setError(error.message);
    setOpen(false); setForm(empty); setEditId(null); load();
  }

  async function remove(id) {
    if (!confirm('Delete this account? Its transactions stay but lose the account link.')) return;
    await supabase.from('accounts').delete().eq('id', id);
    setSelected(null); load();
  }

  return (
    <AppShell>
      <div className="header-row">
        <div><h1>Accounts</h1><p className="sub" style={{ marginBottom: 0 }}>Every bank, wallet and platform where your money lives.</p></div>
        <button className="btn" onClick={() => { setForm(empty); setEditId(null); setOpen(true); }}>+ Add account</button>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <div className="card"><div className="stat-label">Total net worth</div><div className={'stat-value ' + (totalUSD >= 0 ? '' : 'red')}>{money(totalUSD, 'USD')}</div></div>
        <div className="card"><div className="stat-label">Accounts</div><div className="stat-value">{accounts.length}</div></div>
        <div className="card"><div className="stat-label">Total deposited</div><div className="stat-value green">{money(totalIn, 'USD')}</div></div>
        <div className="card"><div className="stat-label">Total withdrawn</div><div className="stat-value red">{money(totalOut, 'USD')}</div></div>
      </div>

      {accounts.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
          {tabs.map((k) => (
            <button key={k} onClick={() => setTab(k)}
              className={tab === k ? 'btn' : 'btn-ghost'} style={{ padding: '8px 16px', fontSize: 13 }}>
              {k === 'all' ? 'All' : TYPES[k].label}
            </button>
          ))}
        </div>
      )}

      {loading && <p className="sub">Loading...</p>}

      {!loading && accounts.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <div style={{ fontSize: 40, marginBottom: 10 }}>🏦</div>
          <h2>No accounts yet</h2>
          <p className="sub">Add your first bank, wallet or platform to start tracking balances.</p>
          <button className="btn" onClick={() => { setForm(empty); setEditId(null); setOpen(true); }}>+ Add your first account</button>
        </div>
      )}

      <div className="grid grid-2">
        {shown.map((a) => {
          const T = TYPES[a.type] || TYPES.other;
          const s = stats[a.id] || { balance: 0, inflow: 0, outflow: 0, last: null };
          return (
            <div key={a.id} onClick={() => setSelected(a.id)}
              style={{
                cursor: 'pointer', color: '#fff', padding: 22, minHeight: 190,
                background: 'linear-gradient(135deg, ' + T.from + ', ' + T.to + ')',
                borderRadius: '8px 22px 8px 22px', position: 'relative', overflow: 'hidden',
                boxShadow: '0 12px 30px rgba(20,17,15,0.22)', border: '1px solid rgba(255,255,255,0.15)',
                transition: 'transform .2s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-4px)')}
              onMouseLeave={(e) => (e.currentTarget.style.transform = 'none')}>
              <div style={{ position: 'absolute', right: -30, top: -30, width: 140, height: 140, borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative' }}>
                <div style={{ fontSize: 13, letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.85 }}>{T.icon} {T.label}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>{a.currency}</div>
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 14, position: 'relative' }}>{a.name}</div>
              <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-1px', marginTop: 6, position: 'relative' }}>{money(s.balance, a.currency)}</div>
              <div style={{ display: 'flex', gap: 22, marginTop: 14, fontSize: 12, position: 'relative' }}>
                <div><div style={{ opacity: 0.7 }}>In</div><b>{money(s.inflow, a.currency)}</b></div>
                <div><div style={{ opacity: 0.7 }}>Out</div><b>{money(s.outflow, a.currency)}</b></div>
                <div><div style={{ opacity: 0.7 }}>Last activity</div><b>{s.last || 'None'}</b></div>
              </div>
            </div>
          );
        })}
      </div>

      {sel && (
        <div className="modal-bg" onClick={() => setSelected(null)}>
          <div className="card modal" onClick={(e) => e.stopPropagation()}>
            <div className="header-row" style={{ marginBottom: 8 }}>
              <div><h2 style={{ marginBottom: 2 }}>{sel.name}</h2><span className="badge">{(TYPES[sel.type] || TYPES.other).label} · {sel.currency}</span></div>
              <div style={{ textAlign: 'right' }}><div className="stat-label">Balance</div><div className="stat-value">{money(stats[sel.id]?.balance || 0, sel.currency)}</div></div>
            </div>
            {sel.notes && <p className="sub">{sel.notes}</p>}
            <h2 style={{ marginTop: 14 }}>Transactions ({selTx.length})</h2>
            <div className="table-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}>
              <table>
                <thead><tr><th>Date</th><th>Type</th><th>Amount</th></tr></thead>
                <tbody>
                  {selTx.map((t) => (
                    <tr key={t.id}><td>{t.tx_date}</td><td>{t.type.replace('_', ' ')}</td><td>{money(t.amount, t.currency)}</td></tr>
                  ))}
                  {selTx.length === 0 && <tr><td colSpan={3} className="sub">No transactions for this account yet.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="row" style={{ marginTop: 18 }}>
              <button className="btn-ghost" onClick={() => { setForm({ name: sel.name, type: sel.type, currency: sel.currency, notes: sel.notes || '' }); setEditId(sel.id); setSelected(null); setOpen(true); }}>Edit</button>
              <button className="btn-danger" onClick={() => remove(sel.id)}>Delete</button>
              <button className="btn-ghost" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="modal-bg" onClick={() => setOpen(false)}>
          <form className="card modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2>{editId ? 'Edit account' : 'Add account'}</h2>
            <label>Name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Binance, City Bank, bKash" required />
            <div className="row">
              <div><label>Type</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select></div>
              <div><label>Currency</label>
                <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  <option value="USD">USD ($)</option><option value="BDT">BDT (৳)</option>
                </select></div>
            </div>
            <label>Notes</label>
            <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            {error && <p className="error">{error}</p>}
            <div className="row" style={{ marginTop: 18 }}>
              <button className="btn">Save</button>
              <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
