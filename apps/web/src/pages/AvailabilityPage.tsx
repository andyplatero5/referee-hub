import { Link } from 'react-router';
import { ApiError, errorMessage } from '../api/client';
import type { Referee } from '../api/types';
import { useApiData } from '../api/useApiData';
import { AvailabilityCalendar } from '../components/AvailabilityCalendar';

export function AvailabilityPage() {
  const profile = useApiData<Referee>('/referees/me');

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold" data-testid="availability-title">
          Mi disponibilidad
        </h1>
        <Link to="/" className="text-green-700 underline">
          Inicio
        </Link>
      </header>

      <p className="mb-4 text-sm text-gray-700">
        Marca los días en que puedes dirigir. Un día sin declarar cuenta como no disponible, y solo
        se te designa en los días que marques como disponibles. Las fechas son por día completo.
      </p>

      {profile.error != null && (
        <p role="alert" data-testid="availability-profile-error" className="text-red-700">
          {profile.error instanceof ApiError && profile.error.code === 'REFEREE_PROFILE_NOT_FOUND'
            ? 'Todavía no tienes un perfil de árbitro. Pídele al administrador que lo cree.'
            : errorMessage(profile.error)}
        </p>
      )}
      {profile.data && <AvailabilityCalendar refereeId={profile.data.id} />}
    </main>
  );
}
