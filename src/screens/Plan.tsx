import { useEffect, useState } from 'react';
import type { Household, WeekPlan } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../icons';

const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
const shift = (iso: string, days: number) => {
  const d = day(iso); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
};
// Opening week, from the phone's own clock: on Saturday jump to next week,
// the one Sunday prep is for.
function openingWeek(): string {
  const d = new Date();
  if (d.getDay() === 6) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => day(iso).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });

export default function Plan({ household }: { household: Household }) {
  const [week, setWeek] = useState<string>(openingWeek);
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api.plan(week).then(setPlan).catch(() => setError('Could not load this week'));
  }, [week]);

  const member = (id: number) => household.members.find((m) => m.id === id);
  const cooks = plan?.days.filter((d) => d.kind === 'cook').length ?? 0;
  const lefts = plan?.days.filter((d) => d.kind === 'leftover').length ?? 0;

  return (
    <section>
      <div className="weekbar">
        <button className="iconbtn" aria-label="Previous week" onClick={() => plan && setWeek(shift(plan.week_of, -7))}><Icon name="left" /></button>
        <div>
          <div className="eyebrow">{plan ? `Week of ${fmt(plan.week_of, { month: 'short', day: 'numeric' })}` : ' '}</div>
          <h1>This week's dinners</h1>
        </div>
        <button className="iconbtn" aria-label="Next week" onClick={() => plan && setWeek(shift(plan.week_of, 7))}><Icon name="right" /></button>
      </div>

      {error && <p className="error">{error}</p>}
      {plan && (
        <>
          <div className="chips">
            <span className="chip green">{cooks} cook nights</span>
            <span className="chip orange">{lefts} leftover nights</span>
            <span className="chip">Prep day: Sunday</span>
          </div>
          <ol className="week">
            {plan.days.map((d) => (
              <li key={d.date} className={`daycard ${d.kind}`}>
                <div className="date">
                  <span>{fmt(d.date, { weekday: 'short' }).toUpperCase()}</span>
                  <strong>{fmt(d.date, { day: 'numeric' })}</strong>
                </div>
                <div className="body">
                  <div className="title">
                    {d.kind === 'empty' ? <span className="muted">Nothing planned</span>
                      : d.kind === 'leftover' ? `Leftovers: ${d.title}` : d.title}
                  </div>
                  {d.kind === 'cook' && d.minutes != null && <div className="sub">{d.minutes} min · {d.core_meal}</div>}
                  {d.plates.length > 0 && (
                    <ul className="plates">
                      {d.plates.map((p) => {
                        const m = member(p.member_id);
                        return (
                          <li key={p.member_id}>
                            <span className="dot" style={{ background: m?.color }}>{m?.name[0]}</span>
                            {p.note}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
                {d.cook_twice && <span className="chip green small">Cook 2×</span>}
                {d.kind === 'leftover' && <span className="chip orange small">Leftovers</span>}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
