import { useCallback, useEffect, useState } from 'react';
import { APPEARANCE_KEY, applyAppearance, parseAppearance, readAppearance, type Appearance } from './appearance';

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance);
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => applyAppearance(appearance, system.matches);
    apply(); system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [appearance]);
  useEffect(() => {
    const receive = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === APPEARANCE_KEY || event.key === null)) {
        setAppearance(readAppearance()); setSaveError('');
      }
    };
    window.addEventListener('storage', receive);
    return () => window.removeEventListener('storage', receive);
  }, []);
  const update = useCallback((next: Appearance) => {
    const validated = parseAppearance(next);
    applyAppearance(validated); setAppearance(validated);
    try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(validated)); setSaveError(''); }
    catch { setSaveError('本次调整已生效，但无法保存；重新打开后会恢复之前的设置。'); }
  }, []);
  return { appearance, update, saveError };
}
