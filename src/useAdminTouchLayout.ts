import { useEffect, useState } from 'react';

// Same responsive boundary as the touch admin stylesheet; desktop keeps its table layout.
export const adminTouchQuery = '(max-width: 1100px), (max-width: 1400px) and (hover: none) and (pointer: coarse)';
export function useAdminTouchLayout() {
  const [touch, setTouch] = useState(() => window.matchMedia(adminTouchQuery).matches);
  useEffect(() => {
    const media = window.matchMedia(adminTouchQuery);
    const sync = () => setTouch(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return touch;
}
