import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { Btn, Card, H, Input, Screen, T } from '../components/ui';
import { C } from '../theme';

type Mode = 'in' | 'up' | 'reset';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthScreen() {
  const { signIn, signUp, resendConfirmation, sendPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<Mode>('in');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErr(null);
    setInfo(null);
  };

  const go = async () => {
    setErr(null);
    setInfo(null);
    const trimmedEmail = email.trim();
    if (!EMAIL_RE.test(trimmedEmail)) {
      setErr('Enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      const { error } = await sendPasswordReset(trimmedEmail);
      setBusy(false);
      if (error) setErr(error.message);
      else setInfo('If an account exists for that address, a password reset email has been sent.');
      return;
    }

    if (pw.length < 8) {
      setErr('Password must be at least 8 characters.');
      return;
    }
    if (mode === 'up' && !name.trim()) {
      setErr('Full name is required so reports identify the operator.');
      return;
    }

    setBusy(true);
    const res =
      mode === 'in'
        ? await signIn(trimmedEmail, pw)
        : await signUp(trimmedEmail, pw, name);
    setBusy(false);

    if (res.error) {
      setErr(res.error.message);
      if (mode === 'in' && res.error.message.toLowerCase().includes('confirm')) {
        setPendingEmail(trimmedEmail);
      }
      return;
    }

    if (res.needsEmailConfirmation) {
      setPendingEmail(trimmedEmail);
      setInfo('Account created. Confirm your email address, then sign in.');
    }
  };

  const resend = async () => {
    if (!pendingEmail) return;
    setBusy(true);
    setErr(null);
    const { error } = await resendConfirmation(pendingEmail);
    setBusy(false);
    if (error) setErr(error.message);
    else setInfo(`Confirmation email resent to ${pendingEmail}.`);
  };

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled">
        <H>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Reset password'}</H>
        {err && (
          <Card style={{ borderColor: C.bad }}>
            <T style={{ color: C.bad }}>{err}</T>
          </Card>
        )}
        {info && (
          <Card style={{ borderColor: C.ok }}>
            <T style={{ color: C.ok }}>{info}</T>
          </Card>
        )}
        {mode === 'up' && (
          <Input
            label="Full name (printed as operator on reports)"
            value={name}
            onChangeText={setName}
            textContentType="name"
          />
        )}
        <Input
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        {mode !== 'reset' && (
          <Input
            label="Password"
            value={pw}
            onChangeText={setPw}
            secureTextEntry
            textContentType={mode === 'up' ? 'newPassword' : 'password'}
          />
        )}
        <Btn
          label={
            busy
              ? 'Please wait…'
              : mode === 'in'
                ? 'Sign in'
                : mode === 'up'
                  ? 'Register'
                  : 'Send reset email'
          }
          onPress={go}
          disabled={busy}
        />
        {pendingEmail && mode === 'in' && (
          <Btn tone="ghost" label="Resend confirmation email" onPress={resend} disabled={busy} />
        )}
        {mode === 'in' && (
          <>
            <Btn tone="ghost" label="Need an account? Register" onPress={() => switchMode('up')} disabled={busy} />
            <Btn tone="ghost" label="Forgot password?" onPress={() => switchMode('reset')} disabled={busy} />
          </>
        )}
        {mode !== 'in' && (
          <Btn tone="ghost" label="Back to sign in" onPress={() => switchMode('in')} disabled={busy} />
        )}
        <T muted>Every test is recorded against your account as the operator.</T>
      </ScrollView>
    </Screen>
  );
}
