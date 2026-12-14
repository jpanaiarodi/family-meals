import { useState } from 'react';
import type { MealSlot, NutritionRow, PersonalMeal } from '../../shared/types';
import { Segmented } from './Segmented';

export type Picked = { personal_meal_id?: number; leftover_of?: number; ingredient_id?: number; qty?: number; unit?: string; note?: string; slot: MealSlot };

const SLOTS: { id: MealSlot; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' }, { id: 'lunch', label: 'Lunch' }, { id: 'snack', label: 'Snack' }, { id: 'dinner', label: 'Dinner' },
];

/** Pick what was eaten: one of their meals, an amount of an ingredient, or just type it (not counted). */
export function LogPicker({ meals, ingredients, slot, chooseSlot, submitLabel, onSubmit, onCancel }: {
  meals: PersonalMeal[]; ingredients: NutritionRow[]; slot: MealSlot; chooseSlot: boolean;
  submitLabel: string; onSubmit: (p: Picked) => void; onCancel: () => void;
}) {
  const [mode, setMode] = useState<'meal' | 'food' | 'text'>('meal');
  const [s, setS] = useState<MealSlot>(slot);
  const [mealId, setMealId] = useState('');
  const [q, setQ] = useState('');
  const [ingId, setIngId] = useState<number | null>(null);
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState('');
  const [text, setText] = useState('');
  const ing = ingredients.find((i) => i.id === ingId);
  const units = ing ? [...new Set([...Object.keys(ing.unit_grams), 'g', 'oz'])] : [];
  const matches = q.trim() ? ingredients.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : [];

  const ready = mode === 'meal' ? !!mealId : mode === 'food' ? !!(ing && Number(qty) > 0 && unit) : !!text.trim();
  const submit = () => {
    if (!ready) return;
    if (mode === 'meal') onSubmit({ slot: s, personal_meal_id: Number(mealId) });
    else if (mode === 'food') onSubmit({ slot: s, ingredient_id: ingId!, qty: Number(qty), unit });
    else onSubmit({ slot: s, note: text.trim() });
  };

  return (
    <div className="picker">
      {chooseSlot && (
        <label className="field">Which meal
          <select value={s} onChange={(e) => setS(e.target.value as MealSlot)}>{SLOTS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        </label>
      )}
      <Segmented label="What was it" value={mode} onChange={setMode}
        options={[{ id: 'meal', label: 'Their meals' }, { id: 'food', label: 'A food' }, { id: 'text', label: 'Type it' }] as const} />
      {mode === 'meal' && (
        <label className="field">Meal
          <select value={mealId} onChange={(e) => setMealId(e.target.value)}>
            <option value="">Choose…</option>
            {meals.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
      )}
      {mode === 'food' && (
        <>
          {!ing ? (
            <>
              <label className="field">Food<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. apple" /></label>
              <div className="chips tight">{matches.map((m) => <button type="button" key={m.id} className="chip pickchip" onClick={() => { setIngId(m.id); setUnit(Object.keys(m.unit_grams)[0] ?? 'g'); }}>{m.name}</button>)}</div>
            </>
          ) : (
            <div className="row">
              <strong className="grow">{ing.name}</strong>
              <button type="button" className="pill" onClick={() => setIngId(null)}>Change</button>
            </div>
          )}
          {ing && (
            <div className="row">
              <label className="field small-field">Amount<input type="number" inputMode="decimal" min={0} step="any" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
              <label className="field small-field">Unit<select value={unit} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u} value={u}>{u}</option>)}</select></label>
            </div>
          )}
        </>
      )}
      {mode === 'text' && (
        <label className="field">What was it?<input value={text} maxLength={80} onChange={(e) => setText(e.target.value)} placeholder="e.g. Pizza at the party" />
          <span className="small">Typed items show up, but aren't counted.</span></label>
      )}
      <div className="row actions">
        <button type="button" className="pill on" disabled={!ready} onClick={submit}>{submitLabel}</button>
        <button type="button" className="pill" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
