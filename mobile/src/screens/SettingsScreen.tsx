import React, { useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { config } from '../config';
import { Btn, Card, H, Screen, T } from '../components/ui';

export default function SettingsScreen() {
  const { user, signOut } = useAuth();
  const [busy, setBusy] = useState(false);

  const operatorName = String(user?.user_metadata?.full_name || '').trim() || 'Not set';

  const handleSignOut = async () => {
    setBusy(true);
    const { error } = await signOut();
    setBusy(false);
    if (error) {
      Alert.alert('Sign out failed', error.message);
    }
  };

  return (
    <Screen>
      <ScrollView>
        <H>Settings and device</H>
        <Card>
          <T muted>Signed-in operator</T>
          <T>{operatorName}</T>
          <T muted>Email</T>
          <T>{user?.email ?? 'Unknown'}</T>
          <T muted>User ID</T>
          <T>{user?.id ?? 'Unknown'}</T>
        </Card>
        <Card>
          <T muted>Sensor device ID</T>
          <T>{config.deviceId}</T>
          <T muted>Stale after</T>
          <T>{config.staleAfterS} s</T>
          <T muted>Sensor sync window</T>
          <T>{config.syncWindowS} s</T>
          <T muted>App version</T>
          <T>{config.appVersion}</T>
          <T muted>Values come from build-time environment config. Rebuild to change them.</T>
        </Card>
        <Card>
          <T muted>Sensor bridge</T>
          <T>
            The ESP32 streams over USB to a PC running bridge.py. If the PC bridge stops, live data goes stale here.
          </T>
        </Card>
        <Btn tone="danger" label={busy ? 'Signing out…' : 'Sign out'} onPress={handleSignOut} disabled={busy} />
      </ScrollView>
    </Screen>
  );
}
