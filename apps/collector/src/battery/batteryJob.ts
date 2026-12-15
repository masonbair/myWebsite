import * as Battery from 'expo-battery';
import { TABLE, type BatteryRow } from '../../../../shared/collector-contract';
import { signedIn, supabase } from '../lib/supabase';

/** The battery as a whole percent and a charging flag; null when the phone can't tell (it reports -1). */
export async function readBattery(): Promise<BatteryRow | null> {
  const [level, state] = await Promise.all([Battery.getBatteryLevelAsync(), Battery.getBatteryStateAsync()]);
  if (level < 0 || level > 1) return null;
  const charging = state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
  return { level: Math.round(level * 100), charging };
}

/** Sends the battery for the place tile; true once saved, false when signed out, unknown or refused. */
export async function sendBattery(): Promise<boolean> {
  if (!(await signedIn())) return false;
  const row = await readBattery();
  if (!row) return false;
  const { error } = await supabase.from(TABLE.battery).insert(row);
  return !error;
}
