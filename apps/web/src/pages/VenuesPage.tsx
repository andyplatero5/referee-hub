import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { apiDelete, apiPost, errorMessage } from '../api/client';
import type { Paged, Venue } from '../api/types';
import { useApiData } from '../api/useApiData';

const field = 'w-full rounded border border-gray-300 px-3 py-2';

// Lista de zonas IANA que conoce el navegador, solo como ayuda al escribir.
const TIME_ZONES: string[] = Intl.supportedValuesOf('timeZone');

export function VenuesPage() {
  const venues = useApiData<Paged<Venue>>('/venues?pageSize=100');
  const [form, setForm] = useState({ name: '', city: '', timezone: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    try {
      await apiPost('/venues', form);
      setForm({ name: '', city: '', timezone: '' });
      venues.reload();
    } catch (caught) {
      setFormError(errorMessage(caught));
    }
  }

  async function handleDelete(venue: Venue) {
    setActionError(null);
    try {
      await apiDelete(`/venues/${venue.id}`);
      venues.reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold" data-testid="venues-title">
          Sedes
        </h1>
        <Link to="/" className="text-green-700 underline">
          Inicio
        </Link>
      </header>

      {venues.error != null && (
        <p role="alert" data-testid="venues-load-error" className="mb-4 text-red-700">
          {errorMessage(venues.error)}
        </p>
      )}
      {actionError && (
        <p role="alert" data-testid="venues-action-error" className="mb-4 text-red-700">
          {actionError}
        </p>
      )}

      <table className="mb-8 w-full text-left text-sm" data-testid="venues-table">
        <caption className="sr-only">Lista de sedes</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2">
              Sede
            </th>
            <th scope="col">Ciudad</th>
            <th scope="col">Zona horaria</th>
            <th scope="col">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {venues.data?.data.map((venue) => (
            <tr key={venue.id} className="border-b" data-testid={`venue-row-${venue.name}`}>
              <td className="py-2">{venue.name}</td>
              <td>{venue.city}</td>
              <td>{venue.timezone}</td>
              <td>
                <button
                  type="button"
                  onClick={() => handleDelete(venue)}
                  data-testid={`venue-delete-${venue.name}`}
                  className="rounded border border-gray-300 px-2 py-1"
                >
                  Eliminar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mb-3 text-lg font-semibold">Nueva sede</h2>
      <form onSubmit={handleCreate} data-testid="venue-form" className="max-w-sm space-y-3">
        <div>
          <label htmlFor="venue-name" className="mb-1 block text-sm font-medium">
            Nombre
          </label>
          <input
            id="venue-name"
            required
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            data-testid="venue-name"
            className={field}
          />
        </div>
        <div>
          <label htmlFor="venue-city" className="mb-1 block text-sm font-medium">
            Ciudad
          </label>
          <input
            id="venue-city"
            required
            value={form.city}
            onChange={(event) => setForm({ ...form, city: event.target.value })}
            data-testid="venue-city"
            className={field}
          />
        </div>
        <div>
          <label htmlFor="venue-timezone" className="mb-1 block text-sm font-medium">
            Zona horaria (por ejemplo America/Bogota)
          </label>
          <input
            id="venue-timezone"
            required
            list="timezone-options"
            value={form.timezone}
            onChange={(event) => setForm({ ...form, timezone: event.target.value })}
            data-testid="venue-timezone"
            className={field}
          />
          <datalist id="timezone-options">
            {TIME_ZONES.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
        </div>
        {formError && (
          <p role="alert" data-testid="venue-form-error" className="text-sm text-red-700">
            {formError}
          </p>
        )}
        <button
          type="submit"
          data-testid="venue-submit"
          className="rounded bg-green-700 px-3 py-2 font-medium text-white"
        >
          Crear sede
        </button>
      </form>
    </main>
  );
}
