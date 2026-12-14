import type { Member } from '../../shared/types';

/** J · C · L avatars: whose meals you're looking at. The signed-in person comes first. */
export function PersonSwitch({ members, value, onChange, meId }: { members: Member[]; value: number; onChange: (id: number) => void; meId: number }) {
  const ordered = [...members].sort((a, b) => Number(b.id === meId) - Number(a.id === meId));
  return (
    <div className="personswitch" role="group" aria-label="Whose meals">
      {ordered.map((m) => (
        <button key={m.id} type="button" className={`avatar${m.id === value ? ' on' : ''}`} aria-pressed={m.id === value}
          style={{ ['--c' as string]: m.color }} title={m.name} onClick={() => onChange(m.id)}>
          <span className="dot big" style={{ background: m.color }} aria-hidden="true">{m.name[0]}</span>
          <span className="avname">{m.id === meId ? 'You' : m.name}</span>
        </button>
      ))}
    </div>
  );
}
