import { ExpoConfig } from 'expo/config';
// Secrets/keys come from environment (.env -> EXPO_PUBLIC_*). Nothing is hardcoded here.
const config: ExpoConfig = {
  name: 'CHROMAVERDICT', slug: 'chromaverdict', version: '0.1.0', orientation: 'portrait',
  userInterfaceStyle: 'dark', backgroundColor: '#0D1117',
  android: { package: 'com.chromaverdict.app', permissions: ['CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'] },
  ios: { bundleIdentifier: 'com.chromaverdict.app' },
  plugins: [
    ['expo-camera', { cameraPermission: 'CHROMAVERDICT uses the camera to photograph the test strip.' }],
    ['expo-location', { locationWhenInUsePermission: 'Location is recorded with a test only when you allow it.' }],
    'expo-secure-store',
  ],
};
export default config;
