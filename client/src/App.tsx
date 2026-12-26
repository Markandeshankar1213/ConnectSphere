import { useState } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { LandingPage } from '@/pages/LandingPage';

function AppContent() {
  const { user, loading } = useAuth();
  const [authView, setAuthView] = useState<'landing' | 'login' | 'register'>(() => {
    const hasRoom = new URLSearchParams(window.location.search).has('room');
    return hasRoom ? 'login' : 'landing';
  });

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Initializing ConnectSphere...
      </div>
    );
  }

  if (user) {
    return <DashboardPage />;
  }

  if (authView === 'landing') {
    return (
      <LandingPage
        onLogin={() => setAuthView('login')}
        onGetStarted={() => setAuthView('register')}
      />
    );
  }

  return (
    <AuthPage
      key={authView}
      initialMode={authView}
      onBack={() => setAuthView('landing')}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
