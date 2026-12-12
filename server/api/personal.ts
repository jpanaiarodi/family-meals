import { json, type Data, type Env } from '../env';
import type { PersonalMeal, PersonalWeek } from '../../shared/types';
import { weekDates } from '../week';

type Row = Omit<PersonalMeal, 'usual' | 'shop' | 'tags' | 'picked'> & { usual: number; shop: number; tags: string; picked: number };

// GET /api/personal?week= → everyone's breakfast/lunch/snack meals, with this week's picks
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const week_of = weekDates(new URL(request.url).searchParams.get('week'))[0];
  const { results } = await env.DB.prepare(
    `SELECT pm.id, pm.member_id, pm.slot, pm.name, pm.note, pm.usual, pm.days, pm.tags, pm.shop,
            EXISTS (SELECT 1 FROM personal_picks pp WHERE pp.personal_meal_id = pm.id AND pp.week_of = ?) AS picked
       FROM personal_meals pm JOIN members m ON m.id = pm.member_id
      WHERE m.household_id = ?
      ORDER BY pm.member_id, CASE pm.slot WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 ELSE 2 END, pm.usual DESC, pm.id`,
  ).bind(week_of, data.user.household_id).all<Row>();
  const meals: PersonalMeal[] = results.map((m) => ({
    ...m, usual: !!m.usual, shop: !!m.shop, picked: !!m.picked, tags: JSON.parse(m.tags || '[]'),
  }));
  const out: PersonalWeek = { week_of, meals };
  return json(out);
};
