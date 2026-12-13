import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';
import { AcceptInvitePage, ForgotPasswordPage, LoginPage, ResetPasswordPage } from './pages/auth';
import { PlatformAuditPage, SocietiesPage } from './pages/platform';
import { MembersPage, SocietyAuditPage, SocietyOverviewPage } from './pages/society';
import { SessionProvider, useSession } from './session';

function SignedIn({ children }: { children: ReactNode }) {
  const { me, loading, error, reload, signOut } = useSession();
  if (loading) return <p className="center muted">Loading…</p>;
  if (error && !me) {
    return (
      <div className="center">
        <p>{error}</p>
        <button className="primary" onClick={() => void reload()}>Try again</button>{' '}
        <button onClick={() => void signOut()}>Sign out</button>
      </div>
    );
  }
  return me ? children : <Navigate to="/login" replace />;
}

/** Sends people to their only area, or lets them pick. */
function Home({ choose = false }) {
  const { me, signOut } = useSession();
  const areas = [
    ...(me!.platformOwner ? [{ to: '/platform/societies', label: 'Super Admin' }] : []),
    ...me!.societies.map((s) => ({ to: `/society/${s.id}`, label: s.name })),
  ];
  if (!choose && areas.length === 1) return <Navigate to={areas[0]!.to} replace />;
  return (
    <main className="auth">
      <div className="card">
        <p className="brand">SocietyHub</p>
        <h1>{areas.length ? 'Choose where to go' : 'No access yet'}</h1>
        {!areas.length && <p>Your account is not linked to a society. Ask your committee for an invitation.</p>}
        <ul className="areas">{areas.map((a) => <li key={a.to}><Link to={a.to}>{a.label}</Link></li>)}</ul>
        <button onClick={() => void signOut()}>Sign out</button>
      </div>
    </main>
  );
}

function PlatformOnly({ children }: { children: ReactNode }) {
  return useSession().me?.platformOwner ? children : <Navigate to="/" replace />;
}

export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/accept-invite" element={<AcceptInvitePage />} />
          <Route path="/" element={<SignedIn><Home /></SignedIn>} />
          <Route path="/choose" element={<SignedIn><Home choose /></SignedIn>} />
          <Route path="/platform/societies" element={<SignedIn><PlatformOnly><SocietiesPage /></PlatformOnly></SignedIn>} />
          <Route path="/platform/audit-log" element={<SignedIn><PlatformOnly><PlatformAuditPage /></PlatformOnly></SignedIn>} />
          <Route path="/society/:societyId" element={<SignedIn><SocietyOverviewPage /></SignedIn>} />
          <Route path="/society/:societyId/members" element={<SignedIn><MembersPage /></SignedIn>} />
          <Route path="/society/:societyId/audit-log" element={<SignedIn><SocietyAuditPage /></SignedIn>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}
