import { useState } from 'react';
import { GOALS, type Goal, type Household, type Member, type MemberPatch } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../icons';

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
      {m.safe_foods.length > 0 && (
        <>
          <div className="label">Safe foods</div>
          <div className="chips">{m.safe_foods.map((f) => <span key={f} className="chip peach">{f}</span>)}</div>
        </>
      )}
      {m.fallbacks.length > 0 && <p className="small">Fallbacks: {m.fallbacks.join(' → ')}</p>}
      {m.kind === 'child' && <a href="#school-lunch" className="pill linkpill">School lunch menu ›</a>}
    </article>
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
