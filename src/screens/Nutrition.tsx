import { useEffect, useState } from 'react';
import { refreshNutrition } from '../macros';
import { SECTIONS, type NutritionRow } from '../../shared/types';
import { api, ApiError } from '../api';

const STATUS = { missing: 'Not looked up', none: 'No USDA match', matched: 'Matched', checked: 'Checked ✓' } as const;

function Row({ r, onChange }: { r: NutritionRow; onChange: () => void }) {
  const [fdc, setFdc] = useState('');
  const [grams, setGrams] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const remove = async () => {
    try { await api.deleteFood(r.id); onChange(); }
    catch (e) { setRemoving(false); setMsg(e instanceof ApiError ? e.message : 'Could not remove it'); }
  };
  const run = async (body: Parameters<typeof api.patchNutrition>[1]) => {
    setMsg('Saving…');
    try { await api.patchNutrition(r.id, body); setMsg(''); onChange(); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'Could not save'); }
  };
  const n = r.nutrients;
  return (
    <li className="card nrow">
      <div className="nhead">
        {renaming !== null ? (
          <form className="row renameform" onSubmit={(e) => { e.preventDefault(); if (renaming.trim()) { run({ name: renaming.trim() }); setRenaming(null); } }}>
            <label className="sr" htmlFor={`rename-${r.id}`}>New name for {r.name}</label>
            <input id={`rename-${r.id}`} value={renaming} maxLength={60} autoFocus onChange={(e) => setRenaming(e.target.value)} />
            <button type="submit" className="pill on">Save</button>
            <button type="button" className="pill" onClick={() => setRenaming(null)}>Cancel</button>
          </form>
        ) : <strong>{r.name}</strong>}
        <span className={`chip small ${r.status === 'checked' ? 'green' : r.status === 'matched' ? '' : 'orange'}`}>{STATUS[r.status]}</span></div>
      {r.fdc_desc && <span className="small">USDA: {r.fdc_desc}{r.fdc_id ? ` (#${r.fdc_id})` : ''}</span>}
      {n && <span className="small">Per 100 g: {n.kcal} kcal · {n.protein} g protein · {n.fiber} g fiber</span>}
      {Object.keys(r.unit_grams).length > 0 && <span className="small">Weights: {Object.entries(r.unit_grams).map(([u, g]) => `1 ${u} = ${g} g`).join(' · ')}</span>}
      {r.nutrients_suspect && <span className="warn">These numbers can't be right for {r.name.toLowerCase()}: probably the wrong USDA food. Paste a better match's number below. Not counted until fixed.</span>}
      {r.units_suspect.map((u) => <span key={u} className="warn">1 {u} = {r.unit_grams[u]} g looks wrong (probably a whole package). Fix it below. Not counted until fixed.</span>)}
      {r.status !== 'missing' && [...r.units_missing, ...r.units_suspect].map((u) => (
        <form key={u} className="row" onSubmit={(e) => { e.preventDefault(); const g = Number(grams[u]); if (g > 0) run({ unit_grams: { [u]: g } }); }}>
          <label className="small">How many grams is 1 {u} of {r.name.toLowerCase()}?
            <input type="number" inputMode="decimal" min={1} value={grams[u] ?? ''} onChange={(e) => setGrams({ ...grams, [u]: e.target.value })} />
          </label>
          <button className="pill" type="submit">Save</button>
        </form>
      ))}
      <div className="row">
        {r.status === 'matched' && <button type="button" className="pill" onClick={() => run({ status: 'checked' })}>Looks right</button>}
        {r.status !== 'missing' && <form className="row" onSubmit={(e) => { e.preventDefault(); const id = Number(fdc); if (id > 0) run({ fdc_id: id }); }}>
          <label className="sr" htmlFor={`fdc-${r.id}`}>USDA food number for {r.name}</label>
          <input id={`fdc-${r.id}`} className="fdc" inputMode="numeric" placeholder="USDA #" value={fdc} onChange={(e) => setFdc(e.target.value.replace(/\D/g, ''))} />
          <button className="pill" type="submit">Use this match</button>
        </form>}
      </div>
      {msg && <span className="small" role="status">{msg}</span>}
      <div className="foodactions">
        {renaming === null && <button type="button" className="linkbtn" onClick={() => setRenaming(r.name)}>Rename</button>}
        {removing ? (
          <span className="confirm">Remove {r.name}?
            <button type="button" className="pill danger" onClick={remove}>Yes, remove</button>
            <button type="button" className="pill" onClick={() => setRemoving(false)}>Keep it</button>
          </span>
        ) : <button type="button" className="linkbtn danger" onClick={() => setRemoving(true)}>Remove</button>}
      </div>
    </li>
  );
}

export default function Nutrition() {
  const [rows, setRows] = useState<NutritionRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const load = () => { refreshNutrition(); return api.nutrition().then(setRows).catch(() => setError('Could not load')); };
  const [newName, setNewName] = useState('');
  const [newSection, setNewSection] = useState<string>('Produce');
  const [query, setQuery] = useState('');
  const addFood = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (rows?.some((r) => r.name.toLowerCase() === name.toLowerCase())) { setQuery(name); setNewName(''); return; }
    try { await api.addIngredient(name, newSection); setNewName(''); setQuery(name); await load(); lookupAll(); }
    catch (err) { setError(err instanceof ApiError ? err.message : 'Could not add that food'); }
  };
  useEffect(() => { load(); }, []);

  const lookupAll = async () => {
    setBusy(true); setError(''); setProgress('Asking USDA… this takes a few seconds per batch.');
    try {
      let matched = 0;
      for (let i = 0; i < 20; i++) {
        const r = await api.lookupNutrition();
        matched += r.done.length;
        setProgress(`Looked up ${matched}… ${r.remaining} to go`);
        if (r.errors?.length) setError(`Some didn't work: ${r.errors[0]}`);
        if (r.remaining === 0 || r.done.length === 0) break;
        load();
      }
      setProgress('Done. Give the matches a quick look below.');
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Lookup failed'); setProgress(''); }
    setBusy(false); load();
  };

  const missing = rows?.filter((r) => r.status === 'missing').length ?? 0;
  const needsGrams = rows?.filter((r) => r.status !== 'missing' && r.units_missing.length > 0).length ?? 0;
  const suspect = rows?.filter((r) => r.nutrients_suspect || r.units_suspect.length > 0).length ?? 0;
  return (
    <section className="narrow">
      <div className="eyebrow">Every food the app knows</div>
      <h1>Nutrition</h1>
      <p className="small">Each ingredient is matched to a food in USDA FoodData Central, which supplies its protein, fiber and calories. Find a better match at fdc.nal.usda.gov and paste its number to swap it.</p>
      <div className="row actions">
        <button type="button" className="pill on" onClick={lookupAll} disabled={busy || missing === 0}>{busy ? 'Looking up…' : `Look up missing (${missing})`}</button>
        {needsGrams > 0 && <span className="small">{needsGrams} need a weight</span>}
        {suspect > 0 && <span className="small warn">{suspect} look wrong (at the top)</span>}
      </div>
      {progress && <p className="small" role="status">{progress}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <form className="card addfood" onSubmit={addFood}>
        <strong>Add a food</strong>
        <div className="row">
          <label className="sr" htmlFor="food-name">Food name</label>
          <input id="food-name" value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} placeholder="Cottage cheese" />
          <label className="sr" htmlFor="food-section">Section</label>
          <select id="food-section" value={newSection} onChange={(e) => setNewSection(e.target.value)}>{SECTIONS.map((s) => <option key={s}>{s}</option>)}</select>
          <button type="submit" className="pill on" disabled={!newName.trim() || busy}>Add and look up</button>
        </div>
        <span className="small">It's looked up in USDA right away, and you can use it in any meal.</span>
      </form>
      <div className="addrow">
        <label className="sr" htmlFor="food-search">Search foods</label>
        <input id="food-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search foods" />
      </div>
      {!rows ? <p className="muted">Loading…</p> : (
        <ul className="list plain-list">{rows.filter((r) => !query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase())).map((r) => <Row key={r.id} r={r} onChange={load} />)}</ul>
      )}
    </section>
  );
}
