import { useState, type FormEvent } from 'react';
import { GOALS, type Goal, type Household, type Member, type MemberPatch } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../icons';
import { Modal } from '../components/Modal';

function GoalPicker({ value, onChange }: { value: Goal[]; onChange: (g: Goal[]) => void }) {
  const toggle = (g: Goal) => onChange(value.includes(g) ? value.filter((x) => x !== g) : [...value, g]);
  return (
    <details className="dropdown">
      <summary>
        <span className="summary">{value.length ? value.join(', ') : 'Choose goals'}</span>
        <Icon name="down" size={18} />
      </summary>
      <div className="menu" role="group" aria-label="Goals">
        {GOALS.map((g) => (
          <label key={g}>
            <input type="checkbox" checked={value.includes(g)} onChange={() => toggle(g)} />
            {g}
          </label>
        ))}
      </div>
    </details>
  );
}

function TargetInput({ label, unit, value, onSave }: {
  label: string; unit: string; value: number | null; onSave: (v: number | null) => void;
}) {
  const [text, setText] = useState(value?.toString() ?? '');
  const commit = () => {
    const v = text.trim() === '' ? null : Math.round(Number(text));
    if (v === null || Number.isFinite(v)) onSave(v);
  };
  return (
    <label className="target">
      {label}
      <span className="box">
        <input type="number" inputMode="numeric" min={0} placeholder="—" value={text}
          onChange={(e) => setText(e.target.value)} onBlur={commit} />
        <span>{unit}</span>
      </span>
    </label>
  );
}

function MemberCard({ m, onSaved }: { m: Member; onSaved: () => void }) {
  const [status, setStatus] = useState('');
  const [safeOpen, setSafeOpen] = useState(false);
  const [fallOpen, setFallOpen] = useState(false);
  const save = async (patch: MemberPatch) => {
    setStatus('Saving…');
    try { await api.patchMember(m.id, patch); setStatus('Saved'); onSaved(); }
    catch { setStatus('Could not save'); }
  };
  return (
    <article className="card member">
      <header>
        <span className="dot big" style={{ background: m.color }}>{m.name[0]}</span>
        <h2>{m.name}</h2>
        <span className="muted small" aria-live="polite">{status}</span>
      </header>

      <div className="label">Goals</div>
      <GoalPicker value={m.goals} onChange={(goals) => save({ goals })} />

      {m.track_numbers && (
        <>
          <div className="label">Daily targets</div>
          <div className="targets">
            <TargetInput label="Protein" unit="g" value={m.target_protein_g} onSave={(v) => save({ target_protein_g: v })} />
            <TargetInput label="Fiber" unit="g" value={m.target_fiber_g} onSave={(v) => save({ target_fiber_g: v })} />
            <TargetInput label="Calories" unit="kcal" value={m.target_kcal} onSave={(v) => save({ target_kcal: v })} />
          </div>
          <label className="check">
            <input type="checkbox" checked={m.show_calories} onChange={(e) => save({ show_calories: e.target.checked })} />
            Show calories on Today
          </label>
        </>
      )}

      {m.avoids.length > 0 && (
        <p className="small">Avoids: {m.avoids.map((a) => (a.swap_note ? `${a.tag} (swap: ${a.swap_note})` : a.tag)).join(' · ')}</p>
      )}
      {(m.kind === 'child' || m.safe_foods.length > 0) && (
        <>
          <div className="label">Safe foods</div>
          <div className="chips">
            {m.safe_foods.slice(0, SHOW).map((f) => <span key={f} className="chip peach">{f}</span>)}
            <button type="button" className="chip pickchip addchip" onClick={() => setSafeOpen(true)}>
              {m.safe_foods.length > SHOW ? `+${m.safe_foods.length - SHOW} more · Edit` : m.safe_foods.length ? 'Edit' : '+ Add safe foods'}
            </button>
          </div>
          {safeOpen && (
            <Modal title={`${m.name}'s safe foods`} onClose={() => setSafeOpen(false)}>
              <p className="small">Foods {m.name} reliably eats. The planner checks these when it builds {m.name}'s plate.</p>
              <ChipList label="Safe foods" items={m.safe_foods} placeholder="e.g. grilled cheese" onSave={(safe_foods) => save({ safe_foods })} />
            </Modal>
          )}
        </>
      )}
      {(m.kind === 'child' || m.fallbacks.length > 0) && (
        <>
          <div className="label">Fallbacks</div>
          <p className="fallline">
            {m.fallbacks.length ? m.fallbacks.slice(0, 3).join(' → ') + (m.fallbacks.length > 3 ? ` → +${m.fallbacks.length - 3} more` : '') : 'None yet.'}
            {' '}<button type="button" className="chip pickchip addchip" onClick={() => setFallOpen(true)}>Edit</button>
          </p>
          {fallOpen && (
            <Modal title={`${m.name}'s fallbacks`} onClose={() => setFallOpen(false)}>
              <p className="small">Backup plates if dinner flops, offered in this order. Use ↑ to move one earlier.</p>
              <ChipList label="Fallbacks, in order" ordered items={m.fallbacks} placeholder="e.g. PB&J" onSave={(fallbacks) => save({ fallbacks })} />
            </Modal>
          )}
        </>
      )}
      {m.kind === 'child' && <a href="#school-lunch" className="pill linkpill">School lunch menu ›</a>}
    </article>
  );
}

const SHOW = 5; // safe foods shown on the card before "+N more"

/** Chips you can remove with × and add to by typing. `ordered` shows them as a numbered "try this, then this" list. */
function ChipList({ label, items, placeholder, ordered, onSave }: {
  label: string; items: string[]; placeholder: string; ordered?: boolean; onSave: (next: string[]) => void;
}) {
  const [text, setText] = useState('');
  const id = `add-${label.replace(/\W+/g, '-').toLowerCase()}`;
  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || items.some((x) => x.toLowerCase() === t.toLowerCase())) { setText(''); return; }
    onSave([...items, t]); setText('');
  };
  const move = (i: number, by: number) => { const n = [...items]; [n[i], n[i + by]] = [n[i + by], n[i]]; onSave(n); };
  return (
    <>
      <div className="label">{label}</div>
      <ul className={`chips editchips${ordered ? ' ordered' : ''}`}>
        {items.map((f, i) => (
          <li key={f} className="chip peach">
            {ordered && <span className="rank">{i + 1}</span>}
            {f}
            {ordered && i > 0 && <button type="button" className="chipx" onClick={() => move(i, -1)} aria-label={`Move ${f} earlier`}>↑</button>}
            <button type="button" className="chipx" onClick={() => onSave(items.filter((x) => x !== f))} aria-label={`Remove ${f}`}>×</button>
          </li>
        ))}
        {items.length === 0 && <li className="small">None yet.</li>}
      </ul>
      <form className="addrow chipadd" onSubmit={add}>
        <label className="sr" htmlFor={id}>Add to {label.toLowerCase()}</label>
        <input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} maxLength={60} />
        <button type="submit" className="pill" disabled={!text.trim()}>Add</button>
      </form>
    </>
  );
}

export default function Family({ household, onSaved }: { household: Household; onSaved: () => void }) {
  return (
    <section>
      <div className="eyebrow">Who's eating</div>
      <h1>Family &amp; goals</h1>
      <div className="members">
        {household.members.map((m) => <MemberCard key={m.id} m={m} onSaved={onSaved} />)}
      </div>
      <a href="#nutrition" className="card linkcard">Nutrition data <span className="small">USDA matches and package weights ›</span></a>
    </section>
  );
}
