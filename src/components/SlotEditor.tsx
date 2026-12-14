import { useEffect, useState } from 'react';
import type { Household, Member, MealSlot, NutritionRow, PantryItem, PersonalMeal, PlanDay, Slot, TodayMeal } from '../../shared/types';
import { api, ApiError } from '../api';
import { loadNutrition, macrosFor } from '../macros';
import { LogPicker, type Picked } from './LogPicker';
import { PersonalForm } from './Editors';
import { fmtDate } from '../week';

const LABEL: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack' };

/**
 * Change one person's breakfast, lunch or snack on one day: pick another of their meals,
 * skip it, add something, or make a new meal right here. Changes are for that day only.
 */
export function SlotEditor({ household, member, date, slot, current, onChanged, onClose }: {
  household: Household; member: Member; date: string; slot: Slot; current: TodayMeal[];
  onChanged: () => void; onClose: () => void;
}) {
  const [meals, setMeals] = useState<PersonalMeal[] | null>(null);
  const [foods, setFoods] = useState<Map<number, NutritionRow>>(new Map());
  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [stage, setStage] = useState<'main' | 'other' | 'extra' | 'new'>('main');
  const [all, setAll] = useState(false);
  const [err, setErr] = useState('');
  const [cooked, setCooked] = useState<PlanDay[]>([]); // dinners earlier this week, for leftovers
  useEffect(() => {
    if (slot === 'lunch') api.plan(date).then((p) => setCooked(p.days.filter((d) => d.kind === 'cook' && d.date < date).reverse())).catch(() => {});
    api.personal(date).then((p) => setMeals(p.meals.filter((m) => m.member_id === member.id))).catch(() => setErr('Could not load meals'));
    loadNutrition().then(setFoods);
    api.pantry().then(setPantry).catch(() => {});
  }, [member.id, date]);

  const log = async (action: 'swap' | 'skip' | 'extra', p: Partial<Picked> = {}) => {
    try { await api.log({ member_id: member.id, date, slot: slot as MealSlot, action, ...p }); onChanged(); onClose(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save that'); }
  };
  const undo = async (id: number) => { try { await api.undoLog(id); onChanged(); } catch { setErr('Could not undo'); } };

  const main = current.find((m) => m.kind !== 'extra');
  const numbers = (m: PersonalMeal) => {
    if (!member.track_numbers || !m.ingredients.length) return null;
    const { macros: x } = macrosFor(m.ingredients, foods);
    return x.protein || x.kcal ? `${x.protein} g protein${member.show_calories ? ` · ${x.kcal} kcal` : ''}` : null;
  };
  const choices = (meals ?? []).filter((m) => all || m.slot === slot);
  const day = fmtDate(date, { weekday: 'long' });

  if (stage === 'new') return (
    <PersonalForm member={member} slot={slot} foods={pantry} onFoodAdded={(f) => setPantry((x) => [...x, f])}
      onCancel={() => setStage('main')} onSaved={(id) => log('swap', { personal_meal_id: id })} />
  );
  if (stage === 'other' || stage === 'extra') return (
    <div>
      <button type="button" className="back linkbtn" onClick={() => setStage('main')}>‹ Back</button>
      <p className="small">{stage === 'extra' ? `Something on top of ${LABEL[slot].toLowerCase()}, ${day}.` : `Instead of ${main?.name ?? LABEL[slot].toLowerCase()}, ${day} only.`}</p>
      <LogPicker meals={meals ?? []} ingredients={[...foods.values()]} slot={slot} chooseSlot={false}
        submitLabel={stage === 'extra' ? 'Add it' : 'Use this'} onCancel={() => setStage('main')}
        onSubmit={(p) => log(stage === 'extra' ? 'extra' : 'swap', p)} />
    </div>
  );
  return (
    <div className="sloteditor">
      {current.length > 0 && (
        <ul className="nowlist">
          {current.map((m, i) => (
            <li key={i}>
              <span className="grow"><strong className={m.kind === 'skip' ? 'skipped' : ''}>{m.name}</strong>
                <span className="small">{m.kind === 'planned' ? 'Planned' : m.kind === 'skip' ? 'Skipped' : m.note}</span></span>
              {m.log_id && <button type="button" className="pill" onClick={() => undo(m.log_id!)}>{m.kind === 'extra' ? 'Remove' : 'Undo'}</button>}
            </li>
          ))}
        </ul>
      )}
      {cooked.length > 0 && (
        <>
          <div className="label">Leftovers</div>
          <ul className="picklist leftpick">
            {cooked.map((d) => {
              const lastNight = (Date.parse(date) - Date.parse(d.date)) / 864e5 === 1;
              const on = main?.name === `Leftovers: ${d.title}`;
              return (
                <li key={d.date}>
                  <button type="button" className={`pickrow${on ? ' current' : ''}`} disabled={on} onClick={() => log('swap', { leftover_of: d.id ?? undefined })}>
                    <span className="pr-name">♻️ {d.title}</span>
                    <span className="pr-sub">{on ? 'Now' : lastNight ? 'Last night' : fmtDate(d.date, { weekday: 'long' })}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="small">That dinner gets cooked a little bigger to cover it.</p>
        </>
      )}
      <div className="label">{all ? `${member.name}'s meals` : `${member.name}'s ${LABEL[slot].toLowerCase()}s`}</div>
      {!meals ? <p className="muted">Loading…</p> : (
        <ul className="pickgrid">
          {choices.map((m) => {
            const on = main?.name === m.name && main.kind !== 'skip';
            return (
              <li key={m.id}>
                <button type="button" className={`pickbtn${on ? ' current' : ''}`} disabled={on} onClick={() => log('swap', { personal_meal_id: m.id })}>
                  <strong>{m.name}</strong>
                  <span className="small">{[on && 'On the plan', m.usual && !on && 'The usual', numbers(m)].filter(Boolean).join(' · ') || ' '}</span>
                </button>
              </li>
            );
          })}
          {choices.length === 0 && <li className="muted small">No {LABEL[slot].toLowerCase()}s yet for {member.name}.</li>}
        </ul>
      )}
      <div className="row actions wrap">
        <button type="button" className="pill on" onClick={() => setStage('new')}>+ New {LABEL[slot].toLowerCase()}</button>
        <button type="button" className="pill" onClick={() => setStage('other')}>Something else</button>
        <button type="button" className="pill" onClick={() => setStage('extra')}>+ Add extra</button>
        {main && main.kind !== 'skip' && <button type="button" className="pill" onClick={() => log('skip')}>Skip it</button>}
        <button type="button" className="linkbtn" onClick={() => setAll(!all)}>{all ? `Only ${LABEL[slot].toLowerCase()}s` : 'Show all their meals'}</button>
      </div>
      <p className="small">Changes are for {day} only. To change what's usual, edit the meal in the Meal Bank.</p>
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
}

/** Title for the pop-up: "Jaime · Wednesday breakfast" */
export const slotTitle = (member: Member, date: string, slot: Slot) => `${member.name} · ${fmtDate(date, { weekday: 'long' })} ${LABEL[slot].toLowerCase()}`;
