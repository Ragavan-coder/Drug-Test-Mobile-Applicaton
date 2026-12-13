export type LuxSource = 'REAL' | 'SIM' | 'HOLD';
export interface Reading { time: Date; temperatureC: number | null; humidityPct: number | null; lux: number | null; luxSource: LuxSource | null; }
export type SyncStatus = 'fresh' | 'stale' | 'missing';
export interface EnvMatch { status: SyncStatus; reading: Reading | null; deltaS: number | null; warnings: string[]; }
export interface AnalysisResponse {
  status: 'ok' | 'unavailable' | 'quality_failed'; stage?: string; warnings: string[]; steps_run?: string[];
  quality?: { passed: boolean; checks: { name: string; score: number; passed: boolean; threshold: string; reason: string | null }[]; thresholds_status: string };
  features?: Record<string, { hex: string; rgb_mean: number[]; hsv_mean: number[]; lab_mean: number[]; rgb_std: number[] }>;
  result?: { status: string; value: string | number | null; uncertainty: unknown; model_version: string; method: string; metadata: Record<string, unknown> };
  roi_boxes_px?: Record<string, number[]>; roi_crops_png_b64?: Record<string, string>; pipeline_version: string; upload_sha256?: string;
}
