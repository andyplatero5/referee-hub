import { useState, type FormEvent } from 'react';
import { apiPost, errorMessage } from '../api/client';
import type { Assignment, RejectionReason } from '../api/types';
import { REASON_LABELS } from '../lib/assignments';

const field = 'w-full rounded border border-gray-300 px-3 py-2';

/**
 * El árbitro rechaza o se retira de una designación. El servidor decide si el rechazo es
 * inmediato o queda por aprobar (24 h) y valida el comentario; aquí solo se muestra su respuesta.
 */
export function RejectForm({
  assignment,
  onDone,
  onCancel,
}: {
  assignment: Assignment;
  onDone: (result: Assignment) => void;
  onCancel: () => void;
}) {
  const [reasonCode, setReasonCode] = useState<RejectionReason | ''>('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!reasonCode) {
      setError('Elige un motivo.');
      return;
    }
    setBusy(true);
    try {
      onDone(
        await apiPost<Assignment>(`/assignments/${assignment.id}/reject`, { reasonCode, comment }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Rechazar designación"
      data-testid="reject-form"
      className="space-y-3"
    >
      <div>
        <label htmlFor="reject-reason" className="mb-1 block text-sm font-medium">
          Motivo
        </label>
        <select
          id="reject-reason"
          value={reasonCode}
          onChange={(event) => setReasonCode(event.target.value as RejectionReason | '')}
          data-testid="reject-reason"
          className={field}
        >
          <option value="">Elige un motivo</option>
          {Object.entries(REASON_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="reject-comment" className="mb-1 block text-sm font-medium">
          Comentario (mínimo 10 caracteres)
        </label>
        <textarea
          id="reject-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={3}
          data-testid="reject-comment"
          className={field}
        />
      </div>
      {error && (
        <p role="alert" data-testid="reject-error" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          data-testid="reject-submit"
          className="rounded bg-red-700 px-3 py-2 text-white disabled:opacity-60"
        >
          Rechazar designación
        </button>
        <button
          type="button"
          onClick={onCancel}
          data-testid="reject-cancel"
          className="rounded border border-gray-300 px-3 py-2"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
