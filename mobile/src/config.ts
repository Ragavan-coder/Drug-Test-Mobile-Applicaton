const need = (k: string): string => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing env ${k}. Copy .env.example to .env and fill it in.`);
  return v;
};
export const config = {
  supabaseUrl: need('EXPO_PUBLIC_SUPABASE_URL'),
  supabaseKey: need('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  deviceId: process.env.EXPO_PUBLIC_DEVICE_ID ?? 'chromaverdict-esp32-01',
  pipelineUrl: need('EXPO_PUBLIC_PIPELINE_URL'),
  verifyUrl: need('EXPO_PUBLIC_VERIFY_URL'),
  staleAfterS: Number(process.env.EXPO_PUBLIC_STALE_AFTER_S ?? 30),
  syncWindowS: Number(process.env.EXPO_PUBLIC_SYNC_WINDOW_S ?? 10),
  appVersion: '0.1.0',
};
