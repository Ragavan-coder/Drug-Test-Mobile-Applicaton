import React from 'react';
import { Pressable, Text, View, StyleSheet, ViewStyle, TextInput, TextInputProps } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { C, S } from '../theme';

export const Card = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) =>
  <View style={[st.card, style]}>{children}</View>;
export const H = ({ children }: { children: React.ReactNode }) => <Text accessibilityRole="header" style={st.h}>{children}</Text>;
export const T = ({ children, muted, style }: { children: React.ReactNode; muted?: boolean; style?: object }) =>
  <Text style={[{ color: muted ? C.muted : C.text, fontSize: 15 }, style]}>{children}</Text>;
export const Btn = ({ label, onPress, disabled, tone = 'primary' }: { label: string; onPress: () => void; disabled?: boolean; tone?: 'primary' | 'ghost' | 'danger' }) =>
  <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={[st.btn, tone === 'ghost' && st.ghost, tone === 'danger' && { backgroundColor: C.bad }, disabled && { opacity: 0.4 }]}>
    <Text style={{ color: tone === 'primary' ? '#001A1F' : C.text, fontWeight: '700', fontSize: 16 }}>{label}</Text>
  </Pressable>;
export const Chip = ({ label, tone }: { label: string; tone: 'ok' | 'warn' | 'bad' | 'info' }) => {
  const col = { ok: C.ok, warn: C.warn, bad: C.bad, info: C.primary }[tone];
  return <View accessibilityLabel={`status ${label}`} style={[st.chip, { borderColor: col }]}><Text style={{ color: col, fontWeight: '700', fontSize: 12 }}>{label}</Text></View>;
};
export const Input = (p: TextInputProps & { label: string }) => (
  <View style={{ marginBottom: 12 }}>
    <Text style={{ color: C.muted, marginBottom: 4 }}>{p.label}</Text>
    <TextInput placeholderTextColor={C.muted} {...p} accessibilityLabel={p.label} style={st.input} />
  </View>);
export const Disclaimer = () => (
  <Card style={{ borderColor: C.warn }}><T style={{ color: C.warn, fontWeight: '700' }}>Presumptive research output</T>
    <T muted>Not a substitute for confirmation by an accredited laboratory.</T></Card>);
export const Screen = ({ children }: { children: React.ReactNode }) => <View style={{ flex: 1, backgroundColor: C.bg, padding: S.pad }}>{children}</View>;

export function Sparkline({ values, color = C.primary, h = 60 }: { values: number[]; color?: string; h?: number }) {
  if (values.length < 2) return <T muted>Not enough data</T>;
  const min = Math.min(...values), max = Math.max(...values), w = 300, rng = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / rng) * (h - 4) - 2}`).join(' ');
  return <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none"><Polyline points={pts} fill="none" stroke={color} strokeWidth={2} /></Svg>;
}
const st = StyleSheet.create({
  card: { backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: S.r, padding: S.pad, marginBottom: 12 },
  h: { color: C.text, fontSize: 22, fontWeight: '800', marginBottom: 10 },
  btn: { minHeight: S.touch, backgroundColor: C.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginVertical: 6 },
  ghost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.primary },
  chip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  input: { minHeight: S.touch, borderColor: C.border, borderWidth: 1, borderRadius: 12, color: C.text, paddingHorizontal: 12, backgroundColor: C.card },
});
