import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { apiDelete, apiPatch, apiPost, errorMessage } from '../api/client';
import type { Category, Match, Paged, Team, Venue } from '../api/types';
import { useApiData } from '../api/useApiData';
import { MATCH_STATUS_LABELS } from '../lib/assignments';
import { formatInZone, utcIsoToZonedLocal, zonedLocalToUtcIso } from '../lib/time';

const field = 'w-full rounded border border-gray-300 px-3 py-2';

const STATUS_LABELS = MATCH_STATUS_LABELS;

const ACTION_LABELS: Record<string, string> = {
  edit: 'Editar',
  delete: 'Eliminar',
  confirm: 'Confirmar',
  start: 'Iniciar',
  suspend: 'Suspender',
  resume: 'Reanudar',
  finish: 'Finalizar',
};

interface Lists {
  teams: Team[];
  venues: Venue[];
  categories: Category[];
}

interface MatchPayload {
  homeTeamId?: string;
  awayTeamId?: string;
  venueId?: string;
  categoryId?: number;
  kickoffAt?: string;
}

/** Formulario de alta y de edición. La hora se escribe en la zona horaria de la sede elegida. */
function MatchForm({
  mode,
  lists,
  match,
  onSubmit,
  onCancel,
}: {
  mode: 'create' | 'edit';
  lists: Lists;
  match?: Match;
  onSubmit: (payload: MatchPayload) => Promise<void>;
  onCancel?: () => void;
}) {
  const initial = {
    homeTeamId: match?.homeTeam.id ?? '',
    awayTeamId: match?.awayTeam.id ?? '',
    venueId: match?.venue.id ?? '',
    categoryId: match ? String(match.category.id) : '',
    kickoffLocal: match ? utcIsoToZonedLocal(match.kickoffAt, match.venue.timezone) : '',
  };
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const venue = lists.venues.find((item) => item.id === form.venueId);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!venue) return;

    // En edición solo se envía lo que cambió: así editar la sede de un partido ya designado
    // no vuelve a validar una fecha que no se tocó.
    const kickoffAt = zonedLocalToUtcIso(form.kickoffLocal, venue.timezone);
    const payload: MatchPayload =
      mode === 'create'
        ? {
            homeTeamId: form.homeTeamId,
            awayTeamId: form.awayTeamId,
            venueId: form.venueId,
            categoryId: Number(form.categoryId),
            kickoffAt,
          }
        : {
            ...(form.homeTeamId !== initial.homeTeamId && { homeTeamId: form.homeTeamId }),
            ...(form.awayTeamId !== initial.awayTeamId && { awayTeamId: form.awayTeamId }),
            ...(form.venueId !== initial.venueId && { venueId: form.venueId }),
            ...(form.categoryId !== initial.categoryId && { categoryId: Number(form.categoryId) }),
            ...((form.kickoffLocal !== initial.kickoffLocal || form.venueId !== initial.venueId) &&
              kickoffAt !== match?.kickoffAt && { kickoffAt }),
          };
    try {
      await onSubmit(payload);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const ids = mode === 'create' ? 'new' : 'edit';
  return (
    <form
      onSubmit={handleSubmit}
      data-testid={mode === 'create' ? 'match-form' : 'match-edit-form'}
      aria-label={mode === 'create' ? 'Nuevo partido' : 'Editar partido'}
      className="max-w-sm space-y-3"
    >
      <div>
        <label htmlFor={`${ids}-home`} className="mb-1 block text-sm font-medium">
          Equipo local
        </label>
        <select
          id={`${ids}-home`}
          required
          value={form.homeTeamId}
          onChange={(event) => setForm({ ...form, homeTeamId: event.target.value })}
          data-testid={`${ids}-match-home`}
          className={field}
        >
          <option value="">Selecciona un equipo</option>
          {lists.teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${ids}-away`} className="mb-1 block text-sm font-medium">
          Equipo visitante
        </label>
        <select
          id={`${ids}-away`}
          required
          value={form.awayTeamId}
          onChange={(event) => setForm({ ...form, awayTeamId: event.target.value })}
          data-testid={`${ids}-match-away`}
          className={field}
        >
          <option value="">Selecciona un equipo</option>
          {lists.teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${ids}-venue`} className="mb-1 block text-sm font-medium">
          Sede
        </label>
        <select
          id={`${ids}-venue`}
          required
          value={form.venueId}
          onChange={(event) => setForm({ ...form, venueId: event.target.value })}
          data-testid={`${ids}-match-venue`}
          className={field}
        >
          <option value="">Selecciona una sede</option>
          {lists.venues.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.city})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${ids}-category`} className="mb-1 block text-sm font-medium">
          Categoría
        </label>
        <select
          id={`${ids}-category`}
          required
          value={form.categoryId}
          onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
          data-testid={`${ids}-match-category`}
          className={field}
        >
          <option value="">Selecciona una categoría</option>
          {lists.categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${ids}-kickoff`} className="mb-1 block text-sm font-medium">
          Fecha y hora de inicio {venue ? `(hora local de la sede, ${venue.timezone})` : ''}
        </label>
        <input
          id={`${ids}-kickoff`}
          type="datetime-local"
          required
          value={form.kickoffLocal}
          onChange={(event) => setForm({ ...form, kickoffLocal: event.target.value })}
          data-testid={`${ids}-match-kickoff`}
          className={field}
        />
      </div>
      {error && (
        <p role="alert" data-testid={`${ids}-match-error`} className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          data-testid={`${ids}-match-submit`}
          className="rounded bg-green-700 px-3 py-2 font-medium text-white"
        >
          {mode === 'create' ? 'Crear partido' : 'Guardar cambios'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            data-testid={`${ids}-match-cancel`}
            className="rounded border border-gray-300 px-3 py-2"
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

function SuspendForm({
  match,
  onDone,
  onCancel,
}: {
  match: Match;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await apiPost(`/matches/${match.id}/suspend`, { reason });
      onDone();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="suspend-form"
      aria-label="Suspender partido"
      className="max-w-sm space-y-3"
    >
      <label htmlFor="suspend-reason" className="block text-sm font-medium">
        Motivo de la suspensión (mínimo 10 caracteres)
      </label>
      <textarea
        id="suspend-reason"
        required
        rows={3}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        data-testid="suspend-reason"
        className={field}
      />
      {error && (
        <p role="alert" data-testid="suspend-error" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          data-testid="suspend-submit"
          className="rounded bg-green-700 px-3 py-2 font-medium text-white"
        >
          Suspender partido
        </button>
        <button
          type="button"
          onClick={onCancel}
          data-testid="suspend-cancel"
          className="rounded border border-gray-300 px-3 py-2"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FinishForm({
  match,
  onDone,
  onCancel,
}: {
  match: Match;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await apiPost(`/matches/${match.id}/finish`, {
        homeScore: Number(home),
        awayScore: Number(away),
      });
      onDone();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="finish-form"
      aria-label="Finalizar partido"
      className="max-w-sm space-y-3"
    >
      <div>
        <label htmlFor="finish-home" className="mb-1 block text-sm font-medium">
          Goles de {match.homeTeam.name}
        </label>
        <input
          id="finish-home"
          type="number"
          required
          value={home}
          onChange={(event) => setHome(event.target.value)}
          data-testid="finish-home-score"
          className={field}
        />
      </div>
      <div>
        <label htmlFor="finish-away" className="mb-1 block text-sm font-medium">
          Goles de {match.awayTeam.name}
        </label>
        <input
          id="finish-away"
          type="number"
          required
          value={away}
          onChange={(event) => setAway(event.target.value)}
          data-testid="finish-away-score"
          className={field}
        />
      </div>
      {error && (
        <p role="alert" data-testid="finish-error" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          data-testid="finish-submit"
          className="rounded bg-green-700 px-3 py-2 font-medium text-white"
        >
          Finalizar partido
        </button>
        <button
          type="button"
          onClick={onCancel}
          data-testid="finish-cancel"
          className="rounded border border-gray-300 px-3 py-2"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

type Panel = { type: 'edit' | 'suspend' | 'finish'; match: Match } | null;

export function MatchesPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [panel, setPanel] = useState<Panel>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createKey, setCreateKey] = useState(0);

  const query = new URLSearchParams({ pageSize: '100' });
  if (statusFilter) query.set('status', statusFilter);
  if (categoryFilter) query.set('categoryId', categoryFilter);

  const matches = useApiData<Paged<Match>>(`/matches?${query.toString()}`);
  const teams = useApiData<Paged<Team>>('/teams?pageSize=100');
  const venues = useApiData<Paged<Venue>>('/venues?pageSize=100');
  const categories = useApiData<{ data: Category[] }>('/categories');

  const lists: Lists = {
    teams: teams.data?.data ?? [],
    venues: venues.data?.data ?? [],
    categories: categories.data?.data ?? [],
  };

  async function runAction(match: Match, action: string) {
    setActionError(null);
    if (action === 'edit' || action === 'suspend' || action === 'finish') {
      setPanel({ type: action, match });
      return;
    }
    try {
      if (action === 'delete') await apiDelete(`/matches/${match.id}`);
      else await apiPost(`/matches/${match.id}/${action}`);
      matches.reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  function done() {
    setPanel(null);
    matches.reload();
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold" data-testid="matches-title">
          Partidos
        </h1>
        <Link to="/" className="text-green-700 underline">
          Inicio
        </Link>
      </header>

      <form
        role="search"
        aria-label="Filtrar partidos"
        className="mb-4 flex flex-wrap items-end gap-4"
        onSubmit={(event) => event.preventDefault()}
      >
        <div>
          <label htmlFor="match-filter-status" className="mb-1 block text-sm font-medium">
            Estado
          </label>
          <select
            id="match-filter-status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            data-testid="match-filter-status"
            className="rounded border border-gray-300 px-3 py-2"
          >
            <option value="">Todos</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="match-filter-category" className="mb-1 block text-sm font-medium">
            Categoría
          </label>
          <select
            id="match-filter-category"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            data-testid="match-filter-category"
            className="rounded border border-gray-300 px-3 py-2"
          >
            <option value="">Todas</option>
            {lists.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
      </form>

      {matches.error != null && (
        <p role="alert" data-testid="matches-error" className="mb-4 text-red-700">
          {errorMessage(matches.error)}
        </p>
      )}
      {actionError && (
        <p role="alert" data-testid="matches-action-error" className="mb-4 text-red-700">
          {actionError}
        </p>
      )}
      {matches.data?.data.length === 0 && (
        <p data-testid="matches-empty" className="mb-4">
          No hay partidos que coincidan con el filtro.
        </p>
      )}

      <table className="mb-8 w-full text-left text-sm" data-testid="matches-table">
        <caption className="sr-only">Lista de partidos</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2">
              Fecha y hora (hora de la sede)
            </th>
            <th scope="col">Partido</th>
            <th scope="col">Sede</th>
            <th scope="col">Categoría</th>
            <th scope="col">Estado</th>
            <th scope="col">Marcador</th>
            <th scope="col">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {matches.data?.data.map((match) => (
            <tr key={match.id} className="border-b align-top" data-testid={`match-row-${match.id}`}>
              <td className="py-2" data-testid={`match-kickoff-${match.id}`}>
                {formatInZone(match.kickoffAt, match.venue.timezone)}
              </td>
              <td>
                {match.homeTeam.name} vs {match.awayTeam.name}
              </td>
              <td>{match.venue.name}</td>
              <td>{match.category.name}</td>
              <td data-testid={`match-status-${match.id}`}>
                {STATUS_LABELS[match.status]}
                {match.suspensionReason && (
                  <span className="block text-xs text-gray-700">{match.suspensionReason}</span>
                )}
              </td>
              <td>{match.homeScore === null ? '—' : `${match.homeScore} - ${match.awayScore}`}</td>
              <td className="space-x-1">
                <Link
                  to={`/matches/${match.id}/assignments`}
                  data-testid={`match-crew-${match.id}`}
                  className="mr-1 inline-block rounded border border-gray-300 px-2 py-1 text-green-700 underline"
                >
                  {match.allowedActions.includes('assign') ? 'Designar' : 'Ver terna'}
                </Link>
                {match.allowedActions
                  .filter((action) => action !== 'assign')
                  .map((action) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() => runAction(match, action)}
                      data-testid={`match-${action}-${match.id}`}
                      className="rounded border border-gray-300 px-2 py-1"
                    >
                      {ACTION_LABELS[action] ?? action}
                    </button>
                  ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {panel && (
        <section
          aria-label="Acción sobre el partido"
          className="mb-8 rounded border border-gray-200 p-4"
        >
          <h2 className="mb-3 font-semibold">
            {ACTION_LABELS[panel.type]}: {panel.match.homeTeam.name} vs {panel.match.awayTeam.name}
          </h2>
          {panel.type === 'edit' && (
            <MatchForm
              key={panel.match.id}
              mode="edit"
              lists={lists}
              match={panel.match}
              onSubmit={async (payload) => {
                await apiPatch(`/matches/${panel.match.id}`, payload);
                done();
              }}
              onCancel={() => setPanel(null)}
            />
          )}
          {panel.type === 'suspend' && (
            <SuspendForm match={panel.match} onDone={done} onCancel={() => setPanel(null)} />
          )}
          {panel.type === 'finish' && (
            <FinishForm match={panel.match} onDone={done} onCancel={() => setPanel(null)} />
          )}
        </section>
      )}

      <section aria-labelledby="new-match-title">
        <h2 id="new-match-title" className="mb-3 text-lg font-semibold">
          Nuevo partido
        </h2>
        <MatchForm
          key={createKey}
          mode="create"
          lists={lists}
          onSubmit={async (payload) => {
            await apiPost('/matches', payload);
            setCreateKey((key) => key + 1);
            matches.reload();
          }}
        />
      </section>
    </main>
  );
}
