import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '../lib/supabase';
import { Btn, Card, Chip, Disclaimer, H, Screen, T } from '../components/ui';
import { useFlow } from '../flow';
import { analyze } from '../services/pipeline';
import { matchEnv } from '../services/readings';
import { useLiveReadings } from '../hooks/useLiveReadings';
import { audit, saveEnv, uploadEvidence } from '../services/sessions';
import { C } from '../theme';

const STEPS = ['environment', 'quality', 'roi', 'colour', 'result'] as const;

export default function AnalysisScreen({ navigation }: any) {
  const flow = useFlow(); const { readingsRef } = useLiveReadings();
  const [busy, setBusy] = useState(true); const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState(0); const [roiUri, setRoiUri] = useState<string | null>(null);
  const root = useRef<React.ComponentRef<typeof View>>(null);

  const run = async () => {
    setBusy(true); setErr(null);
    try {
      const { session, captureUri, captureTime } = flow; if (!session || !captureUri || !captureTime) throw new Error('No capture');
      const { data: u } = await supabase.auth.getUser(); if (!u.user) throw new Error('Not signed in');
      const env = matchEnv(captureTime, readingsRef.current); flow.setEnv(env); await saveEnv(session.id, env, captureTime);
      const orig = await uploadEvidence(u.user.id, session.id, 'original', 'capture', captureUri, 'jpg');
      flow.addEvidence({ ...orig, kind: 'original', step: 'capture', ts: new Date().toISOString() });
      const a = await analyze(captureUri, session.strip_type); flow.setAnalysis(a);
      const crop = a.roi_crops_png_b64 && Object.values(a.roi_crops_png_b64)[0];
      if (crop) {
        const f = `${FileSystem.cacheDirectory}roi-${session.id}.png`;
        await FileSystem.writeAsStringAsync(f, crop, { encoding: FileSystem.EncodingType.Base64 }); setRoiUri(f);
        const r = await uploadEvidence(u.user.id, session.id, 'roi', 'roi', f, 'png');
        flow.addEvidence({ ...r, kind: 'roi', step: 'roi', ts: new Date().toISOString() });
      }
      const { error } = await supabase.from('analysis_results').insert({ session_id: session.id, status: a.status,
        model_version: a.result?.model_version ?? null, result: a.result ?? { status: a.status, warnings: a.warnings },
        quality: a.quality ?? null, features: a.features ?? null, pipeline_version: a.pipeline_version });
      if (error) throw error;
      await audit(session.id, 'analysis', { status: a.status, pipeline_version: a.pipeline_version });
    } catch (e: any) { setErr(e.message ?? String(e)); } finally { setBusy(false); }
  };
  useEffect(() => { run(); }, []);
  // Evidence screenshot of what the operator saw at each step.
  useEffect(() => { if (!busy && !err) { const t = setTimeout(() => flow.shot(root, STEPS[step]!).catch(() => {}), 400); return () => clearTimeout(t); } }, [step, busy, err]);

  const a = flow.analysis, env = flow.env;
  if (busy) return <Screen><ActivityIndicator color={C.primary} size="large" /><T muted style={{ textAlign: 'center' }}>Syncing sensors and analysing image…</T></Screen>;
  if (err) return <Screen><H>Something failed</H><T style={{ color: C.bad }}>{err}</T><Btn label="Retry" onPress={run} /><Btn tone="ghost" label="Back to camera" onPress={() => navigation.navigate('Camera')} /></Screen>;
  const failed = a?.status === 'quality_failed';
  const next = () => (failed ? navigation.navigate('Camera') : step < STEPS.length - 1 ? setStep(step + 1) : navigation.navigate('Result'));
  return (<Screen><View ref={root} collapsable={false} style={{ flex: 1, backgroundColor: C.bg }}><ScrollView>
    <H>{['Environment check', 'Image quality', 'ROI preview', 'Colour analysis', 'Analysis result'][step]}</H>
    {step === 0 && env && <Card>
      <Chip label={env.status.toUpperCase()} tone={env.status === 'fresh' ? 'ok' : 'warn'} />
      <T>{env.reading ? `${env.reading.temperatureC ?? '—'} °C · ${env.reading.humidityPct ?? '—'} %RH · ${env.reading.lux ?? '—'} lux (${env.reading.luxSource ?? '?'})` : 'No environmental data: record marked incomplete'}</T>
      <T muted>{env.deltaS !== null ? `Δt to capture: ${env.deltaS}s` : ''}</T>
      {env.warnings.map((w) => <T key={w} style={{ color: C.warn }}>{w}</T>)}
      {env.reading?.luxSource === 'SIM' && <T style={{ color: C.bad, fontWeight: '700' }}>light: SIMULATED</T>}
      {env.status !== 'fresh' && <Btn tone="ghost" label="Retry capture" onPress={() => navigation.navigate('Camera')} />}</Card>}
    {step === 1 && a?.quality && <Card>
      {a.quality.checks.map((c) => <View key={c.name} style={{ marginBottom: 6 }}><Chip label={`${c.name}: ${c.score} ${c.passed ? 'PASS' : 'FAIL'}`} tone={c.passed ? 'ok' : 'bad'} />{c.reason && <T style={{ color: C.bad }}>{c.reason}</T>}</View>)}
      <T muted>Thresholds: {a.quality.thresholds_status}</T>
      {failed && <T style={{ color: C.bad, fontWeight: '700' }}>Quality failed. Take a new image.</T>}</Card>}
    {step === 2 && <Card>{flow.captureUri && <Image source={{ uri: flow.captureUri }} style={{ height: 200, borderRadius: 8 }} resizeMode="contain" />}
      {roiUri ? <Image source={{ uri: roiUri }} style={{ height: 100, marginTop: 8 }} resizeMode="contain" /> : <T muted>No ROI extracted</T>}</Card>}
    {step === 3 && Object.entries(a?.features ?? {}).map(([n, f]) => <Card key={n}><T muted>{n}</T>
      <View style={{ height: 40, borderRadius: 8, backgroundColor: f.hex, borderWidth: 1, borderColor: C.border }} accessibilityLabel={`Extracted colour ${f.hex}`} />
      <T>HEX {f.hex}</T><T>RGB {f.rgb_mean.map((v) => v.toFixed(0)).join(', ')}</T><T>HSV {f.hsv_mean[0]?.toFixed(0)}°, {f.hsv_mean[1]?.toFixed(0)}%, {f.hsv_mean[2]?.toFixed(0)}%</T><T>CIELAB {f.lab_mean.map((v) => v.toFixed(1)).join(', ')}</T></Card>)}
    {step === 4 && <Card>
      <Chip label={a?.status === 'ok' ? 'RESULT' : 'ANALYSIS UNAVAILABLE'} tone={a?.status === 'ok' ? 'info' : 'warn'} />
      {a?.status === 'ok' ? <><T style={{ fontSize: 28, fontWeight: '800' }}>{String(a.result?.value)}</T>
        <T muted>ΔE2000 to reference: {String(a.result?.metadata?.delta_e)} · {a.result?.method}</T>
        <T muted>Confidence: not provided (no calibrated method)</T><T muted>Model: {a.result?.model_version}</T></>
        : <T>{a?.warnings.join(' ') || 'No validated calibration for this strip type.'}</T>}</Card>}
    <Disclaimer />
    <Btn label={failed ? 'Retake image' : step < STEPS.length - 1 ? 'Next' : 'Continue'} onPress={next} />
  </ScrollView></View></Screen>);
}
