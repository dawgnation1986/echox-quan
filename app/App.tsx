import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from './src/auth';
import { AppNavigator } from './src/navigation';
import { NotificationWatcher } from './src/notifications';
import { ThemeProvider } from './src/theme-mode';
import { ToastProvider } from './src/ui';
import { UpdateGate } from './src/update';

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <StatusBar style="dark" />
            <AppNavigator />
            <UpdateGate />
            <NotificationWatcher />
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
