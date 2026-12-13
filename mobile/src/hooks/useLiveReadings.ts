import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchRecent, subscribe } from '../services/readings';
import { config } from '../config';
import type { Reading } from '../types';

export type Conn = 'connecting' | 'live' | 'disconnected';
export function useLiveReadings(staleAfterS = config.staleAfterS) {
  const [rows, setRows] = useState<Reading[]>([]);
  const [conn, setConn] = useState<Conn>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const rowsRef = useRef<Reading[]>([]);
  rowsRef.current = rows;

  useEffect(() => {
    let active = true;
    fetchRecent()
      .then((data) => { if (active) setRows(data); })
      .catch((e) => { if (active) setError(String(e.message ?? e)); });
    const off = subscribe(
      (r) => { if (active) setRows((p) => [...p.slice(-239), r]); },
      (s) => {
        if (active) {
          setConn(s === 'SUBSCRIBED' ? 'live' : s === 'CONNECTING' || s === 'JOINING' ? 'connecting' : 'disconnected');
        }
      }
    );
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { active = false; off(); clearInterval(t); };
  }, []);

  const latest = rows[rows.length - 1] ?? null;
  const ageS = latest ? Math.max(0, (now - latest.time.getTime()) / 1000) : null;
  const stale = ageS === null || ageS > staleAfterS || conn !== 'live';
  const stats = useMemo(() => {
    const f = (sel: (r: Reading) => number | null) => {
      const v = rows.map(sel).filter((x): x is number => x !== null);
      return v.length ? { min: Math.min(...v), max: Math.max(...v), avg: v.reduce((a, b) => a + b, 0) / v.length } : null;
    };
    return { temp: f((r) => r.temperatureC), hum: f((r) => r.humidityPct), lux: f((r) => r.lux) };
  }, [rows]);
  return { rows, latest, ageS, stale, conn, error, stats, readingsRef: rowsRef };
}
