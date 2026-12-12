import type { Member } from '../../shared/types';

export function Initials({ ids, members }: { ids: number[]; members: Member[] }) {
  return (
    <span className="initials">
      {ids.map((id) => {
        const m = members.find((x) => x.id === id);
        return m ? <span key={id} className="dot" style={{ background: m.color }} title={m.name} aria-label={m.name}>{m.name[0]}</span> : null;
      })}
    </span>
  );
}
