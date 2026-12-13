import React, { createContext, useContext, useRef, useState } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { supabase } from './lib/supabase';
import { audit, uploadEvidence } from './services/sessions';
import type { AnalysisResponse, EnvMatch } from './types';

export type ViewRef = React.RefObject<React.ComponentRef<typeof View> | null>;
export interface Hashed { path: string; sha256: string; kind: string; step: string; ts: string }
interface Flow {
  session: { id: string; strip_type: string } | null; setSession: (s: Flow['session']) => void;
  captureUri: string | null; setCaptureUri: (u: string | null) => void; captureTime: Date | null; setCaptureTime: (d: Date | null) => void;
  analysis: AnalysisResponse | null; setAnalysis: (a: AnalysisResponse | null) => void;
  env: EnvMatch | null; setEnv: (e: EnvMatch | null) => void;
  evidence: Hashed[]; addEvidence: (h: Hashed) => void;
  shot: (viewRef: ViewRef, step: string) => Promise<void>;
  reset: () => void;
}
const Ctx = createContext<Flow>(null as unknown as Flow);
export const useFlow = () => useContext(Ctx);

export function FlowProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Flow['session']>(null);
  const [captureUri, setCaptureUri] = useState<string | null>(null);
  const [captureTime, setCaptureTime] = useState<Date | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [env, setEnv] = useState<EnvMatch | null>(null);
  const [evidence, setEvidence] = useState<Hashed[]>([]);
  const sessionRef = useRef(session); sessionRef.current = session;
  const addEvidence = (h: Hashed) => setEvidence((p) => [...p, h]);
  /** Evidence screenshot of what the operator saw at this step: stored unmodified + hashed + audited. */
  const shot = async (viewRef: ViewRef, step: string) => {
    const s = sessionRef.current; if (!s || !viewRef.current) return;
    const { data } = await supabase.auth.getUser(); if (!data.user) return;
    const uri = await captureRef(viewRef as Parameters<typeof captureRef>[0], { format: 'png', result: 'tmpfile' });
    const up = await uploadEvidence(data.user.id, s.id, 'screenshot', step, uri, 'png');
    addEvidence({ ...up, kind: 'screenshot', step, ts: new Date().toISOString() });
    await audit(s.id, 'capture', { step, sha256: up.sha256 });
  };
  const reset = () => { setSession(null); setCaptureUri(null); setCaptureTime(null); setAnalysis(null); setEnv(null); setEvidence([]); };
  return <Ctx.Provider value={{ session, setSession, captureUri, setCaptureUri, captureTime, setCaptureTime, analysis, setAnalysis, env, setEnv, evidence, addEvidence, shot, reset }}>{children}</Ctx.Provider>;
}
