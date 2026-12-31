import { useState } from 'react';
import { Link } from 'react-router';
import { apiPost, errorMessage } from '../api/client';
import type { Assignment, Paged } from '../api/types';
import { useApiData } from '../api/useApiData';
import { RejectForm } from '../components/RejectForm';
import { ASSIGNMENT_STATUS_LABELS, REASON_LABELS, ROLE_LABELS } from '../lib/assignments';
import { formatInZone } from '../lib/time';

export function MyAssignmentsPage() {
  const [onlyPending, setOnlyPending] = useState(false);
  const [rejecting, setRejecting] = useState<Assignment | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const query = new URLSearchParams({ pageSize: '100' });
  if (onlyPending) query.set('status', 'PENDING');
  const assignments = useApiData<Paged<Assignment>>(`/assignments?${query.toString()}`);

  async function accept(assignment: Assignment) {
    setNotice(null);
    setActionError(null);
    try {
      await apiPost(`/assignments/${assignment.id}/accept`);
      setNotice('Aceptaste la designación.');
      assignments.reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  function rejected(result: Assignment) {
    setRejecting(null);
    setActionError(null);
    // El estado lo decide el servidor: con poca anticipación el rechazo queda por aprobar.
    setNotice(
      result.status === 'REJECTION_REQUESTED'
        ? 'Tu rechazo quedó pendiente: un administrador debe aprobarlo.'
        : 'Rechazaste la designación.',
    );
    assignments.reload();
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold" data-testid="assignments-title">
          Mis designaciones
        </h1>
        <Link to="/" className="text-green-700 underline">
          Inicio
        </Link>
      </header>

      <div className="mb-4">
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={onlyPending}
            onChange={(event) => setOnlyPending(event.target.checked)}
            data-testid="assignments-filter-pending"
          />
          Solo las que esperan mi respuesta
        </label>
      </div>

      {notice && (
        <p role="status" data-testid="assignments-notice" className="mb-4 text-green-800">
          {notice}
        </p>
      )}
      {assignments.error != null && (
        <p role="alert" data-testid="assignments-error" className="mb-4 text-red-700">
          {errorMessage(assignments.error)}
        </p>
      )}
      {actionError && (
        <p role="alert" data-testid="assignments-action-error" className="mb-4 text-red-700">
          {actionError}
        </p>
      )}
      {assignments.data?.data.length === 0 && (
        <p data-testid="assignments-empty" className="mb-4">
          {onlyPending
            ? 'No tienes designaciones por responder.'
            : 'Todavía no tienes designaciones.'}
        </p>
      )}

      <table className="mb-8 w-full text-left text-sm" data-testid="assignments-table">
        <caption className="sr-only">Mis designaciones</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2">
              Fecha y hora (hora de la sede)
            </th>
            <th scope="col">Partido</th>
            <th scope="col">Sede</th>
            <th scope="col">Rol</th>
            <th scope="col">Estado</th>
            <th scope="col">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {assignments.data?.data.map((item) => (
            <tr
              key={item.id}
              className="border-b align-top"
              data-testid={`assignment-row-${item.id}`}
            >
              <td className="py-2" data-testid={`assignment-kickoff-${item.id}`}>
                {formatInZone(item.match.kickoffAt, item.match.venue.timezone)}
              </td>
              <td data-testid={`assignment-match-${item.id}`}>
                {item.match.homeTeam.name} vs {item.match.awayTeam.name}
              </td>
              <td>{item.match.venue.name}</td>
              <td data-testid={`assignment-role-${item.id}`}>{ROLE_LABELS[item.role]}</td>
              <td data-testid={`assignment-status-${item.id}`}>
                {ASSIGNMENT_STATUS_LABELS[item.status]}
                {item.rejectionReasonCode && (
                  <span className="block text-xs text-gray-700">
                    {REASON_LABELS[item.rejectionReasonCode]}: {item.rejectionComment}
                  </span>
                )}
                {item.decisionComment && (
                  <span className="block text-xs text-gray-700">
                    Respuesta del administrador: {item.decisionComment}
                  </span>
                )}
              </td>
              <td className="space-x-1">
                {item.allowedActions.includes('accept') && (
                  <button
                    type="button"
                    onClick={() => accept(item)}
                    data-testid={`assignment-accept-${item.id}`}
                    className="rounded border border-gray-300 px-2 py-1"
                  >
                    Aceptar
                  </button>
                )}
                {item.allowedActions.includes('reject') && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setRejecting(item);
                    }}
                    data-testid={`assignment-reject-${item.id}`}
                    className="rounded border border-gray-300 px-2 py-1"
                  >
                    Rechazar
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {rejecting && (
        <section aria-label="Rechazar designación" className="rounded border border-gray-200 p-4">
          <h2 className="mb-3 font-semibold">
            Rechazar: {rejecting.match.homeTeam.name} vs {rejecting.match.awayTeam.name} (
            {ROLE_LABELS[rejecting.role]})
          </h2>
          <RejectForm
            key={rejecting.id}
            assignment={rejecting}
            onDone={rejected}
            onCancel={() => setRejecting(null)}
          />
        </section>
      )}
    </main>
  );
}
