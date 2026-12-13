import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Card, Chip, Screen, T } from '../components/ui';
import { listSessions } from '../services/sessions';

export default function HistoryScreen() {
  const [rows, setRows] = useState<any[]>([]); const [loading, setLoading] = useState(false); const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => { setLoading(true); try { setRows(await listSessions()); setErr(null); } catch (e: any) { setErr(e.message); } setLoading(false); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (<Screen>{err && <T style={{ color: '#FF5252' }}>{err}</T>}
    <FlatList data={rows} keyExtractor={(r) => r.id} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      ListEmptyComponent={<T muted>No sessions yet.</T>}
      renderItem={({ item }) => { const ar = item.analysis_results?.[0]; return (
        <Card><T>{new Date(item.server_created_at).toLocaleString()}</T><T muted>{item.strip_type} · lot {item.lot_number ?? 'MISSING'}</T>
          <Chip label={item.status.toUpperCase()} tone={item.status === 'reported' ? 'ok' : 'info'} />
          <T muted>Result: {ar?.status === 'ok' ? String(ar.result?.value) : ar ? 'unavailable' : 'none'}</T><T muted>ID {item.id}</T></Card>); }} />
  </Screen>);
}
