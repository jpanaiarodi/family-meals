import { useEffect, useState } from 'react';
import type { Household, Macros, TodayData } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../icons';
import { Segmented } from '../components/Segmented';
import { fmtDate, localToday, shiftWeek } from '../week';

const SLOT = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' } as const;

function Bar({ label, value, target, unit }: { label: string; value: number; target: number | null; unit: string }) {
  const pct = target ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <div className="bar">
      <div className="barhead"><span>{label}</span><strong>{value}{unit}{target ? ` / ${target}${unit}` : ''}</strong></div>
      {target ? <div className="track" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemax={target}><span style={{ width: `${pct}%` }} /></div>
        : <a href="#family" className="small">Set a {label.toLowerCase()} target</a>}
    </div>
  );
}

const line = (m: Macros, kcal: boolean) => [`${m.protein} g protein`, `${m.fiber} g fiber`, kcal ? `${m.kcal} kcal` : ''].filter(Boolean).join(' · ');

export default function Today({ household, meId }: { household: Household; meId: number }) {
  const [date, setDate] = useState(localToday);
  const [who, setWho] = useState(String(household.members.some((m) => m.id === meId) ? meId : household.members[0]?.id));
  const [data, setData] = useState<TodayData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { setData(null); api.today(date).then(setData).catch(() => setError('Could not load today')); }, [date]);

  const person = data?.people.find((p) => String(p.member_id) === who);
  const member = household.members.find((m) => String(m.id) === who);
  return (
    <section className="narrow">
      <div className="weekbar">
        <button className="iconbtn" aria-label="Previous day" onClick={() => setDate(shiftWeek(date, -1))}><Icon name="left" /></button>
        <div>
          <div className="eyebrow">{fmtDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}</div>
          <h1>{date === localToday() ? 'Today' : fmtDate(date, { weekday: 'long' })}</h1>
        </div>
        <button className="iconbtn" aria-label="Next day" onClick={() => setDate(shiftWeek(date, 1))}><Icon name="right" /></button>
      </div>
      <Segmented label="Family member" value={who} onChange={setWho} options={household.members.map((m) => ({ id: String(m.id), label: m.name }))} />
      {error && <p className="error" role="alert">{error}</p>}
      {!data || !person ? (!error && <p className="muted">Loading…</p>) : (
        <>
          {person.track_numbers ? (
            <div className="card bars">
              <Bar label="Protein" value={person.totals.protein} target={person.targets.protein} unit=" g" />
              <Bar label="Fiber" value={person.totals.fiber} target={person.targets.fiber} unit=" g" />
              {person.show_calories && <Bar label="Calories" value={person.totals.kcal} target={person.targets.kcal} unit="" />}
              <p className="small">From the plan: what's on the menu, not what was eaten. Numbers from USDA FoodData Central.</p>
            </div>
          ) : (
            <div className="card muted">No numbers for {member?.name}: just good food and a bite of something new.</div>
          )}
          {data.missing_data > 0 && (
            <p className="small notice">{data.missing_data} ingredient{data.missing_data > 1 ? 's have' : ' has'} no nutrition data yet, so totals are low. <a href="#nutrition">Fill them in ›</a></p>
          )}
          <div className="list">
            {person.meals.map((m, i) => (
              <div key={i} className="card meal-today">
                <div className="slotname">{SLOT[m.slot]}</div>
                <div className="grow">
                  <strong>{m.name}</strong>
                  {m.note && <span className="small">{m.note}</span>}
                  {m.counted && person.track_numbers && !(m.missing.length && !m.macros.kcal && !m.macros.protein) && <span className="small macros">{line(m.macros, person.show_calories)}</span>}
                  {m.missing.length > 0 && person.track_numbers && <span className="small">Not counted yet: {m.missing.join(', ')}</span>}
                </div>
              </div>
            ))}
            {person.meals.length === 0 && <div className="card dashed muted">Nothing planned for this day yet.</div>}
          </div>
        </>
      )}
    </section>
  );
}
