import { supabase } from '../lib/supabase';
import { config } from '../config';
import type { Reading, LuxSource, EnvMatch } from '../types';

// ASSUMPTION TO VERIFY against database/schema.sql in your repo (the inspection report lists tables but not
// column names). If your column names differ, change ONLY this block.
export const READINGS = { table: 'readings', device: 'device_id', time: 'recorded_at', temp: 'temperature_c',
  hum: 'humidity_pct', lux: 'lux', luxSource: 'lux_source' } as const;

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const toReading = (r: Row): Reading => ({
  time: new Date(String(r[READINGS.time])), temperatureC: num(r[READINGS.temp]), humidityPct: num(r[READINGS.hum]),
  lux: num(r[READINGS.lux]),
  luxSource: (['REAL', 'SIM', 'HOLD'].includes(String(r[READINGS.luxSource])) ? r[READINGS.luxSource] : null) as LuxSource | null,
});

export async function fetchRecent(limit = 120): Promise<Reading[]> {
  const { data, error } = await supabase.from(READINGS.table).select('*').eq(READINGS.device, config.deviceId)
    .order(READINGS.time, { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []).map(toReading).reverse();
}

let channelSeq = 0;

export function subscribe(onRow: (r: Reading) => void, onStatus: (s: string) => void) {
  // Use a unique channel topic per subscriber so concurrent screens and Fast Refresh never reuse a subscribed channel.
  const topic = `readings-${config.deviceId}-${Date.now()}-${++channelSeq}`;
  const ch = supabase.channel(topic)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: READINGS.table,
      filter: `${READINGS.device}=eq.${config.deviceId}` }, (p) => onRow(toReading(p.new as Row)))
    .subscribe((s) => onStatus(s));
  return () => { void supabase.removeChannel(ch); };
}

/** Nearest reading to the capture time. Never fabricates: no reading => status 'missing'. */
export function matchEnv(captureTime: Date, readings: Reading[], maxS = config.syncWindowS): EnvMatch {
  if (!readings.length) return { status: 'missing', reading: null, deltaS: null, warnings: ['No sensor reading available: environmental record incomplete'] };
  let best = readings[0]!; let bd = Infinity;
  for (const r of readings) { const d = Math.abs(r.time.getTime() - captureTime.getTime()) / 1000; if (d < bd) { bd = d; best = r; } }
  const warnings: string[] = []; const status = bd <= maxS ? 'fresh' : 'stale';
  if (status === 'stale') warnings.push(`Nearest reading is ${bd.toFixed(1)} s from capture (limit ${maxS} s)`);
  if (best.luxSource === 'SIM') warnings.push('Light is SIMULATED: not a measurement');
  if (best.luxSource === 'HOLD') warnings.push('Light is HELD (not live)');
  return { status, reading: best, deltaS: Math.round(bd * 1000) / 1000, warnings };
}
