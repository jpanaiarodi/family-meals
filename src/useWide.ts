import { useEffect, useState } from 'react';

/** True on a desktop-size window (≥ 1100 px): screens switch to side-by-side layouts. */
const query = '(min-width: 1100px)';
export function useWide(): boolean {
  const [wide, setWide] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}
