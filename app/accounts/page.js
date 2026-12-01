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
const emptyPending = { title: '', amount: '', currency: 'USD', project_id: '', expected_month: '', days_worked: '', notes: '' };

function toCurrency(tx, accCurrency) {
  const amount = Number(tx.amount || 0);
  if (tx.currency === accCurrency) return amount;
  const rate = Number(tx.usd_rate) || RATE;
  return accCurrency === 'USD' ? amount / rate : amount * rate;
}

export default function Accounts() {
  const [accounts, setAccounts] = useState([]);
  const [tx, setTx] = useState([]);
  const [pending, setPending] = useState([]);
  const [projects, setProjects] = useState([]);
  const [form, setForm] = useState(empty);
  const [pForm, setPForm] = useState(emptyPending);
  const [editId, setEditId] = useState(null);
  const [pEditId, setPEditId] = useState(null);
  const [open, setOpen] = useState(false);
  const [pOpen, setPOpen] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const [a, t, pp, pr] = await Promise.all([
      supabase.from('accounts').select('*').order('created_at'),
      supabase.from('transactions').select('*').order('tx_date', { ascending: false }),
      supabase.from('pending_payments').select('*').order('created_at', { ascending: false }),
      supabase.from('projects').select('id,name'),
    ]);
    setAccounts(a.data || []); setTx(t.data || []); setPending(pp.data || []); setProjects(pr.data || []);
    setLoading(false);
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

  const waiting = pending.filter((p) => p.status === 'pending');
  const pendingUSD = waiting.reduce((s, p) => s + (p.currency === 'USD' ? Number(p.amount) : Number(p.amount) / RATE), 0);
  const projName = (id) => projects.find((p) => p.id === id)?.name || 'No project';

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

  async function savePending(e) {
    e.preventDefault(); setError('');
    const payload = {
      title: pForm.title, amount: Number(pForm.amount || 0), currency: pForm.currency,
      project_id: pForm.project_id || null, expected_month: pForm.expected_month || null,
      days_worked: pForm.days_worked === '' ? null : Number(pForm.days_worked), notes: pForm.notes,
    };
    const q = pEditId ? supabase.from('pending_payments').update(payload).eq('id', pEditId) : supabase.from('pending_payments').insert(payload);
    const { error } = await q;
    if (error) return setError(error.message);
    setPOpen(false); setPForm(emptyPending); setPEditId(null); load();
  }

  async function removePending(id) {
    if (!confirm('Delete this pending entry?')) return;
    await supabase.from('pending_payments').delete().eq('id', id);
    load();
  }

  async function markReceived(p) {
    if (!confirm('Mark this payment as received?')) return;
    await supabase.from('pending_payments').update({ status: 'received' }).eq('id', p.id);
    if (p.project_id) {
      const { data } = await supabase.from('projects').select('received,currency').eq('id', p.project_id).maybeSingle();
      if (data) {
        let add = Number(p.amount);
        if (data.currency !== p.currency) add = data.currency === 'USD' ? add / RATE : add * RATE;
        await supabase.from('projects').update({ received: Number(data.received || 0) + add }).eq('id', p.project_id);
      }
    }
    load();
  }

  function editPending(p) {
    setPForm({
      title: p.title, amount: String(p.amount), currency: p.currency, project_id: p.project_id || '',
      expected_month: p.expected_month || '', days_worked: p.days_worked ?? '', notes: p.notes || '',
    });
    setPEditId(p.id); setPOpen(true);
  }

  return (
    <AppShell>
      <div className="header-row">
        <div><h1>Accounts</h1><p className="sub" style={{ marginBottom: 0 }}>Every bank, wallet and platform where your money lives.</p></div>
        <div className="row" style={{ maxWidth: 360 }}>
          <button className="btn-ghost" onClick={() => { setPForm(emptyPending); setPEditId(null); setPOpen(true); }}>+ Add pending</button>
          <button className="btn" onClick={() => { setForm(empty); setEditId(null); setOpen(true); }}>+ Add account</button>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <div className="card"><div className="stat-label">Total net worth</div><div className={'stat-value ' + (totalUSD >= 0 ? '' : 'red')}>{money(totalUSD, 'USD')}</div></div>
        <div className="card"><div className="stat-label">Accounts</div><div className="stat-value">{accounts.length}</div></div>
        <div className="card"><div className="stat-label">Total deposited</div><div className="stat-value green">{money(totalIn, 'USD')}</div></div>
        <div className="card"><div className="stat-label">Total withdrawn</div><div className="stat-value red">{money(totalOut, 'USD')}</div></div>
        <div className="card" style={{ borderTopColor: '#e8a317' }}>
          <div className="stat-label">Total pending balance</div>
          <div className="stat-value amber">{money(pendingUSD, 'USD')}</div>
          <div className="sub" style={{ marginBottom: 0, fontSize: 12 }}>{waiting.length} payment{waiting.length === 1 ? '' : 's'} waiting</div>
        </div>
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

      <div className="card" style={{ marginTop: 24, borderTopColor: '#e8a317' }}>
        <div className="header-row" style={{ marginBottom: 12 }}>
          <div>
            <h2 style={{ marginBottom: 2 }}>Pending payments</h2>
            <p className="sub" style={{ marginBottom: 0, fontSize: 13 }}>Money you have earned but not received yet.</p>
          </div>
          <div style={{ textAlign: 'right' }}><div className="stat-label">Total pending</div><div className="amber" style={{ fontWeight: 800, fontSize: 22 }}>{money(pendingUSD, 'USD')}</div></div>
        </div>
        {waiting.length === 0 ? (
          <p className="sub" style={{ marginBottom: 0 }}>Nothing pending. Use "Add pending" when you are owed a payment.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>For</th><th>Project</th><th>Expected</th><th>Days</th><th style={{ textAlign: 'right' }}>Amount</th><th></th></tr></thead>
              <tbody>
                {waiting.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.title}</b>{p.notes && <div className="sub" style={{ marginBottom: 0, fontSize: 12 }}>{p.notes}</div>}</td>
                    <td>{projName(p.project_id)}</td>
                    <td>{p.expected_month || '-'}</td>
                    <td>{p.days_worked ?? '-'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className="amber">{money(p.amount, p.currency)}</td>
                    <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                      <button className="btn" style={{ padding: '5px 10px', fontSize: 12, marginRight: 6 }} onClick={() => markReceived(p)}>Mark received</button>
                      <button className="btn-ghost" style={{ padding: '4px 10px', marginRight: 6 }} onClick={() => editPending(p)}>Edit</button>
                      <button className="btn-danger" onClick={() => removePending(p.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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

      {pOpen && (
        <div className="modal-bg" onClick={() => setPOpen(false)}>
          <form className="card modal" onClick={(e) => e.stopPropagation()} onSubmit={savePending}>
            <h2>{pEditId ? 'Edit pending payment' : 'Add pending payment'}</h2>
            <label>What is it for?</label>
            <input value={pForm.title} onChange={(e) => setPForm({ ...pForm, title: e.target.value })} placeholder="e.g. Logo design, month 2 salary" required />
            <div className="row">
              <div><label>Amount you will get</label><input type="number" step="0.01" min="0" value={pForm.amount} onChange={(e) => setPForm({ ...pForm, amount: e.target.value })} required /></div>
              <div><label>Currency</label>
                <select value={pForm.currency} onChange={(e) => setPForm({ ...pForm, currency: e.target.value })}>
                  <option value="USD">USD ($)</option><option value="BDT">BDT (৳)</option>
                </select></div>
            </div>
            <label>Which project?</label>
            <select value={pForm.project_id} onChange={(e) => setPForm({ ...pForm, project_id: e.target.value })}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="row">
              <div><label>Expected month</label><input type="month" value={pForm.expected_month} onChange={(e) => setPForm({ ...pForm, expected_month: e.target.value })} /></div>
              <div><label>Days worked</label><input type="number" min="0" value={pForm.days_worked} onChange={(e) => setPForm({ ...pForm, days_worked: e.target.value })} /></div>
            </div>
            <label>Notes</label>
            <textarea rows={3} value={pForm.notes} onChange={(e) => setPForm({ ...pForm, notes: e.target.value })} />
            {error && <p className="error">{error}</p>}
            <div className="row" style={{ marginTop: 18 }}>
              <button className="btn">Save</button>
              <button type="button" className="btn-ghost" onClick={() => setPOpen(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
