import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import { FlowProvider } from '../flow';
import { H, T } from '../components/ui';
import { C } from '../theme';
import { withAuthGuard } from './RequireAuth';
import type { RootStackParamList } from './types';
import AuthScreen from '../screens/AuthScreen';
import DashboardScreen from '../screens/DashboardScreen';
import LiveScreen from '../screens/LiveScreen';
import NewSessionScreen from '../screens/NewSessionScreen';
import CameraScreen from '../screens/CameraScreen';
import AnalysisScreen from '../screens/AnalysisScreen';
import ResultScreen from '../screens/ResultScreen';
import ReportScreen from '../screens/ReportScreen';
import HistoryScreen from '../screens/HistoryScreen';
import SettingsScreen from '../screens/SettingsScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: C.bg,
    card: C.bg,
    primary: C.primary,
    text: C.text,
  },
};

const ProtectedHome = withAuthGuard(DashboardScreen);
const ProtectedLive = withAuthGuard(LiveScreen);
const ProtectedNewSession = withAuthGuard(NewSessionScreen);
const ProtectedCamera = withAuthGuard(CameraScreen);
const ProtectedAnalysis = withAuthGuard(AnalysisScreen);
const ProtectedResult = withAuthGuard(ResultScreen);
const ProtectedReport = withAuthGuard(ReportScreen);
const ProtectedHistory = withAuthGuard(HistoryScreen);
const ProtectedSettings = withAuthGuard(SettingsScreen);

export default function RootNavigator() {
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <H>CHROMAVERDICT</H>
        <T muted>IoT-assisted strip analysis</T>
        <ActivityIndicator color={C.primary} style={{ marginTop: 16 }} />
      </View>
    );
  }

  // Scope FlowProvider and NavigationContainer to the active user so sign-out clears all session/evidence state.
  return (
    <FlowProvider key={user?.id ?? 'signed-out'}>
      <NavigationContainer theme={theme}>
        <Stack.Navigator>
          {!isAuthenticated ? (
            <Stack.Screen name="Auth" component={AuthScreen} options={{ title: 'Welcome' }} />
          ) : (
            <Stack.Group>
              <Stack.Screen name="Home" component={ProtectedHome} options={{ title: 'Dashboard' }} />
              <Stack.Screen name="Live" component={ProtectedLive} options={{ title: 'Live environment' }} />
              <Stack.Screen name="NewSession" component={ProtectedNewSession} options={{ title: 'New session' }} />
              <Stack.Screen name="Camera" component={ProtectedCamera} />
              <Stack.Screen
                name="Analysis"
                component={ProtectedAnalysis}
                options={{ title: 'Analysis', headerBackVisible: false }}
              />
              <Stack.Screen name="Result" component={ProtectedResult} />
              <Stack.Screen name="Report" component={ProtectedReport} options={{ title: 'Evidence report' }} />
              <Stack.Screen name="History" component={ProtectedHistory} />
              <Stack.Screen name="Settings" component={ProtectedSettings} />
            </Stack.Group>
          )}
        </Stack.Navigator>
      </NavigationContainer>
    </FlowProvider>
  );
}

