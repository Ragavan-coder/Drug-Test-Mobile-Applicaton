import React from 'react';
import { ScrollView } from 'react-native';
import { Btn, Card, Disclaimer, H, Screen, T } from '../components/ui';
import { useFlow } from '../flow';

export default function ResultScreen({ navigation }: any) {
  const { analysis: a, env, session, evidence } = useFlow();
  return (<Screen><ScrollView>
    <H>Result</H>
    <Card><T>Session {session?.id}</T><T>Status: {a?.status}</T><T>Value: {a?.result?.value != null ? String(a.result.value) : 'unavailable'}</T>
      <T muted>Environment record: {env?.status ?? 'missing'} · Evidence files: {evidence.length}</T></Card>
    <Disclaimer />
    <Btn label="Create evidence report" onPress={() => navigation.navigate('Report')} />
    <Btn tone="ghost" label="Home" onPress={() => navigation.popToTop()} />
  </ScrollView></Screen>);
}
