import React from 'react';
import { ScrollView } from 'react-native';
import { Btn, Card, Chip, H, Screen, T } from '../components/ui';
import { useLiveReadings } from '../hooks/useLiveReadings';
import { useFlow } from '../flow';

export default function DashboardScreen({ navigation }: any) {
  const { latest, stale, conn } = useLiveReadings(); const flow = useFlow();
  return (<Screen><ScrollView>
    <H>CHROMAVERDICT</H>
    <Card><T muted>Sensor unit</T>
      <Chip label={conn === 'live' && !stale ? 'LIVE' : stale ? 'STALE / OFFLINE' : 'CONNECTING'} tone={conn === 'live' && !stale ? 'ok' : 'warn'} />
      <T muted>{latest ? `Last reading ${latest.time.toLocaleTimeString()}` : 'No readings yet'}</T>
      <Btn tone="ghost" label="Open live environment" onPress={() => navigation.navigate('Live')} /></Card>
    <Btn label="New test session" onPress={() => { flow.reset(); navigation.navigate('NewSession'); }} />
    <Btn tone="ghost" label="History" onPress={() => navigation.navigate('History')} />
    <Btn tone="ghost" label="Settings and device" onPress={() => navigation.navigate('Settings')} />
  </ScrollView></Screen>);
}
