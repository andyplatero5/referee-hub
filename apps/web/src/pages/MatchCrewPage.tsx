import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { apiDelete, apiPost, errorMessage } from '../api/client';
import type { Assignment, AssignmentRole, EligibleReferee, Match } from '../api/types';
import { useApiData } from '../api/useApiData';
import { DenyRejectionForm } from '../components/DenyRejectionForm';
import {
  ACTIVE_STATUSES,
  ASSIGNMENT_STATUS_LABELS,
  MATCH_STATUS_LABELS,
  REASON_LABELS,
  ROLE_LABELS,
  ROLES,
} from '../lib/assignments';
import { formatInZone } from '../lib/time';

// Ancho fijo: las opciones no elegibles llevan el motivo y, sin límite, estiran todo el selector.
const field = 'w-72 max-w-full rounded border border-gray-300 px-2 py-1';

/** Texto de una opción del selector: los no elegibles llevan el motivo que da el servidor. */
function optionLabel(item: EligibleReferee): string {
  const base = `${item.referee.fullName} (${item.referee.category.name})`;
  if (item.eligible) return base;
  return `${base} — No elegible: ${item.violations.map((violation) => violation.message).join(' ')}`;
}

/** La terna de un partido: quién ocupa cada rol, designar, retirar y confirmar. */
export function MatchCrewPage() {
  const { id = '' } = useParams();
  const match = useApiData<Match>(`/matches/${id}`);
  const crew = useApiData<{ data: Assignment[] }>(`/matches/${id}/assignments`);
  const eligible = useApiData<{ data: EligibleReferee[] }>(`/matches/${id}/eligible-referees`);

  const [selected, setSelected] = useState<Partial<Record<AssignmentRole, string>>>({});
  const [denying, setDenying] = useState<Assignment | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reloadAll = () => {
    match.reload();
    crew.reload();
    eligible.reload();
  };

  async function run(work: () => Promise<string>) {
    setNotice(null);
    setError(null);
    try {
      setNotice(await work());
      reloadAll();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const assign = (role: AssignmentRole) => {
    const refereeId = selected[role];
    if (!refereeId) {
      setNotice(null);
      setError('Elige un árbitro.');
      return;
    }
    return run(async () => {
      await apiPost(`/matches/${id}/assignments`, { refereeId, role });
      setSelected((current) => ({ ...current, [role]: '' }));
      return `Designaste un árbitro como ${ROLE_LABELS[role].toLowerCase()}.`;
    });
  };

  const items = crew.data?.data ?? [];
  const active = (role: AssignmentRole) =>
    items.find((item) => item.role === role && ACTIVE_STATUSES.includes(item.status));
  const history = items.filter((item) => !ACTIVE_STATUSES.includes(item.status));

  const canAssign = match.data?.allowedActions.includes('assign') ?? false;
  const canConfirm = match.data?.allowedActions.includes('confirm') ?? false;
  const loadError = match.error ?? crew.error;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold" data-testid="crew-title">
          {match.data
            ? `Terna: ${match.data.homeTeam.name} vs ${match.data.awayTeam.name}`
            : 'Terna del partido'}
        </h1>
        <Link to="/matches" className="text-green-700 underline" data-testid="crew-back">
          Partidos
        </Link>
      </header>

      {loadError != null && (
        <p role="alert" data-testid="crew-load-error" className="mb-4 text-red-700">
          {errorMessage(loadError)}
        </p>
      )}

      {match.data && (
        <dl className="mb-6 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-gray-700">Fecha y hora (hora de la sede)</dt>
            <dd data-testid="crew-kickoff">
              {formatInZone(match.data.kickoffAt, match.data.venue.timezone)}
            </dd>
          </div>
          <div>
            <dt className="text-gray-700">Sede</dt>
            <dd>{match.data.venue.name}</dd>
          </div>
          <div>
            <dt className="text-gray-700">Categoría</dt>
            <dd>{match.data.category.name}</dd>
          </div>
          <div>
            <dt className="text-gray-700">Estado</dt>
            <dd data-testid="crew-match-status">{MATCH_STATUS_LABELS[match.data.status]}</dd>
          </div>
        </dl>
      )}

      {notice && (
        <p role="status" data-testid="crew-notice" className="mb-4 text-green-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" data-testid="crew-error" className="mb-4 text-red-700">
          {error}
        </p>
      )}

      <table className="mb-6 w-full text-left text-sm" data-testid="crew-table">
        <caption className="sr-only">Roles del partido</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2">
              Rol
            </th>
            <th scope="col">Árbitro</th>
            <th scope="col">Estado</th>
            <th scope="col">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {ROLES.map((role) => {
            const current = active(role);
            return (
              <tr key={role} className="border-b align-top" data-testid={`crew-role-${role}`}>
                <th scope="row" className="min-w-32 py-2 pr-3 text-left font-medium">
                  {ROLE_LABELS[role]}
                </th>
                {current ? (
                  <>
                    <td className="min-w-40 pr-3" data-testid={`crew-referee-${role}`}>
                      {current.referee.fullName}
                      <span className="block text-xs text-gray-700">
                        {current.referee.category.name}
                      </span>
                    </td>
                    <td className="pr-3" data-testid={`crew-status-${role}`}>
                      {ASSIGNMENT_STATUS_LABELS[current.status]}
                      {current.rejectionReasonCode && (
                        <span className="block text-xs text-gray-700">
                          {REASON_LABELS[current.rejectionReasonCode]}: {current.rejectionComment}
                        </span>
                      )}
                    </td>
                    <td className="space-x-1">
                      {current.allowedActions.includes('cancel') && (
                        <button
                          type="button"
                          onClick={() =>
                            run(async () => {
                              await apiDelete(`/assignments/${current.id}`);
                              return 'Retiraste la designación.';
                            })
                          }
                          data-testid={`crew-cancel-${role}`}
                          className="rounded border border-gray-300 px-2 py-1"
                        >
                          Retirar
                        </button>
                      )}
                      {current.allowedActions.includes('approve') && (
                        <button
                          type="button"
                          onClick={() =>
                            run(async () => {
                              await apiPost(`/assignments/${current.id}/rejection/approve`);
                              return 'Rechazo aprobado: el rol quedó libre.';
                            })
                          }
                          data-testid={`crew-approve-${role}`}
                          className="rounded border border-gray-300 px-2 py-1"
                        >
                          Aprobar rechazo
                        </button>
                      )}
                      {current.allowedActions.includes('deny') && (
                        <button
                          type="button"
                          onClick={() => {
                            setNotice(null);
                            setDenying(current);
                          }}
                          data-testid={`crew-deny-${role}`}
                          className="rounded border border-gray-300 px-2 py-1"
                        >
                          Denegar rechazo
                        </button>
                      )}
                    </td>
                  </>
                ) : (
                  <>
                    <td
                      className="min-w-40 pr-3 text-gray-700"
                      data-testid={`crew-referee-${role}`}
                    >
                      Sin designar
                    </td>
                    <td className="pr-3">—</td>
                    <td>
                      {canAssign && (
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={selected[role] ?? ''}
                            onChange={(event) =>
                              setSelected((previous) => ({
                                ...previous,
                                [role]: event.target.value,
                              }))
                            }
                            aria-label={`Árbitro para ${ROLE_LABELS[role]}`}
                            data-testid={`crew-select-${role}`}
                            className={field}
                          >
                            <option value="">Elige un árbitro</option>
                            {eligible.data?.data.map((item) => (
                              <option
                                key={item.referee.id}
                                value={item.referee.id}
                                disabled={!item.eligible}
                              >
                                {optionLabel(item)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => assign(role)}
                            data-testid={`crew-assign-${role}`}
                            className="rounded border border-gray-300 px-2 py-1"
                          >
                            Designar
                          </button>
                        </div>
                      )}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {canConfirm && (
        <p className="mb-6">
          <button
            type="button"
            onClick={() =>
              run(async () => {
                await apiPost(`/matches/${id}/confirm`);
                return 'Partido confirmado.';
              })
            }
            data-testid="crew-confirm"
            className="rounded bg-green-700 px-4 py-2 text-white"
          >
            Confirmar partido
          </button>
        </p>
      )}

      {denying && (
        <section aria-label="Denegar rechazo" className="mb-6 rounded border border-gray-200 p-4">
          <h2 className="mb-3 font-semibold">Denegar el rechazo de {denying.referee.fullName}</h2>
          <DenyRejectionForm
            key={denying.id}
            assignmentId={denying.id}
            onDone={() => {
              setDenying(null);
              setError(null);
              setNotice('Rechazo denegado: la designación se mantiene.');
              reloadAll();
            }}
            onCancel={() => setDenying(null)}
          />
        </section>
      )}

      {history.length > 0 && (
        <section aria-labelledby="crew-history-title">
          <h2 id="crew-history-title" className="mb-2 text-lg font-semibold">
            Historial
          </h2>
          <table className="w-full text-left text-sm" data-testid="crew-history">
            <caption className="sr-only">Designaciones rechazadas o retiradas</caption>
            <tbody>
              {history.map((item) => (
                <tr key={item.id} className="border-b" data-testid={`crew-history-row-${item.id}`}>
                  <td className="py-2">{item.referee.fullName}</td>
                  <td>{ROLE_LABELS[item.role]}</td>
                  <td>
                    {ASSIGNMENT_STATUS_LABELS[item.status]}
                    {item.rejectionReasonCode && (
                      <span className="block text-xs text-gray-700">
                        {REASON_LABELS[item.rejectionReasonCode]}: {item.rejectionComment}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
