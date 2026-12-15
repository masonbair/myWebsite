import { BatteryCharging, BatteryEmpty, BatteryFull, BatteryHigh, BatteryLow, BatteryMedium } from "@phosphor-icons/react/dist/ssr";
import type { PhoneBattery } from "@/lib/battery";

const LEVELS = [BatteryEmpty, BatteryLow, BatteryMedium, BatteryHigh, BatteryFull];

/** A battery filled to the phone's level, or with a bolt while it charges. */
export function BatteryIcon({ battery, size }: { battery: Pick<PhoneBattery, "level" | "charging">; size: number }) {
  const Icon = battery.charging ? BatteryCharging : LEVELS[Math.min(4, Math.floor(battery.level / 20))];
  return <Icon size={size} weight="bold" aria-hidden />;
}
