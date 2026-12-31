import { useState } from 'react';
import { apiDelete, apiPut, errorMessage } from '../api/client';
import type { AvailabilityDay, AvailabilityList } from '../api/types';
import { useApiData } from '../api/useApiData';
import { datesBetween, formatDay, formatMonth, monthOf } from '../lib/calendar';

const field = 'w-full rounded border border-gray-300 px-2 py-1';

interface DayRowProps {
  date: string;
  entry: AvailabilityDay | undefined;
  readOnly: boolean;
  busy: boolean;
  onSave: (date: string, isAvailable: boolean, note: string) => void;
  onClear: (date: string) => void;
}

function statusLabel(entry: AvailabilityDay | undefined): string {
  if (!entry) return 'Sin declarar';
  return entry.isAvailable ? 'Disponible' : 'No disponible';
}

function DayRow({ date, entry, readOnly, busy, onSave, onClear }: DayRowProps) {
  const [note, setNote] = useState(entry?.note ?? '');
  const label = formatDay(date);

  return (
    <tr className="border-b" data-testid={`availability-day-${date}`}>
      <th scope="row" className="py-2 pr-3 text-left font-medium">
        {label}
      </th>
      <td className="pr-3" data-testid={`availability-status-${date}`}>
        {statusLabel(entry)}
      </td>
      <td className="pr-3">
        {readOnly ? (
          <span data-testid={`availability-note-${date}`}>{entry?.note ?? ''}</span>
        ) : (
          <input
            value={note}
            maxLength={200}
            onChange={(event) => setNote(event.target.value)}
            aria-label={`Nota para ${label}`}
            data-testid={`availability-note-${date}`}
            className={field}
          />
        )}
      </td>
      {!readOnly && (
        <td className="whitespace-nowrap py-1">
          <button
            type="button"
            disabled={busy}
            aria-pressed={entry?.isAvailable === true}
            onClick={() => onSave(date, true, note)}
            data-testid={`availability-yes-${date}`}
            className="mr-1 rounded border border-gray-300 px-2 py-1 aria-pressed:bg-green-100"
          >
            Disponible
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={entry?.isAvailable === false}
            onClick={() => onSave(date, false, note)}
            data-testid={`availability-no-${date}`}
            className="mr-1 rounded border border-gray-300 px-2 py-1 aria-pressed:bg-red-100"
          >
            No disponible
          </button>
          <button
            type="button"
            disabled={busy || !entry}
            onClick={() => onClear(date)}
            data-testid={`availability-clear-${date}`}
            className="rounded border border-gray-300 px-2 py-1 disabled:opacity-50"
          >
            Quitar
          </button>
        </td>
      )}
    </tr>
  );
}

type Feedback = { kind: 'saved' | 'error'; text: string };

/**
 * Calendario de disponibilidad por día completo. La ventana de fechas la decide el servidor
 * (`meta.writableFrom/To`); aquí solo se dibuja y se muestran los errores que él devuelve.
 */
export function AvailabilityCalendar({
  refereeId,
  readOnly = false,
}: {
  refereeId: string;
  readOnly?: boolean;
}) {
  const path = `/referees/${refereeId}/availability`;
  const list = useApiData<AvailabilityList>(path);
  const [month, setMonth] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busyDate, setBusyDate] = useState<string | null>(null);

  async function run(date: string, action: () => Promise<unknown>, success: string) {
    setBusyDate(date);
    setFeedback(null);
    try {
      await action();
      setFeedback({ kind: 'saved', text: success });
      list.reload();
    } catch (caught) {
      setFeedback({ kind: 'error', text: errorMessage(caught) });
    } finally {
      setBusyDate(null);
    }
  }

  const save = (date: string, isAvailable: boolean, note: string) =>
    run(
      date,
      () => apiPut(`${path}/${date}`, { isAvailable, note }),
      `Guardado: ${formatDay(date)}.`,
    );
  const clear = (date: string) =>
    run(date, () => apiDelete(`${path}/${date}`), `Quitado: ${formatDay(date)}.`);

  if (list.error != null) {
    return (
      <p role="alert" data-testid="availability-error" className="text-red-700">
        {errorMessage(list.error)}
      </p>
    );
  }
  if (!list.data) return <p data-testid="availability-loading">Cargando disponibilidad…</p>;

  const { writableFrom, writableTo } = list.data.meta;
  const windowDays = datesBetween(writableFrom, writableTo);
  const months = [...new Set(windowDays.map(monthOf))];
  const selected = month && months.includes(month) ? month : monthOf(writableFrom);
  const days = windowDays.filter((date) => monthOf(date) === selected);
  const byDate = new Map(list.data.data.map((item) => [item.date, item]));

  return (
    <section aria-labelledby="availability-calendar-title">
      <h2 id="availability-calendar-title" className="sr-only">
        Calendario de disponibilidad
      </h2>
      <div className="mb-4 max-w-xs">
        <label htmlFor="availability-month" className="mb-1 block text-sm font-medium">
          Mes
        </label>
        <select
          id="availability-month"
          value={selected}
          onChange={(event) => {
            setMonth(event.target.value);
            setFeedback(null);
          }}
          data-testid="availability-month"
          className="w-full rounded border border-gray-300 px-3 py-2"
        >
          {months.map((item) => (
            <option key={item} value={item}>
              {formatMonth(item)}
            </option>
          ))}
        </select>
      </div>

      {feedback?.kind === 'error' && (
        <p role="alert" data-testid="availability-error" className="mb-3 text-sm text-red-700">
          {feedback.text}
        </p>
      )}
      {feedback?.kind === 'saved' && (
        <p role="status" data-testid="availability-saved" className="mb-3 text-sm text-green-700">
          {feedback.text}
        </p>
      )}

      <table className="w-full text-left text-sm" data-testid="availability-table">
        <caption className="sr-only">Disponibilidad de {formatMonth(selected)}</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2">
              Día
            </th>
            <th scope="col">Estado</th>
            <th scope="col">Nota</th>
            {!readOnly && (
              <th scope="col">
                <span className="sr-only">Acciones</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {days.map((date) => {
            const entry = byDate.get(date);
            return (
              <DayRow
                key={`${date}-${entry?.updatedAt ?? 'sin-registro'}`}
                date={date}
                entry={entry}
                readOnly={readOnly}
                busy={busyDate === date}
                onSave={save}
                onClear={clear}
              />
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
