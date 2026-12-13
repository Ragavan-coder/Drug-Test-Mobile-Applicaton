import React from 'react';
import { ScrollView } from 'react-native';
import { Card, Chip, H, Screen, Sparkline, T } from '../components/ui';
import { useLiveReadings } from '../hooks/useLiveReadings';
import { C } from '../theme';
import type { LuxSource } from '../types';

const fmt = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '—' : v.toFixed(d));
const srcTone = (s: LuxSource | null) => (s === 'REAL' ? 'ok' : s === null ? 'warn' : 'bad') as 'ok' | 'warn' | 'bad';

export default function LiveScreen() {
  const { rows, latest, ageS, stale, conn, error, stats } = useLiveReadings();
  const Metric = ({ title, unit, val, st, series, color, badge }: any) => (
    <Card><T muted>{title}</T>
      <T style={{ fontSize: 34, fontWeight: '800', color: stale ? C.muted : C.text }}>{stale && val !== '—' ? `(stale) ${val}` : val} <T muted>{unit}</T></T>
      {badge}
      <T muted>{st ? `min ${fmt(st.min)}  max ${fmt(st.max)}  avg ${fmt(st.avg)}` : 'no data'}</T>
      <Sparkline values={series} color={color} /></Card>);
  return (<Screen><ScrollView>
    <H>Live environment</H>
    <Card>
      <Chip label={conn === 'live' ? 'REALTIME CONNECTED' : conn === 'connecting' ? 'CONNECTING' : 'DISCONNECTED'} tone={conn === 'live' ? 'ok' : 'bad'} />
      <T muted>{latest ? `Last update ${latest.time.toLocaleString()} (${ageS?.toFixed(0)} s ago)` : 'Waiting for first reading'}</T>
      {stale && <T style={{ color: C.warn, fontWeight: '700' }}>Data is stale. Values shown are not current. Check that the bridge is running.</T>}
      {error && <T style={{ color: C.bad }}>{error}</T>}
    </Card>
    <Metric title="Temperature" unit="°C" val={fmt(latest?.temperatureC)} st={stats.temp} series={rows.map((r) => r.temperatureC).filter((v): v is number => v !== null)} color={C.primary} />
    <Metric title="Humidity" unit="%RH" val={fmt(latest?.humidityPct, 0)} st={stats.hum} series={rows.map((r) => r.humidityPct).filter((v): v is number => v !== null)} color={C.secondary} />
    <Metric title="Light" unit="lux" val={fmt(latest?.lux, 0)} st={stats.lux} series={rows.map((r) => r.lux).filter((v): v is number => v !== null)} color={C.warn}
      badge={<Chip label={latest?.luxSource === 'SIM' ? 'SIM — simulated, not a measurement' : latest?.luxSource === 'HOLD' ? 'HOLD — not live' : latest?.luxSource === 'REAL' ? 'REAL' : 'SOURCE UNKNOWN'} tone={srcTone(latest?.luxSource ?? null)} />} />
  </ScrollView></Screen>);
}
