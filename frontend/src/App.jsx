import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import Layout from './ui/Layout';
import { Loading } from './ui/kit';
import SignIn from './pages/auth/SignIn';
import Register from './pages/auth/Register';
import { Forgot, Unlock, Verify } from './pages/auth/Recover';
import ForcedChange from './pages/auth/ForcedChange';

const Home = lazy(() => import('./pages/patient/Home'));
const Story = lazy(() => import('./pages/patient/Story'));
const Journal = lazy(() => import('./pages/patient/Journal'));
const Monitoring = lazy(() => import('./pages/patient/Monitoring'));
const Assistant = lazy(() => import('./pages/patient/Assistant'));
const AssistantClassic = lazy(() => import('./pages/patient/AssistantClassic'));
const More = lazy(() => import('./pages/patient/More'));
const Planner = lazy(() => import('./pages/patient/Planner'));
const RoutesPage = lazy(() => import('./pages/patient/Routes'));
const Community = lazy(() => import('./pages/patient/Community'));
const Doctors = lazy(() => import('./pages/patient/Doctors'));
const Reports = lazy(() => import('./pages/patient/Reports'));
const Profile = lazy(() => import('./pages/patient/Profile'));
const Privacy = lazy(() => import('./pages/patient/Privacy'));
const Security = lazy(() => import('./pages/common/Security'));
const Notifications = lazy(() => import('./pages/common/Notifications'));
const doctor = () => import('./pages/doctor/Doctor');
const Application = lazy(() => doctor().then((m) => ({ default: m.Application })));
const Patients = lazy(() => doctor().then((m) => ({ default: m.Patients })));
const PatientView = lazy(() => doctor().then((m) => ({ default: m.PatientView })));
const DoctorReports = lazy(() => doctor().then((m) => ({ default: m.DoctorReports })));
const Clinics = lazy(() => doctor().then((m) => ({ default: m.Clinics })));
const admin = () => import('./pages/admin/Admin');
const Overview = lazy(() => admin().then((m) => ({ default: m.Overview })));
const Users = lazy(() => admin().then((m) => ({ default: m.Users })));
const Verification = lazy(() => admin().then((m) => ({ default: m.Verification })));
const Events = lazy(() => admin().then((m) => ({ default: m.Events })));
const Audit = lazy(() => admin().then((m) => ({ default: m.Audit })));
const Sources = lazy(() => admin().then((m) => ({ default: m.Sources })));
const Moderation = lazy(() => admin().then((m) => ({ default: m.Moderation })));

const HOME = { PATIENT: '/', DOCTOR: '/doctor', ADMINISTRATOR: '/admin', MODERATOR: '/moderation' };

/** Client-side role routing is for convenience only; the API enforces every permission. */
function Only({ roles, children }) {
  const { user } = useAuth();
  return roles.includes(user.role) ? children : <Navigate to={HOME[user.role]} replace />;
}

function AppRoutes() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="flex h-full items-center justify-center"><Loading label="Starting AirEyes…" /></div>;
  if (!user) {
    return (
      <Routes>
        <Route path="/signin" element={<SignIn />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/unlock" element={<Unlock />} />
        <Route path="*" element={<Navigate to="/signin" replace />} />
      </Routes>
    );
  }
  if (user.mustChangePassword) return <ForcedChange />;
  const P = ['PATIENT'];
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={user.role === 'PATIENT' ? <Home /> : <Navigate to={HOME[user.role]} replace />} />
          <Route path="story" element={<Only roles={P}><Story /></Only>} />
          <Route path="journal" element={<Only roles={P}><Journal /></Only>} />
          <Route path="monitoring" element={<Only roles={P}><Monitoring /></Only>} />
          <Route path="assistant" element={<Only roles={P}><Assistant /></Only>} />
          <Route path="assistant/classic" element={<Only roles={P}><AssistantClassic /></Only>} />
          <Route path="more" element={<Only roles={P}><More /></Only>} />
          <Route path="planner" element={<Only roles={P}><Planner /></Only>} />
          <Route path="routes" element={<Only roles={P}><RoutesPage /></Only>} />
          <Route path="doctors" element={<Only roles={P}><Doctors /></Only>} />
          <Route path="reports" element={<Only roles={P}><Reports /></Only>} />
          <Route path="profile" element={<Only roles={P}><Profile /></Only>} />
          <Route path="privacy" element={<Only roles={P}><Privacy /></Only>} />
          <Route path="community" element={<Only roles={['PATIENT', 'DOCTOR', 'MODERATOR', 'ADMINISTRATOR']}><Community /></Only>} />
          <Route path="doctor" element={<Only roles={['DOCTOR']}><Patients /></Only>} />
          <Route path="doctor/application" element={<Only roles={['DOCTOR']}><Application /></Only>} />
          <Route path="doctor/patients/:id" element={<Only roles={['DOCTOR']}><PatientView /></Only>} />
          <Route path="doctor/reports" element={<Only roles={['DOCTOR']}><DoctorReports /></Only>} />
          <Route path="doctor/reports/:id" element={<Only roles={['DOCTOR']}><DoctorReports /></Only>} />
          <Route path="doctor/clinics" element={<Only roles={['DOCTOR']}><Clinics /></Only>} />
          <Route path="admin" element={<Only roles={['ADMINISTRATOR']}><Overview /></Only>} />
          <Route path="admin/users" element={<Only roles={['ADMINISTRATOR']}><Users /></Only>} />
          <Route path="admin/doctors" element={<Only roles={['ADMINISTRATOR']}><Verification /></Only>} />
          <Route path="admin/events" element={<Only roles={['ADMINISTRATOR']}><Events /></Only>} />
          <Route path="admin/audit" element={<Only roles={['ADMINISTRATOR']}><Audit /></Only>} />
          <Route path="admin/sources" element={<Only roles={['ADMINISTRATOR']}><Sources /></Only>} />
          <Route path="moderation" element={<Only roles={['MODERATOR', 'ADMINISTRATOR']}><Moderation /></Only>} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="security" element={<Security />} />
          <Route path="*" element={<Navigate to={HOME[user.role]} replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return <BrowserRouter><AuthProvider><AppRoutes /></AuthProvider></BrowserRouter>;
}
