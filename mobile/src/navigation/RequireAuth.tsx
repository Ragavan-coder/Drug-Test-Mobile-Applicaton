import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { H, Screen, T } from '../components/ui';
import { C } from '../theme';

/** Route-level guard ensuring protected screens never render without a verified session. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.primary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <Screen>
        <H>Sign in required</H>
        <T muted>Your session ended. Sign in again to access this screen.</T>
      </Screen>
    );
  }

  return <>{children}</>;
}

/** Wraps a screen component in RequireAuth for defense-in-depth route protection. */
export function withAuthGuard<P extends object>(Component: React.ComponentType<P>): React.FC<P> {
  function GuardedScreen(props: P) {
    return (
      <RequireAuth>
        <Component {...props} />
      </RequireAuth>
    );
  }
  GuardedScreen.displayName = `RequireAuth(${Component.displayName || Component.name || 'Screen'})`;
  return GuardedScreen;
}

