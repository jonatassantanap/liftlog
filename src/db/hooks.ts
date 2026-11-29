import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db, defaultSettings } from './db';
import type { Settings } from './types';

const DEFAULTS = defaultSettings();

/** Live settings, always fully populated with defaults. */
export function useSettings(): Settings {
  const s = useLiveQuery(() => db.settings.get('app'), []);
  return useMemo(() => ({ ...DEFAULTS, ...s, id: 'app' as const }), [s]);
}
