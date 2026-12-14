import { useEffect, useState } from 'react';
import type { Household, Macros, Member, MealSlot, NutritionRow, PersonalMeal, Slot, TodayData } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../icons';
import { LogPicker, type Picked } from '../components/LogPicker';
import { Modal } from '../components/Modal';
import { PersonSwitch } from '../components/PersonSwitch';
import { SlotEditor, slotTitle } from '../components/SlotEditor';
import { fmtDate, localToday, shiftWeek } from '../week';
import { useWide } from '../useWide';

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

type DayProps = {
  household: Household; member: Member;
  person: TodayData['people'][number]; name: string; color?: string; date: string; heading: boolean;
  meals: PersonalMeal[]; foods: NutritionRow[]; missing: number; onChanged: () => void; onError: (m: string) => void;
};

/** One person's day: their numbers, meals, Change/Undo and extras. */
function PersonDay({ household, member, person, name, color, date, heading, meals, foods, missing, onChanged, onError }: DayProps) {
  const [slotOpen, setSlotOpen] = useState<Slot | null>(null);
  const [open, setOpen] = useState<string | null>(null); // which meal's Change panel is open, or 'extra'
  useEffect(() => setOpen(null), [date]);
  const logIt = async (action: 'swap' | 'skip' | 'extra', p: Picked | { slot: MealSlot }) => {
    setOpen(null);
    try { await api.log({ member_id: person.member_id, date, action, ...p }); onChanged(); }
    catch { onError('Could not save that'); }
  };
  const undo = async (id: number) => { try { await api.undoLog(id); onChanged(); } catch { onError('Could not undo'); } };
  return (
    <div className="personday">
      {heading && <h2 className="personhead"><span className="dot big" style={{ background: color }} aria-hidden="true">{name[0]}</span>{name}</h2>}
      {person.track_numbers && !(person.targets.protein || person.targets.fiber || person.targets.kcal) ? (
        <div className="card totals">
          <span><strong>{person.totals.protein} g</strong> protein</span>
          <span><strong>{person.totals.fiber} g</strong> fiber</span>
          {person.show_calories && <span><strong>{person.totals.kcal}</strong> kcal</span>}
          <a href="#family" className="small">Set targets ›</a>
        </div>
      ) : person.track_numbers ? (
        <div className="card bars">
          <Bar label="Protein" value={person.totals.protein} target={person.targets.protein} unit=" g" />
          <Bar label="Fiber" value={person.totals.fiber} target={person.targets.fiber} unit=" g" />
          {person.show_calories && <Bar label="Calories" value={person.totals.kcal} target={person.targets.kcal} unit="" />}
          {!heading && <p className="small">From the plan: what's on the menu, not what was eaten. Numbers from USDA FoodData Central.</p>}
        </div>
      ) : (
        <div className="card muted">No numbers for {name}: just good food and a bite of something new.</div>
      )}
      {!heading && missing > 0 && (
        <p className="small notice">{missing} ingredient{missing > 1 ? 's have' : ' has'} no nutrition data yet, so totals are low. <a href="#nutrition">Fill them in ›</a></p>
      )}
      <div className="list">
        {person.meals.map((m, i) => (
          <div key={i} className={`card meal-today k-${m.kind}`}>
            <div className="slotname">{SLOT[m.slot]}</div>
            <div className="grow">
              <strong>{m.name}</strong>
              {m.note && <span className="small">{m.note}</span>}
              {m.counted && person.track_numbers && !(m.missing.length && !m.macros.kcal && !m.macros.protein) && <span className="small macros">{line(m.macros, person.show_calories)}</span>}
              {m.missing.length > 0 && person.track_numbers && <span className="small" title={m.missing.join(', ')}>Not counted yet: {m.missing.length > 2 ? `${m.missing.length} foods` : m.missing.join(', ')}</span>}
              {open === `m${i}` && (
                <div className="changepanel">
                  <button type="button" className="pill" onClick={() => logIt('skip', { slot: m.slot })}>Skipped it</button>
                  <p className="small">Or had something else:</p>
                  <LogPicker meals={meals} ingredients={foods} slot={m.slot} chooseSlot={false} submitLabel="Swap it in"
                    onSubmit={(p) => logIt('swap', p)} onCancel={() => setOpen(null)} />
                </div>
              )}
            </div>
            {m.slot !== 'dinner' ? (
              <button type="button" className="pill" onClick={() => setSlotOpen(m.slot as Slot)} aria-label={`Change ${name}'s ${SLOT[m.slot].toLowerCase()}`}>Change</button>
            ) : m.log_id ? (
              <button type="button" className="pill" onClick={() => undo(m.log_id!)} aria-label={`Undo: ${m.name}`}>Undo</button>
            ) : open !== `m${i}` && (
              <button type="button" className="pill" onClick={() => setOpen(`m${i}`)} aria-label={`Change ${name}'s ${SLOT[m.slot].toLowerCase()}`}>Change</button>
            )}
          </div>
        ))}
        {(['breakfast', 'lunch', 'snack'] as Slot[]).filter((sl) => !person.meals.some((m) => m.slot === sl)).map((sl) => (
          <button key={sl} type="button" className="addslot" onClick={() => setSlotOpen(sl)}>+ Add {SLOT[sl].toLowerCase()}</button>
        ))}
        {open === 'extra' ? (
          <div className="card">
            <h2>Add an extra</h2>
            <LogPicker meals={meals} ingredients={foods} slot="snack" chooseSlot submitLabel="Add it"
              onSubmit={(p) => logIt('extra', p)} onCancel={() => setOpen(null)} />
          </div>
        ) : (
          <button type="button" className="addextra" onClick={() => setOpen('extra')}>+ Add an extra{heading ? ` for ${name}` : ''}</button>
        )}
        {person.meals.length === 0 && <div className="card dashed muted">Nothing planned for this day yet.</div>}
      </div>
      {slotOpen && (
        <Modal title={slotTitle(member, date, slotOpen)} onClose={() => setSlotOpen(null)} wide>
          <SlotEditor household={household} member={member} date={date} slot={slotOpen}
            current={person.meals.filter((m) => m.slot === slotOpen)} onChanged={onChanged} onClose={() => setSlotOpen(null)} />
        </Modal>
      )}
    </div>
  );
}

export default function Today({ household, meId, date: start }: { household: Household; meId: number; date?: string }) {
  const wide = useWide();
  const [date, setDateState] = useState(start ?? localToday());
  // Keep the address in step so Back and a refresh land on the same day
  const setDate = (d: string) => { setDateState(d); history.replaceState(null, '', `#day-${d}`); };
  useEffect(() => { if (start) setDateState(start); }, [start]);
  const [who, setWho] = useState(String(household.members.some((m) => m.id === meId) ? meId : household.members[0]?.id));
  const [data, setData] = useState<TodayData | null>(null);
  const [error, setError] = useState('');
  const [meals, setMeals] = useState<PersonalMeal[]>([]);
  const [foods, setFoods] = useState<NutritionRow[]>([]);
  const load = () => api.today(date).then(setData).catch(() => setError('Could not load today'));
  useEffect(() => { setData(null); load(); }, [date]);
  useEffect(() => {
    api.personal(date).then((p) => setMeals(p.meals)).catch(() => {});
    api.nutrition().then(setFoods).catch(() => {});
  }, []);

  // Phone: one person at a time. Desktop: everyone side by side.
  const shown = [...household.members].sort((a, b) => Number(b.id === meId) - Number(a.id === meId)).filter((m) => wide || String(m.id) === who);
  return (
    <section className={wide ? 'widepage' : 'narrow'}>
      <a href="#plan" className="back">‹ Week</a>
      <div className="weekbar">
        <button className="iconbtn" aria-label="Previous day" onClick={() => setDate(shiftWeek(date, -1))}><Icon name="left" /></button>
        <div>
          <div className="eyebrow">{fmtDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}</div>
          <h1>{date === localToday() ? 'Today' : fmtDate(date, { weekday: 'long' })}</h1>
        </div>
        <button className="iconbtn" aria-label="Next day" onClick={() => setDate(shiftWeek(date, 1))}><Icon name="right" /></button>
      </div>
      {!wide && <PersonSwitch members={household.members} value={Number(who)} onChange={(id) => setWho(String(id))} meId={meId} />}
      {error && <p className="error" role="alert">{error}</p>}
      {wide && data && data.missing_data > 0 && (
        <p className="small notice">Numbers come from the plan, not what was eaten (USDA FoodData Central). {data.missing_data} ingredient{data.missing_data > 1 ? 's have' : ' has'} no nutrition data yet, so totals are low. <a href="#nutrition">Fill them in ›</a></p>
      )}
      {!data ? (!error && <p className="muted">Loading…</p>) : (
        <div className={wide ? 'daycols' : ''}>
          {shown.map((m) => {
            const person = data.people.find((p) => p.member_id === m.id);
            if (!person) return null;
            return (
              <PersonDay key={m.id} household={household} member={m} person={person} name={m.name} color={m.color} date={date} heading={wide}
                meals={meals.filter((x) => x.member_id === m.id)} foods={foods} missing={data.missing_data}
                onChanged={load} onError={setError} />
            );
          })}
        </div>
      )}
    </section>
  );
}
