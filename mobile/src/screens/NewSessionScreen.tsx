import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { Btn, Card, Chip, H, Input, Screen, T } from '../components/ui';
import { createSession, audit } from '../services/sessions';
import { useLiveReadings } from '../hooks/useLiveReadings';
import { useFlow } from '../flow';

export default function NewSessionScreen({ navigation }: any) {
  const [types, setTypes] = useState<{ id: string; label: string; analysis_supported: boolean }[]>([]);
  const [sel, setSel] = useState<string | null>(null); const [lot, setLot] = useState(''); const [item, setItem] = useState('');
  const { latest, stale } = useLiveReadings(); const flow = useFlow();
  useEffect(() => { supabase.from('strip_types').select('*').then(({ data }) => setTypes(data ?? [])); }, []);
  const start = async () => {
    if (!sel) return;
    try {
      const s = await createSession(sel, lot.trim() || null, item.trim() || null);
      flow.setSession({ id: s.id, strip_type: s.strip_type }); await audit(s.id, 'capture', { step: 'session_created' });
      navigation.navigate('Camera');
    } catch (e: any) { Alert.alert('Could not create session', e.message); }
  };
  return (<Screen><ScrollView keyboardShouldPersistTaps="handled">
    <H>New test session</H>
    <Card><T muted>Strip type</T>{types.map((t) => (
      <Btn key={t.id} tone={sel === t.id ? 'primary' : 'ghost'} label={t.label + (t.analysis_supported ? '' : ' (analysis not yet enabled)')} onPress={() => setSel(t.id)} />))}</Card>
    <Input label="Strip lot number" value={lot} onChangeText={setLot} />
    <Input label="Item tested" value={item} onChangeText={setItem} />
    <Card><T muted>Current environment</T>
      <T>{latest ? `${latest.temperatureC ?? '—'} °C · ${latest.humidityPct ?? '—'} %RH · ${latest.lux ?? '—'} lux (${latest.luxSource ?? '?'})` : 'No reading'}</T>
      {stale && <Chip label="STALE: environment will be marked incomplete" tone="warn" />}
      {latest?.luxSource === 'SIM' && <Chip label="Light is simulated" tone="bad" />}</Card>
    <Btn label="Open camera" disabled={!sel} onPress={start} />
  </ScrollView></Screen>);
}
