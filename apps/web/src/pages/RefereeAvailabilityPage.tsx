import { Link, useParams } from 'react-router';
import { errorMessage } from '../api/client';
import type { Referee } from '../api/types';
import { useApiData } from '../api/useApiData';
import { AvailabilityCalendar } from '../components/AvailabilityCalendar';

/** Vista de solo lectura de la disponibilidad de un árbitro, para administrador y designador. */
export function RefereeAvailabilityPage() {
  const { id = '' } = useParams();
  const referee = useApiData<Referee>(`/referees/${id}`);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold" data-testid="referee-availability-title">
          Disponibilidad{referee.data ? ` de ${referee.data.fullName}` : ''}
        </h1>
        <Link to="/referees" className="text-green-700 underline">
          Árbitros
        </Link>
      </header>

      {referee.error != null && (
        <p role="alert" data-testid="referee-availability-error" className="text-red-700">
          {errorMessage(referee.error)}
        </p>
      )}
      {referee.data && <AvailabilityCalendar refereeId={referee.data.id} readOnly />}
    </main>
  );
}
