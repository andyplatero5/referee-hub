import { useState, type FormEvent } from 'react';
import { apiPost, errorMessage } from '../api/client';

const field = 'w-full rounded border border-gray-300 px-3 py-2';

/** El administrador deniega un rechazo tardío con un comentario; el servidor valida su longitud. */
export function DenyRejectionForm({
  assignmentId,
  onDone,
  onCancel,
}: {
  assignmentId: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiPost(`/assignments/${assignmentId}/rejection/deny`, { comment });
      onDone();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Denegar rechazo"
      data-testid="deny-form"
      className="space-y-3"
    >
      <div>
        <label htmlFor="deny-comment" className="mb-1 block text-sm font-medium">
          Motivo de la denegación (mínimo 10 caracteres)
        </label>
        <textarea
          id="deny-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={3}
          data-testid="deny-comment"
          className={field}
        />
      </div>
      {error && (
        <p role="alert" data-testid="deny-error" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          data-testid="deny-submit"
          className="rounded bg-green-700 px-3 py-2 text-white disabled:opacity-60"
        >
          Denegar rechazo
        </button>
        <button
          type="button"
          onClick={onCancel}
          data-testid="deny-cancel"
          className="rounded border border-gray-300 px-3 py-2"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
