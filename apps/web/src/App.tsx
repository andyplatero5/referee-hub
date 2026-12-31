import { Route, Routes } from 'react-router';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AvailabilityPage } from './pages/AvailabilityPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { MatchesPage } from './pages/MatchesPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProfilePage } from './pages/ProfilePage';
import { RefereeAvailabilityPage } from './pages/RefereeAvailabilityPage';
import { RefereesPage } from './pages/RefereesPage';
import { TeamsPage } from './pages/TeamsPage';
import { UsersPage } from './pages/UsersPage';
import { VenuesPage } from './pages/VenuesPage';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<HomePage />} />
      </Route>
      <Route element={<ProtectedRoute roles={['ADMIN']} />}>
        <Route path="/admin/users" element={<UsersPage />} />
        <Route path="/admin/teams" element={<TeamsPage />} />
        <Route path="/admin/venues" element={<VenuesPage />} />
      </Route>
      <Route element={<ProtectedRoute roles={['ADMIN', 'DESIGNATOR']} />}>
        <Route path="/referees" element={<RefereesPage />} />
        <Route path="/referees/:id/availability" element={<RefereeAvailabilityPage />} />
        <Route path="/matches" element={<MatchesPage />} />
      </Route>
      <Route element={<ProtectedRoute roles={['REFEREE']} />}>
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/availability" element={<AvailabilityPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
