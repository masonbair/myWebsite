import * as Battery from 'expo-battery';
import { signedIn, supabase } from '../../lib/supabase';
import { readBattery, sendBattery } from '../batteryJob';

jest.mock('expo-battery', () => ({
  getBatteryLevelAsync: jest.fn(),
  getBatteryStateAsync: jest.fn(),
  BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
}));
const mockInsert = jest.fn();
jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(() => ({ insert: mockInsert })) }, signedIn: jest.fn() }));

const level = Battery.getBatteryLevelAsync as jest.Mock;
const state = Battery.getBatteryStateAsync as jest.Mock;

beforeEach(() => {
  level.mockReset().mockResolvedValue(0.826);
  state.mockReset().mockResolvedValue(Battery.BatteryState.UNPLUGGED);
  mockInsert.mockReset().mockResolvedValue({ error: null });
  (signedIn as jest.Mock).mockReset().mockResolvedValue(true);
});

describe('readBattery', () => {
  it('rounds to a whole percent and counts full as charging', async () => {
    expect(await readBattery()).toEqual({ level: 83, charging: false });
    state.mockResolvedValue(Battery.BatteryState.FULL);
    expect(await readBattery()).toEqual({ level: 83, charging: true });
  });

  it('is null when the phone reports -1', async () => {
    level.mockResolvedValue(-1);
    expect(await readBattery()).toBeNull();
  });
});

describe('sendBattery', () => {
  it('inserts only the level and charging flag into now_battery', async () => {
    expect(await sendBattery()).toBe(true);
    expect(supabase.from).toHaveBeenCalledWith('now_battery');
    expect(mockInsert).toHaveBeenCalledWith({ level: 83, charging: false });
  });

  it('sends nothing when signed out, and reports a refused insert', async () => {
    (signedIn as jest.Mock).mockResolvedValue(false);
    expect(await sendBattery()).toBe(false);
    expect(mockInsert).not.toHaveBeenCalled();
    (signedIn as jest.Mock).mockResolvedValue(true);
    mockInsert.mockResolvedValue({ error: { message: 'denied' } });
    expect(await sendBattery()).toBe(false);
  });
});
