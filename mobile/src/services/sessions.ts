import * as Device from 'expo-device';
import { supabase } from '../lib/supabase';
import { config } from '../config';
import { readFileBytes, sha256Bytes } from '../lib/hash';
import type { EnvMatch } from '../types';

export async function createSession(stripType: string, lot: string | null, item: string | null) {
  const { data, error } = await supabase.from('test_sessions')
    .insert({ strip_type: stripType, device_id: config.deviceId, lot_number: lot, item_description: item }).select().single();
  if (error) throw error; return data;
}
export async function audit(sessionId: string, event: string, detail: object = {}) {
  const { error } = await supabase.from('evidence_audit').insert({ session_id: sessionId, event, detail });
  if (error) console.warn('audit failed', error.message);
}
/** Stores bytes UNMODIFIED in the private bucket and records SHA-256. Never overwrites (upsert=false). */
export async function uploadEvidence(userId: string, sessionId: string, kind: 'original' | 'roi' | 'screenshot', step: string, uri: string, ext = 'jpg') {
  const bytes = await readFileBytes(uri); const sha = await sha256Bytes(bytes);
  const path = `${userId}/${sessionId}/${kind}-${step}-${Date.now()}.${ext}`;
  const up = await supabase.storage.from('evidence').upload(path, bytes, { contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.from('test_images').insert({ session_id: sessionId, kind, step, storage_path: path, sha256: sha, captured_at_device: new Date().toISOString() });
  if (error) throw error;
  return { path, sha256: sha };
}
export async function saveEnv(sessionId: string, m: EnvMatch, captureTime: Date) {
  const r = m.reading;
  const { error } = await supabase.from('session_env_context').upsert({ session_id: sessionId, sync_status: m.status,
    reading_time: r?.time.toISOString() ?? null, capture_time: captureTime.toISOString(), delta_s: m.deltaS,
    temperature_c: r?.temperatureC ?? null, humidity_pct: r?.humidityPct ?? null, lux: r?.lux ?? null, lux_source: r?.luxSource ?? null,
    max_interval_s: config.syncWindowS, warnings: m.warnings });
  if (error) throw error;
}
export async function saveEvidenceMeta(sessionId: string, o: { operator: string; gps?: { lat: number; lon: number; acc: number | null } | null;
  gpsPermission: 'granted' | 'denied' | 'not_requested'; locationId?: string | null; why: Record<string, string> }) {
  const { error } = await supabase.from('session_evidence').upsert({ session_id: sessionId, operator_name: o.operator,
    gps_lat: o.gps?.lat ?? null, gps_lon: o.gps?.lon ?? null, gps_accuracy_m: o.gps?.acc ?? null, gps_permission: o.gpsPermission,
    location_id: o.locationId ?? null, phone_model: Device.modelName ?? null, app_version: config.appVersion, why: o.why });
  if (error) throw error;
}
export async function createLocation(label: string, address: string | null) {
  const { data, error } = await supabase.from('locations').insert({ label, address, address_source: address ? 'typed' : null }).select().single();
  if (error) throw error; return data;
}
export async function listSessions() {
  const { data, error } = await supabase.from('test_sessions').select('*, analysis_results(status, result, model_version)').order('server_created_at', { ascending: false }).limit(100);
  if (error) throw error; return data ?? [];
}
export const signedUrl = async (path: string, ttl = 300) => {
  const { data, error } = await supabase.storage.from('evidence').createSignedUrl(path, ttl);
  if (error) throw error; return data.signedUrl;
};
