import { config } from '../config';
import { supabase } from '../lib/supabase';
import type { AnalysisResponse } from '../types';

async function token() {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) throw new Error('Not signed in');
  if (session.expires_at && session.expires_at * 1000 < Date.now() + 30_000) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.data.session?.access_token) {
      return refreshed.data.session.access_token;
    }
  }
  return session.access_token;
}
export async function analyze(uri: string, stripType: string): Promise<AnalysisResponse> {
  const fd = new FormData();
  fd.append('image', { uri, name: 'capture.jpg', type: 'image/jpeg' } as unknown as Blob);
  fd.append('strip_type', stripType);
  const r = await fetch(`${config.pipelineUrl}/analyze`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}` }, body: fd });
  if (!r.ok) throw new Error(`Analysis service error ${r.status}`);
  return r.json();
}
export async function buildReport(payload: object) {
  const r = await fetch(`${config.pipelineUrl}/report`, { method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!r.ok) throw new Error(`Report service error ${r.status}`);
  return { bytes: new Uint8Array(await r.arrayBuffer()), sha256: r.headers.get('X-Report-SHA256')!, signedAt: r.headers.get('X-Signed-At')!,
    signature: r.headers.get('X-Signature')!, bindingHash: r.headers.get('X-Binding-Hash')! };
}
