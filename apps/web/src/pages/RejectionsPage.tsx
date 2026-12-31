import { useState } from 'react';
import { Link } from 'react-router';
import { apiPost, errorMessage } from '../api/client';
import type { Assignment, Paged } from '../api/types';
import { useApiData } from '../api/useApiData';
import { DenyRejectionForm } from '../components/DenyRejectionForm';
import { REASON_LABELS, ROLE_LABELS } from '../lib/assignments';
import { formatInZone } from '../lib/time';

/** Bandeja del administrador: rechazos hechos con poca anticipación que esperan su decisión. */
export function RejectionsPage() {
  const [denying, setDenying] = useState<Assignment | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const pending = useApiData<Paged<Assignment>>(
    '/assignments?status=REJECTION_REQUESTED&pageSize=100',
  );

  async function approve(item: Assignment) {
    setNotice(null);
    setActionError(null);
    try {
      await apiPost(`/assignments/${item.id}/rejection/approve`);
      setNotice('Rechazo aprobado: el rol quedó libre.');
      pending.reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  function denied() {
    setDenying(null);
    setActionError(null);
    setNotice('Rechazo denegado: la designación se mantiene.');
    pending.reload();
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold" data-testid="rejections-title">
          Rechazos pendientes
        </h1>
        <Link to="/" className="text-green-700 underline">
          Inicio
        </Link>
      </header>

      {notice && (
        <p role="status" data-testid="rejections-notice" className="mb-4 text-green-800">
          {notice}
        </p>
      )}
      {pending.error != null && (
        <p role="alert" data-testid="rejections-error" className="mb-4 text-red-700">
          {errorMessage(pending.error)}
        </p>
      )}
      {actionError && (
        <p role="alert" data-testid="rejections-action-error" className="mb-4 text-red-700">
          {actionError}
        </p>
      )}
      {pending.data?.data.length === 0 && (
        <p data-testid="rejections-empty" className="mb-4">
          No hay rechazos esperando una decisión.
        </p>
      )}

      <table className="mb-8 w-full text-left text-sm" data-testid="rejections-table">
        <caption className="sr-only">Rechazos tardíos por resolver</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2">
              Árbitro
            </th>
            <th scope="col">Rol</th>
            <th scope="col">Partido (hora de la sede)</th>
            <th scope="col">Motivo</th>
            <th scope="col">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {pending.data?.data.map((item) => (
            <tr
              key={item.id}
              className="border-b align-top"
              data-testid={`rejection-row-${item.id}`}
            >
              <td className="py-2" data-testid={`rejection-referee-${item.id}`}>
                {item.referee.fullName}
              </td>
              <td>{ROLE_LABELS[item.role]}</td>
              <td>
                {item.match.homeTeam.name} vs {item.match.awayTeam.name}
                <span className="block text-xs text-gray-700">
                  {formatInZone(item.match.kickoffAt, item.match.venue.timezone)}
                </span>
              </td>
              <td data-testid={`rejection-reason-${item.id}`}>
                {item.rejectionReasonCode ? REASON_LABELS[item.rejectionReasonCode] : ''}
                <span className="block text-xs text-gray-700">{item.rejectionComment}</span>
              </td>
              <td className="space-x-1">
                {item.allowedActions.includes('approve') && (
                  <button
                    type="button"
                    onClick={() => approve(item)}
                    data-testid={`rejection-approve-${item.id}`}
                    className="rounded border border-gray-300 px-2 py-1"
                  >
                    Aprobar
                  </button>
                )}
                {item.allowedActions.includes('deny') && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setDenying(item);
                    }}
                    data-testid={`rejection-deny-${item.id}`}
                    className="rounded border border-gray-300 px-2 py-1"
                  >
                    Denegar
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {denying && (
        <section aria-label="Denegar rechazo" className="rounded border border-gray-200 p-4">
          <h2 className="mb-3 font-semibold">Denegar el rechazo de {denying.referee.fullName}</h2>
          <DenyRejectionForm
            key={denying.id}
            assignmentId={denying.id}
            onDone={denied}
            onCancel={() => setDenying(null)}
          />
        </section>
      )}
    </main>
  );
}
