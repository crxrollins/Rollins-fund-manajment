'use client';
import { useEffect, useMemo, useState } from 'react';
import AppShell from '../../components/AppShell';
import ScreenshotPicker from '../../components/ScreenshotPicker';
import { supabase } from '../../lib/supabase';
import { money } from '../../lib/format';

const STATUSES = { not_started: 'Not started', ongoing: 'Ongoing', paused: 'Paused', completed: 'Completed' };
const RATE = 120;
const empty = {
  name: '', description: '', client: '', status: 'ongoing', stage: '', start_date: '', end_date: '',
  budget: '', spent: '', received: '', fees: '', currency: 'USD', notes: '', screenshots: [],
};

const num = (v) => (v === '' || v == null ? 0 : Number(v));
const profit = (p) => num(p.received) - num(p.spent) - num(p.fees);
const isLink = (s) => /^https?:\/\//i.test((s || '').trim());

export default function Projects() {
  const [projects, setProjects] = useState([]);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('new');
  const [detail, setDetail] = useState(null);
  const [thumbs, setThumbs] = useState({});
  const [big, setBig] = useState(null);

  async function load() {
    const { data } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
    const list = data || [];
    setProjects(list);
    const all = list.flatMap((p) => p.screenshots || []);
    if (all.length) {
      const { data: signed } = await supabase.storage.from('screenshots').createSignedUrls(all, 3600);
      const map = {};
      (signed || []).forEach((d) => { if (d.signedUrl) map[d.path] = d.signedUrl; });
      setThumbs(map);
    }
  }
  useEffect(() => { load(); }, []);

  const totals = useMemo(() => {
    let spent = 0, received = 0, net = 0;
    projects.forEach((p) => {
      const f = p.currency === 'USD' ? 1 : 1 / RATE;
      spent += num(p.spent) * f;
      received += num(p.received) * f;
      net += profit(p) * f;
    });
    return { spent, received, net };
  }, [projects]);

  const shown = useMemo(() => {
    let list = projects.filter((p) =>
      (!filter || p.status === filter) &&
      (!search || (p.name || '').toLowerCase().includes(search.toLowerCase())));
    if (sort === 'profit') list = [...list].sort((a, b) => profit(b) - profit(a));
    if (sort === 'loss') list = [...list].sort((a, b) => profit(a) - profit(b));
    if (sort === 'name') list = [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    return list;
  }, [projects, filter, search, sort]);

  async function save(e) {
    e.preventDefault(); setError('');
    const payload = {
      ...form,
      budget: form.budget === '' ? null : Number(form.budget),
      spent: num(form.spent), received: num(form.received), fees: num(form.fees),
      start_date: form.start_date || null, end_date: form.end_date || null,
    };
    const q = editId ? supabase.from('projects').update(payload).eq('id', editId) : supabase.from('projects').insert(payload);
    const { error } = await q;
    if (error) return setError(error.message);
    setOpen(false); setForm(empty); setEditId(null); load();
  }

  async function remove(id) {
    if (!confirm('Delete this project?')) return;
    await supabase.from('projects').delete().eq('id', id);
    setDetail(null); load();
  }

  function edit(p) {
    setForm({
      name: p.name, description: p.description || '', client: p.client || '', status: p.status, stage: p.stage || '',
      start_date: p.start_date || '', end_date: p.end_date || '', budget: p.budget ?? '',
      spent: p.spent ?? '', received: p.received ?? '', fees: p.fees ?? '',
      currency: p.currency, notes: p.notes || '', screenshots: p.screenshots || [],
    });
    setEditId(p.id); setDetail(null); setOpen(true);
  }

  const d = projects.find((p) => p.id === detail);

  return (
    <AppShell>
      <div className="header-row">
        <div><h1>Projects</h1><p className="sub" style={{ marginBottom: 0 }}>Everything you work on, at a glance.</p></div>
        <button className="btn" onClick={() => { setForm(empty); setEditId(null); setOpen(true); }}>+ New project</button>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        <div className="card"><div className="stat-label">Projects</div><div className="stat-value">{projects.length}</div></div>
        <div className="card"><div className="stat-label">Total spent</div><div className="stat-value red">{money(totals.spent, 'USD')}</div></div>
        <div className="card"><div className="stat-label">Total received</div><div className="stat-value green">{money(totals.received, 'USD')}</div></div>
        <div className="card"><div className="stat-label">Net profit / loss</div><div className={'stat-value ' + (totals.net >= 0 ? 'green' : 'red')}>{(totals.net >= 0 ? '+' : '-') + money(Math.abs(totals.net), 'USD')}</div></div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row">
          <div><label style={{ marginTop: 0 }}>Search</label><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Project name" /></div>
          <div><label style={{ marginTop: 0 }}>Status</label>
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All</option>
              {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div><label style={{ marginTop: 0 }}>Sort by</label>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="new">Newest</option>
              <option value="profit">Most profit</option>
              <option value="loss">Most loss</option>
              <option value="name">Name</option>
            </select></div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))' }}>
        {shown.map((p) => {
          const pl = profit(p);
          return (
            <div className="card" key={p.id} style={{ padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <h2 style={{ marginBottom: 0, fontSize: 16, wordBreak: 'break-word' }}>{p.name}</h2>
                <span className={'badge ' + p.status} style={{ whiteSpace: 'nowrap' }}>{STATUSES[p.status]}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
                <div><div className="stat-label">Spent</div><div style={{ fontWeight: 700 }}>{money(p.spent, p.currency)}</div></div>
                <div style={{ textAlign: 'right' }}><div className="stat-label">{pl >= 0 ? 'Profit' : 'Loss'}</div><div className={pl >= 0 ? 'green' : 'red'} style={{ fontWeight: 800, fontSize: 18 }}>{money(Math.abs(pl), p.currency)}</div></div>
              </div>
              <div className="row" style={{ marginTop: 12, gap: 8 }}>
                <button className="btn" style={{ padding: '7px 10px', fontSize: 13 }} onClick={() => setDetail(p.id)}>Details</button>
                <button className="btn-ghost" style={{ padding: '7px 10px', fontSize: 13 }} onClick={() => edit(p)}>Edit</button>
                <button className="btn-danger" onClick={() => remove(p.id)}>Delete</button>
              </div>
            </div>
          );
        })}
      </div>
      {shown.length === 0 && <p className="sub">No projects found.</p>}

      {d && (
        <div className="modal-bg" onClick={() => setDetail(null)}>
          <div className="card modal" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="header-row" style={{ marginBottom: 6 }}>
              <h2 style={{ marginBottom: 0, fontSize: 22 }}>{d.name}</h2>
              <span className={'badge ' + d.status}>{STATUSES[d.status]}</span>
            </div>
            <p className="sub" style={{ marginBottom: 14 }}>Stage: <b style={{ color: 'var(--text)' }}>{d.stage || 'Not set'}</b> · {d.start_date || '?'} → {d.end_date || 'ongoing'}</p>

            <div className="grid grid-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
              <div><div className="stat-label">Spent</div><b className="red">{money(d.spent, d.currency)}</b></div>
              <div><div className="stat-label">Received</div><b className="green">{money(d.received, d.currency)}</b></div>
              <div><div className="stat-label">Fees</div><b>{money(d.fees, d.currency)}</b></div>
              {d.budget != null && <div><div className="stat-label">Budget</div><b>{money(d.budget, d.currency)}</b></div>}
            </div>

            <div style={{ marginTop: 14, padding: 14, background: 'var(--panel-2)', borderRadius: 10 }}>
              <div className="stat-label">{profit(d) >= 0 ? 'Profit' : 'Loss'}</div>
              <div className={profit(d) >= 0 ? 'green' : 'red'} style={{ fontSize: 26, fontWeight: 800 }}>{money(Math.abs(profit(d)), d.currency)}</div>
            </div>

            {d.client && (<>
              <label>Client / source</label>
              {isLink(d.client) ? <a href={d.client} target="_blank" rel="noreferrer" style={{ color: 'var(--red)', fontWeight: 600, wordBreak: 'break-all' }}>{d.client}</a> : <p>{d.client}</p>}
            </>)}
            {d.description && (<><label>Description</label><p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{d.description}</p></>)}
            {d.notes && (<><label>Notes</label><p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{d.notes}</p></>)}

            {(d.screenshots || []).length > 0 && (<>
              <label>Screenshots</label>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {d.screenshots.map((s) => thumbs[s] ? (
                  <img key={s} src={thumbs[s]} alt="proof" onClick={() => setBig(thumbs[s])}
                    style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border)', cursor: 'zoom-in' }} />
                ) : null)}
              </div>
            </>)}

            <div className="row" style={{ marginTop: 20 }}>
              <button className="btn" onClick={() => edit(d)}>Edit</button>
              <button className="btn-danger" onClick={() => remove(d.id)}>Delete</button>
              <button className="btn-ghost" onClick={() => setDetail(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {big && (
        <div className="modal-bg" style={{ zIndex: 100 }} onClick={() => setBig(null)}>
          <img src={big} alt="screenshot" style={{ maxWidth: '95vw', maxHeight: '90vh', borderRadius: 12 }} />
        </div>
      )}

      {open && (
        <div className="modal-bg" onClick={() => setOpen(false)}>
          <form className="card modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2>{editId ? 'Edit project' : 'New project'}</h2>
            <label>Project name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <label>Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <div className="row">
              <div><label>Client / source</label><input value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} /></div>
              <div><label>Status</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></div>
            </div>
            <label>Current stage (e.g. planning, working, review, delivery)</label>
            <input value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} />
            <div className="row">
              <div><label>Start date</label><input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
              <div><label>End date</label><input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></div>
            </div>
            <div className="row">
              <div><label>Currency</label>
                <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  <option value="USD">USD ($)</option><option value="BDT">BDT (৳)</option>
                </select></div>
              <div><label>Budget / expected amount</label><input type="number" step="0.01" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} /></div>
            </div>
            <div className="row">
              <div><label>Total spent</label><input type="number" step="0.01" min="0" value={form.spent} onChange={(e) => setForm({ ...form, spent: e.target.value })} /></div>
              <div><label>Total received</label><input type="number" step="0.01" min="0" value={form.received} onChange={(e) => setForm({ ...form, received: e.target.value })} /></div>
              <div><label>Fees paid</label><input type="number" step="0.01" min="0" value={form.fees} onChange={(e) => setForm({ ...form, fees: e.target.value })} /></div>
            </div>
            <label>Notes</label>
            <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            <ScreenshotPicker paths={form.screenshots} onChange={(p) => setForm({ ...form, screenshots: p })} />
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
