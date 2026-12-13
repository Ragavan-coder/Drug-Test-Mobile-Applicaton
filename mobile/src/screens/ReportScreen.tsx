import React, { useState } from 'react';
import { Alert, ScrollView, Switch, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Location from 'expo-location';
import * as Sharing from 'expo-sharing';
import * as Device from 'expo-device';
import { supabase } from '../lib/supabase';
import { Btn, Card, Chip, Disclaimer, H, Input, Screen, T } from '../components/ui';
import { SignaturePad } from '../components/SignaturePad';
import { useFlow } from '../flow';
import { audit, createLocation, saveEvidenceMeta, signedUrl, uploadEvidence } from '../services/sessions';
import { buildReport } from '../services/pipeline';
import { sha256Bytes, sha256Text } from '../lib/hash';
import { config } from '../config';

export default function ReportScreen() {
  const flow = useFlow();
  const [f, setF] = useState({ purpose: '', case_ref: '', requester: '', basis: '', site: '', address: '' });
  const [useGps, setUseGps] = useState(false); const [declared, setDeclared] = useState(false);
  const [sigUri, setSigUri] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const generate = async () => {
    const { session, analysis: a, env, evidence } = flow; if (!session || !sigUri) return;
    setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser(); const user = u.user!; const operator = String(user.user_metadata?.full_name || user.email);
      // GPS only with explicit switch AND OS permission. Missing stays missing (null), never guessed.
      let gps: { lat: number; lon: number; acc: number | null } | null = null; let perm: 'granted' | 'denied' | 'not_requested' = 'not_requested';
      if (useGps) {
        const p = await Location.requestForegroundPermissionsAsync(); perm = p.granted ? 'granted' : 'denied';
        if (p.granted) { const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }); gps = { lat: l.coords.latitude, lon: l.coords.longitude, acc: l.coords.accuracy ?? null }; }
      }
      const loc = f.site.trim() ? await createLocation(f.site.trim(), f.address.trim() || null) : null;
      const why = { purpose: f.purpose, case_ref: f.case_ref, requester: f.requester, basis: f.basis };
      await saveEvidenceMeta(session.id, { operator, gps, gpsPermission: perm, locationId: loc?.id, why });
      const sig = await uploadEvidence(user.id, session.id, 'screenshot', 'operator_signature', sigUri, 'png');
      const signedAt = new Date().toISOString();
      const { data: se } = await supabase.from('session_evidence').select('server_time').eq('session_id', session.id).single();

      const annex = []; const hashes = [];
      for (const e of evidence) {
        const dl = await FileSystem.downloadAsync(await signedUrl(e.path), `${FileSystem.cacheDirectory}annex-${e.sha256}.png`);
        const b64 = e.kind === 'original' ? null : await FileSystem.readAsStringAsync(dl.uri, { encoding: FileSystem.EncodingType.Base64 }); // original stays in storage; thumbnail not re-encoded
        annex.push({ label: `${e.kind}:${e.step}`, timestamp: e.ts, sha256: e.sha256, png_b64: b64 });
        hashes.push({ name: e.path.split('/').pop(), kind: e.kind, sha256: e.sha256 });
      }
      hashes.push({ name: 'operator_signature.png', kind: 'signature', sha256: sig.sha256 });
      const manifest = await sha256Text(JSON.stringify({ session: session.id, hashes: [...hashes].sort((x, y) => x.sha256.localeCompare(y.sha256)), result: a?.result ?? null, why }));
      const sigB64 = await FileSystem.readAsStringAsync(sigUri, { encoding: FileSystem.EncodingType.Base64 });
      const r = env?.reading;
      const payload = {
        session_id: session.id, manifest_sha256: manifest, operator, server_time_utc: se?.server_time ?? null, device_id: config.deviceId,
        phone_model: Device.modelName, app_version: config.appVersion,
        location: { location_id: f.site || null, lat: gps?.lat ?? null, lon: gps?.lon ?? null, accuracy_m: gps?.acc ?? null, address: f.address || null, address_source: f.address ? 'typed' : null },
        why, what: { item: null, strip_type: session.strip_type, lot: null },
        environment: r ? { temperature_c: r.temperatureC, humidity_pct: r.humidityPct, lux: r.lux, lux_source: r.luxSource, delta_s: env?.deltaS } : {},
        result: a?.result ?? { status: a?.status }, features: a?.features ?? {}, quality: a?.quality ?? {},
        how: { app_version: config.appVersion, pipeline_version: a?.pipeline_version, chart_id: (a?.result?.metadata as any)?.chart_id, method: a?.result?.method,
          sync_window_s: config.syncWindowS, steps_run: a?.steps_run ?? [] },
        warnings: [...(a?.warnings ?? []), ...(env?.warnings ?? [])], annex_images: annex, hashes,
        operator_signature: { png_b64: sigB64, signed_at: signedAt },
      };
      const rep = await buildReport(payload);
      if ((await sha256Bytes(rep.bytes)) !== rep.sha256) throw new Error('Report hash mismatch in transit. Not saved.');
      const path = `${user.id}/${session.id}/report-${rep.sha256.slice(0, 12)}.pdf`;
      const up = await supabase.storage.from('evidence').upload(path, rep.bytes, { contentType: 'application/pdf', upsert: false }); if (up.error) throw up.error;
      const ins = await supabase.from('report_signatures').insert({ session_id: session.id, report_sha256: rep.sha256, report_path: path, signer_label: operator,
        signed_at: rep.signedAt, server_signature: rep.signature, operator_binding_hash: rep.bindingHash, operator_signature_path: sig.path }); if (ins.error) throw ins.error;
      await supabase.from('test_sessions').update({ status: 'reported' }).eq('id', session.id);
      await audit(session.id, 'sign', { report_sha256: rep.sha256 }); await audit(session.id, 'export', { path });
      const local = `${FileSystem.cacheDirectory}report-${session.id}.pdf`;
      await FileSystem.writeAsStringAsync(local, btoa(String.fromCharCode(...rep.bytes)), { encoding: FileSystem.EncodingType.Base64 });
      setDone(local); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(local, { mimeType: 'application/pdf' });
    } catch (e: any) { Alert.alert('Report failed', e.message ?? String(e)); } finally { setBusy(false); }
  };
  const ready = f.purpose && f.case_ref && f.basis && declared && sigUri;
  return (<Screen><ScrollView keyboardShouldPersistTaps="handled">
    <H>Evidence report</H><Disclaimer />
    <Card><T muted>WHY</T>
      <Input label="Purpose of test" value={f.purpose} onChangeText={set('purpose')} />
      <Input label="Case / reference number" value={f.case_ref} onChangeText={set('case_ref')} />
      <Input label="Requested by" value={f.requester} onChangeText={set('requester')} />
      <Input label="Legal / operational basis" value={f.basis} onChangeText={set('basis')} multiline /></Card>
    <Card><T muted>WHERE</T>
      <Input label="Location ID (site label, e.g. lab, checkpoint)" value={f.site} onChangeText={set('site')} />
      <Input label="Address (optional, typed)" value={f.address} onChangeText={set('address')} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T>Record GPS for this test</T><Switch value={useGps} onValueChange={setUseGps} accessibilityLabel="Record GPS" /></View>
      <T muted>Off by default. If off or denied, GPS is recorded as MISSING.</T></Card>
    <Card><T muted>Operator declaration</T>
      <T>I confirm this is a true record of the test I performed.</T>
      <Btn tone={declared ? 'primary' : 'ghost'} label={declared ? 'Declared ✓' : 'I declare'} onPress={() => setDeclared(!declared)} />
      {sigUri ? <Chip label="Signature captured" tone="ok" /> : <SignaturePad onDone={setSigUri} />}</Card>
    <Btn label={busy ? 'Generating and signing…' : 'Generate signed report'} disabled={!ready || busy} onPress={generate} />
    {done && <Chip label="Report signed and saved" tone="ok" />}
  </ScrollView></Screen>);
}
