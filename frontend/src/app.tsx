import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';
import countryside from './assets/countryside.jpg';
import { AcceptInvitePage, ForgotPasswordPage, LoginPage, ResetPasswordPage } from './pages/auth';
import { BillingPage } from './pages/billing';
import { BlacklistPage, ClubhousePage } from './pages/community';
import { ComplaintPage, ComplaintsPage } from './pages/complaints';
import { NoticesPage } from './pages/notices';
import { NotificationsPage } from './pages/notifications';
import { GroupPage } from './pages/group';
import { JoinPage } from './pages/join';
import { LandingPage } from './pages/landing';
import { LookupPage, TowersPage, VehiclesPage } from './pages/people';
import { DashboardPage, GroupsPage, PlatformAuditPage, SocietiesPage } from './pages/platform';
import { PlansPage, PlatformSocietyPage } from './pages/plans';
import { FlatPage, MyFlatPage, PropertyPage } from './pages/property';
import { RequestsPage, SettingsPage } from './pages/settings';
import { MembersPage, SocietyAuditPage, SocietyOverviewPage } from './pages/society';
import { SessionProvider, useSession } from './session';
import { Brand, useLoad } from './ui';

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
    ...(me!.platformOwner ? [{ to: '/platform/dashboard', label: 'Super Admin' }] : []),
    ...me!.groups.map((g) => ({ to: `/group/${g.id}`, label: `${g.name} (group)` })),
    ...me!.societies.map((s) => ({ to: `/society/${s.id}`, label: s.name })),
  ];
  if (!choose && areas.length === 1) return <Navigate to={areas[0]!.to} replace />;
  return (
    <main className="backdrop" style={{ backgroundImage: `url(${countryside})` }}>
      <div className="card">
        <Brand />
        <h1>{areas.length ? 'Choose where to go' : 'No access yet'}</h1>
        {!areas.length && <NoAccess />}
        <ul className="areas">
          {areas.map((a) => (
            <li key={a.to}><Link to={a.to}>{a.label}<ChevronRight size={18} aria-hidden="true" /></Link></li>
          ))}
        </ul>
        <button onClick={() => void signOut()}>Sign out</button>
      </div>
    </main>
  );
}

function NoAccess() {
  const requests = useLoad<{ status: string }[]>('/me/join-requests').data;
  if (requests?.[0]?.status === 'pending') {
    return <p>Your request is waiting for the committee to approve it. Come back after they do.</p>;
  }
  return <p>Your account is not linked to a society. Ask your committee for an invitation or join code.</p>;
}

function PlatformOnly({ children }: { children: ReactNode }) {
  return useSession().me?.platformOwner ? children : <Navigate to="/home" replace />;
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
          <Route path="/join" element={<JoinPage />} />
          <Route path="/" element={<LandingPage />} />
          <Route path="/home" element={<SignedIn><Home /></SignedIn>} />
          <Route path="/choose" element={<SignedIn><Home choose /></SignedIn>} />
          <Route path="/platform/dashboard" element={<SignedIn><PlatformOnly><DashboardPage /></PlatformOnly></SignedIn>} />
          <Route path="/platform/societies" element={<SignedIn><PlatformOnly><SocietiesPage /></PlatformOnly></SignedIn>} />
          <Route path="/platform/societies/:societyId" element={<SignedIn><PlatformOnly><PlatformSocietyPage /></PlatformOnly></SignedIn>} />
          <Route path="/platform/groups" element={<SignedIn><PlatformOnly><GroupsPage /></PlatformOnly></SignedIn>} />
          <Route path="/platform/plans" element={<SignedIn><PlatformOnly><PlansPage /></PlatformOnly></SignedIn>} />
          <Route path="/platform/audit-log" element={<SignedIn><PlatformOnly><PlatformAuditPage /></PlatformOnly></SignedIn>} />
          <Route path="/group/:groupId" element={<SignedIn><GroupPage /></SignedIn>} />
          <Route path="/society/:societyId" element={<SignedIn><SocietyOverviewPage /></SignedIn>} />
          <Route path="/society/:societyId/members" element={<SignedIn><MembersPage /></SignedIn>} />
          <Route path="/society/:societyId/audit-log" element={<SignedIn><SocietyAuditPage /></SignedIn>} />
          <Route path="/society/:societyId/my-flat" element={<SignedIn><MyFlatPage /></SignedIn>} />
          <Route path="/society/:societyId/property" element={<SignedIn><PropertyPage /></SignedIn>} />
          <Route path="/society/:societyId/property/:flatId" element={<SignedIn><FlatPage /></SignedIn>} />
          <Route path="/society/:societyId/billing" element={<SignedIn><BillingPage /></SignedIn>} />
          <Route path="/society/:societyId/billing/setup" element={<SignedIn><BillingPage initial="setup" /></SignedIn>} />
          <Route path="/society/:societyId/towers" element={<SignedIn><TowersPage /></SignedIn>} />
          <Route path="/society/:societyId/vehicles" element={<SignedIn><VehiclesPage /></SignedIn>} />
          <Route path="/society/:societyId/directory" element={<SignedIn><LookupPage /></SignedIn>} />
          <Route path="/society/:societyId/complaints" element={<SignedIn><ComplaintsPage /></SignedIn>} />
          <Route path="/society/:societyId/complaints/:complaintId" element={<SignedIn><ComplaintPage /></SignedIn>} />
          <Route path="/society/:societyId/notices" element={<SignedIn><NoticesPage /></SignedIn>} />
          <Route path="/society/:societyId/notifications" element={<SignedIn><NotificationsPage /></SignedIn>} />
          <Route path="/society/:societyId/clubhouse" element={<SignedIn><ClubhousePage /></SignedIn>} />
          <Route path="/society/:societyId/blacklist" element={<SignedIn><BlacklistPage /></SignedIn>} />
          <Route path="/society/:societyId/requests" element={<SignedIn><RequestsPage /></SignedIn>} />
          <Route path="/society/:societyId/settings" element={<SignedIn><SettingsPage /></SignedIn>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}
