# API REST v1

Base: `/api/v1` · Swagger UI: `/api/docs` · JSON: `/api/docs-json` · Salud: `GET /health` (fuera del prefijo, sin auth).

> Estado: **borrador v0.2**.

## Convenciones

**Autenticación:** `Authorization: Bearer <accessToken>` (JWT, 15 min). El refresh token viaja en cookie `httpOnly` + `SameSite=Strict`.

**Fechas:** ISO 8601 en UTC (`2026-11-15T18:00:00Z`). Las fechas sin hora usan `YYYY-MM-DD`.

**Paginación:** `?page=1&pageSize=20` (máx. 100). Respuesta:

```json
{ "data": [ ... ], "meta": { "page": 1, "pageSize": 20, "total": 134, "totalPages": 7 } }
```

**Orden:** `?sort=kickoffAt:asc`. **Filtros** por query, según el recurso.

**Formato de error (todos los casos):**

```json
{
  "error": {
    "code": "REFEREE_NOT_AVAILABLE",
    "message": "El árbitro no tiene disponibilidad el 2026-11-15.",
    "details": [{ "field": "refereeId", "issue": "..." }],
    "requestId": "7c1f..."
  }
}
```

`details` solo aparece en 400/422 de validación. `requestId` coincide con el header `X-Request-Id` y con los logs.

## Códigos HTTP

| Código | Uso |
|---|---|
| 200 | Lectura o actualización correcta |
| 201 | Recurso creado (con header `Location`) |
| 204 | Borrado o acción sin cuerpo |
| 400 | Cuerpo/query/parámetros mal formados (falla de esquema Zod) |
| 401 | Falta token, inválido o expirado; credenciales incorrectas |
| 403 | Autenticado pero el **rol** no permite la ruta |
| 404 | No existe, o es un recurso ajeno a un árbitro (no se revela su existencia) |
| 409 | Conflicto de estado/recursos (transición inválida, traslape, duplicado, informe bloqueado) |
| 422 | Regla de negocio violada |
| 429 | Rate limit |
| 500 | Error inesperado (sin detalles internos) |

## Matriz de permisos (resumen)

`A` = Administrador · `D` = Designador · `R` = Árbitro (solo lo suyo)

| Recurso | Leer | Crear/Editar | Eliminar |
|---|---|---|---|
| users | A | A | A (desactivar) |
| referees | A, D (todos) · R (el suyo) | A · R (campos propios) | A |
| teams, venues | todos | A | A |
| matches | A, D (todos) · R (donde esté designado) | A, D | A |
| availability | A, D · R (la suya) | R (la suya) | R (la suya) |
| assignments | A, D · R (las suyas) | D, A | D, A |
| reports | A, D · R (de sus partidos) | R central | — |
| evaluations | A, D · R (las suyas) | D, A | A |
| notifications | cada quien las suyas | — | cada quien las suyas |

---

## Auth — `/auth`

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| POST | `/auth/login` | Inicia sesión | 200, 400, 401, 429 |
| POST | `/auth/refresh` | Renueva el access token (cookie) | 200, 401 |
| POST | `/auth/logout` | Revoca el refresh token | 204 |
| GET | `/auth/me` | Usuario actual | 200, 401 |

`POST /auth/login`
```json
// request
{ "email": "arbitro1@example.com", "password": "..." }
// 200
{ "accessToken": "eyJ...", "user": { "id": "…", "email": "…", "fullName": "…", "role": "REFEREE" } }
```
Mensaje genérico en 401 (no distingue "usuario no existe" de "contraseña mala"). Límite: 5 intentos por minuto por IP+correo; el sexto recibe 429 con `Retry-After`.

**Sesión:**
- El access token (JWT, 15 min) va en la respuesta y se envía como `Authorization: Bearer`. El servidor lo valida y además lee el usuario de la BD en cada petición, así que desactivar a alguien o cambiarle el rol tiene efecto inmediato.
- El refresh token es opaco, viaja solo en la cookie `refresh_token` (`HttpOnly`, `SameSite=Strict`, `Secure` en producción, `Path=/api/v1/auth`) y **se rota** en cada `/auth/refresh`.
- Reutilizar un refresh token ya rotado devuelve 401 y cierra todas las sesiones del usuario, salvo que se haya rotado hace 10 segundos o menos: esa carrera (recarga rápida, dos pestañas) se tolera y recibe un token nuevo. Un token de una sesión cerrada con logout nunca se tolera.
- Como la cookie es `SameSite=Strict`, en producción la web y la API deben compartir origen (rewrite `/api/*` de Vercel hacia Render).
- Correo y contraseña inválidos, o usuario desactivado, dan el mismo 401 `AUTH_INVALID_CREDENTIALS`.

| Código | HTTP | Cuándo |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Cuerpo, query o parámetros inválidos (`details` lista campo y motivo) |
| `AUTH_INVALID_CREDENTIALS` | 401 | Login fallido |
| `AUTH_TOKEN_MISSING` | 401 | Ruta protegida sin `Authorization` |
| `AUTH_TOKEN_INVALID` | 401 | Token manipulado, vencido o de un usuario desactivado |
| `AUTH_SESSION_INVALID` | 401 | Refresh sin cookie, expirado, revocado o reutilizado |
| `FORBIDDEN` | 403 | El rol no permite la ruta |
| `TOO_MANY_REQUESTS` | 429 | Límite de peticiones |

## Users — `/users` (solo ADMIN)

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| GET | `/users` | Lista. Filtros: `role`, `isActive`, `q` | 200, 401, 403 |
| POST | `/users` | Crea usuario | 201, 400, 403, 409 (email duplicado) |
| GET | `/users/:id` | Detalle | 200, 404 |
| PATCH | `/users/:id` | Edita rol, nombre, `isActive`. No permite dejar el sistema sin administrador activo (`LAST_ADMIN`) | 200, 400, 404, 409 |

Códigos propios de usuarios: `USER_NOT_FOUND` (404), `USER_EMAIL_TAKEN` (409) y `LAST_ADMIN` (409: no se puede desactivar ni quitar el rol al último administrador activo). Al desactivar a un usuario se revocan sus sesiones.

## Referees — `/referees`

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| GET | `/referees` | Lista (A, D). Filtros: `categoryId`, `licenseValid=true|false`, `q` (nombre, correo o licencia) | 200, 400, 403 (R) |
| GET | `/referees/me` | Mi perfil (solo R) | 200, 403, 404 |
| POST | `/referees` | Crea perfil para un usuario `REFEREE` (A) | 201, 400, 403, 404, 409, 422 |
| GET | `/referees/:id` | Detalle. Un árbitro solo ve el suyo; el de otro responde 404 | 200, 400, 404 |
| PATCH | `/referees/:id` | Edita (A todo; R solo `phone`, el resto da 403; D no edita) | 200, 400, 403, 404, 409 |
| GET | `/referees/:id/conflicts` | Conflictos de interés (A, D; R solo los suyos) | 200, 404 |
| POST | `/referees/:id/conflicts` | Declara conflicto `{ teamId, reason }` (A, o R sobre sí mismo; `reason` ≥ 10 caracteres) | 201, 400, 403, 404, 409 |
| DELETE | `/referees/:id/conflicts/:conflictId` | Retira conflicto (solo A: el árbitro declara, pero no puede retirar, para que no esquive partidos) | 204, 403, 404 |

La respuesta de un árbitro incluye `category { id, name, level }`, `licenseExpiresOn` (`YYYY-MM-DD`), `licenseStatus` (`VALID`, `EXPIRING` si vence en menos de 30 días, `EXPIRED`) y `licenseDaysRemaining`. Vence el día indicado: ese mismo día aún es `EXPIRING`, no `EXPIRED`. Las fechas se comparan en UTC por ahora; la regla R3 usará la zona horaria de la sede.

Códigos propios: `REFEREE_NOT_FOUND` y `REFEREE_PROFILE_NOT_FOUND` (404), `CATEGORY_NOT_FOUND` (404), `TEAM_NOT_FOUND` (404), `CONFLICT_NOT_FOUND` (404), `USER_NOT_REFEREE` (422), `REFEREE_PROFILE_EXISTS` (409), `LICENSE_NUMBER_TAKEN` (409), `CONFLICT_ALREADY_DECLARED` (409). Un árbitro que pide un perfil o conflicto ajeno recibe 404, no 403.

```json
// POST /referees  (A)
{ "userId": "…", "categoryId": 2, "licenseNumber": "LIC-0042", "licenseExpiresOn": "2027-06-30", "phone": "+52 55 0000 0000" }
```

## Catálogos — `/categories`, `/teams`, `/venues`

| Método | Ruta | Códigos |
|---|---|---|
| GET | `/categories` | 200 (cualquier usuario autenticado; de menor a mayor nivel) |
| GET / POST | `/teams` | 200 (cualquier usuario autenticado; filtro `q`) / 201, 400, 403, 409 `TEAM_NAME_TAKEN` (POST solo A) |
| GET / PATCH / DELETE | `/teams/:id` | 200 / 204, 404 `TEAM_NOT_FOUND`, 409 `RESOURCE_IN_USE` (equipo con conflictos declarados o, más adelante, con partidos). PATCH y DELETE solo A |
| GET / POST | `/venues` | 200 (cualquier usuario autenticado; filtro `q`) / 201, 400 (zona horaria IANA inválida), 403, 409 `VENUE_ALREADY_EXISTS` (mismo nombre en la misma ciudad; POST solo A) |
| GET / PATCH / DELETE | `/venues/:id` | 200 / 204, 404 `VENUE_NOT_FOUND`, 409 `RESOURCE_IN_USE` (sede con partidos). PATCH y DELETE solo A |

## Matches — `/matches`

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| GET | `/matches` | Lista (A, D). Filtros: `status`, `categoryId`, `teamId` (local o visitante), `venueId`, `from` (incluido), `to` (excluido), `sort=kickoffAt:asc\|desc`. Los árbitros no listan partidos: ven los suyos a través de `GET /assignments` | 200, 400, 403 |
| POST | `/matches` | Crea (A, D). Estado `SCHEDULED`. `kickoffAt` debe ser futuro | 201, 400, 403, 404, 422 |
| GET | `/matches/:id` | Detalle (A, D). La terna se consulta en `GET /matches/:id/assignments` | 200, 400, 403, 404 |
| PATCH | `/matches/:id` | Edita fecha, sede, categoría o equipos (A, D; solo `SCHEDULED`/`ASSIGNED`). Con terna asignada se revalida entera (R1–R5) y, si algo falla, no cambia nada | 200, 400, 403, 404, 409 `MATCH_NOT_EDITABLE` o `ASSIGNMENT_OVERLAP`, 422 (incluye los códigos de R1, R3, R4 y R5) |
| DELETE | `/matches/:id` | Solo `SCHEDULED` y sin ninguna designación registrada (solo A) | 204, 403, 404, 409 `MATCH_NOT_DELETABLE` |
| POST | `/matches/:id/confirm` | Ver [Assignments](#assignments): `ASSIGNED → CONFIRMED` (R6) | 200, 403, 404, 409, 422 |
| POST | `/matches/:id/start` | `CONFIRMED → IN_PROGRESS`, desde 30 minutos antes del inicio | 200, 403, 404, 409, 422 `MATCH_TOO_EARLY` |
| POST | `/matches/:id/suspend` | `IN_PROGRESS → SUSPENDED` `{ reason }` (≥ 10 caracteres) | 200, 400, 403, 404, 409 |
| POST | `/matches/:id/resume` | `SUSPENDED → IN_PROGRESS` (el motivo de la suspensión se limpia) | 200, 403, 404, 409 |
| POST | `/matches/:id/finish` | `IN_PROGRESS` o `SUSPENDED → FINISHED` `{ homeScore, awayScore }` (enteros de 0 a 99) | 200, 400, 403, 404, 409 |

```json
// POST /matches
{ "homeTeamId": "…", "awayTeamId": "…", "venueId": "…", "categoryId": 2, "kickoffAt": "2026-11-15T18:00:00Z" }
// 422 si homeTeamId == awayTeamId (code SAME_TEAM)
```

`kickoffAt` es un instante ISO 8601 **con zona** (`Z` o desfase, p. ej. `+02:00`); la API lo guarda y devuelve en UTC. Sin zona responde 400. La interfaz muestra la hora en la zona horaria de la **sede**.

**Respuesta de un partido:** `homeTeam`, `awayTeam`, `venue { id, name, city, timezone }`, `category`, `kickoffAt`, `status`, `homeScore`, `awayScore`, `suspensionReason` y **`allowedActions`**. Ese arreglo lo calcula el servidor según el estado y el rol (`edit`, `assign`, `delete`, `confirm`, `start`, `suspend`, `resume`, `finish`; `assign` indica que se puede designar y lleva a la pantalla de la terna, no a un endpoint) y es lo que la interfaz usa para mostrar botones, así no duplica la máquina de estados. El servidor valida igualmente cada acción.

| Código | HTTP | Cuándo |
|---|---|---|
| `SAME_TEAM` | 422 | Local y visitante son el mismo equipo |
| `MATCH_IN_PAST` | 422 | `kickoffAt` no es futuro (al crear o al editarlo) |
| `MATCH_TOO_EARLY` | 422 | `start` con más de 30 minutos de anticipación |
| `INVALID_STATE_TRANSITION` | 409 | La acción no aplica al estado actual; `details` trae `action`, `from` y `to` |
| `MATCH_NOT_EDITABLE` | 409 | Editar un partido que no está `SCHEDULED` ni `ASSIGNED` |
| `MATCH_NOT_DELETABLE` | 409 | Eliminar un partido que no está `SCHEDULED` |
| `MATCH_NOT_FOUND`, `VENUE_NOT_FOUND`, `TEAM_NOT_FOUND`, `CATEGORY_NOT_FOUND` | 404 | El recurso no existe |

Cada acción valida desde qué estados es válida (`start` solo desde `CONFIRMED`, `resume` solo desde `SUSPENDED`, `finish` desde `IN_PROGRESS` o `SUSPENDED`), no solo que la transición exista: así `finish` no puede reabrir un informe (R10) ni `resume` saltarse el inicio. Dos acciones simultáneas sobre el mismo partido: una gana y la otra recibe 409.
Las transiciones son **acciones explícitas** (`/confirm`, `/start`, `/suspend`, `/resume`, `/finish`), no un `PATCH status` libre. Así cada una tiene su regla y su prueba. `/start`, `/suspend`, `/resume` y `/finish` las ejecutan **designador o administrador** (un árbitro recibe 403).

## Availability — `/referees/:id/availability`

Disponibilidad **por día completo** (sin franjas): un registro por árbitro y fecha. **Sin registro equivale a no disponible**: R1 exige un registro con `isAvailable = true`. `:id` es el id del perfil de árbitro (`GET /referees/me`) y `:date` una fecha real `YYYY-MM-DD`.

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| GET | `/referees/:id/availability` | Lista ordenada por fecha. Filtros `from` y `to` (`YYYY-MM-DD`, ambos incluidos). Lee A, D y el propio árbitro | 200, 400, 401, 404 |
| PUT | `/referees/:id/availability/:date` | Crea (201) o reemplaza (200) `{ isAvailable, note? }`. Idempotente. **Solo el árbitro dueño** (A y D reciben 403) | 200, 201, 400, 401, 403, 404, 422 |
| DELETE | `/referees/:id/availability/:date` | Borra el registro. Solo el árbitro dueño | 204, 400, 401, 403, 404, 422 |

```json
// PUT /referees/:id/availability/2027-01-15
{ "isAvailable": true, "note": "Solo por la tarde" }
// 200 / 201
{ "date": "2027-01-15", "isAvailable": true, "note": "Solo por la tarde", "updatedAt": "…" }

// GET → 200
{
  "data": [ { "date": "2027-01-15", "isAvailable": true, "note": "Solo por la tarde", "updatedAt": "…" } ],
  "meta": { "writableFrom": "2026-12-31", "writableTo": "2027-03-31" }
}
```

`meta.writableFrom` y `meta.writableTo` son la ventana en la que hoy se puede escribir (hoy y hoy + 90 días, en UTC). La calcula el servidor y la interfaz la usa para dibujar el calendario, sin repetir la regla.

- `note` es opcional (máximo 200 caracteres). Como `PUT` **reemplaza** el registro, omitir `note` la borra.
- **Rango permitido para escribir o borrar:** desde **hoy** hasta **hoy + 90 días**, ambos incluidos. "Hoy" es la fecha en **UTC**, igual que la vigencia de la licencia (R3). Límite conocido: por la tarde en El Salvador (UTC-6) ya es "mañana" en UTC, así que el día local de hoy puede rechazarse como pasado.
- Los días pasados **no se modifican ni se borran** (son historial), pero `GET` los devuelve.
- Un árbitro que pide la disponibilidad de otro recibe 404 `REFEREE_NOT_FOUND`, igual que con su perfil.
- Pendiente para `feature/assignments`: al quitar o cambiar a "no disponible" un día con designación activa, notificar al designador (HU-011).

| Código | HTTP | Cuándo |
|---|---|---|
| `AVAILABILITY_DATE_IN_PAST` | 422 | `PUT` o `DELETE` sobre una fecha anterior a hoy (UTC) |
| `AVAILABILITY_DATE_TOO_FAR` | 422 | `PUT` sobre una fecha a más de 90 días de hoy |
| `AVAILABILITY_NOT_FOUND` | 404 | `DELETE` de un día sin registro |
| `REFEREE_NOT_FOUND` | 404 | El árbitro no existe, o es de otra persona y quien llama es árbitro |
| `VALIDATION_ERROR` | 400 | Fecha con formato o calendario inválido (`2027-02-30`), `isAvailable` ausente o no booleano, `note` de más de 200 caracteres, `from` posterior a `to` |

## Assignments

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| GET | `/matches/:id/assignments` | Todas las designaciones del partido, con el árbitro y `allowedActions` (A, D). Un árbitro solo la ve si tiene una designación en ese partido; si no, 404 | 200, 400, 404 |
| GET | `/matches/:id/eligible-referees` | (A, D) Todos los árbitros con `eligible` y la lista de `violations` (`code`, `message`). Mismas reglas que al designar (HU-023) | 200, 400, 403, 404 |
| POST | `/matches/:id/assignments` | Designa `{ refereeId, role }` (A, D) | 201, 400, 403, 404, **409**, **422** |
| POST | `/matches/:id/confirm` | `ASSIGNED → CONFIRMED` (A, D). Exige los 4 roles aceptados (R6) | 200, 400, 403, 404, 409, 422 `CREW_INCOMPLETE` |
| DELETE | `/assignments/:id` | Retira una designación activa (A, D); pasa a `CANCELLED` | 204, 400, 403, 404, 409 |
| GET | `/assignments` | Mis designaciones (R) o todas (A, D). Filtros: `status`, `refereeId`, `matchId`, `from`, `to` (rango de `kickoffAt`, `to` excluido), `sort=kickoffAt:asc\|desc`, paginado. Un árbitro que pide el `refereeId` de otro recibe 404 `REFEREE_NOT_FOUND` | 200, 400, 404 |
| POST | `/assignments/:id/accept` | Solo el árbitro designado (R). Desde `PENDING` | 200, 403, 404, 409 |
| POST | `/assignments/:id/reject` | Solo el árbitro designado (R). `{ reasonCode, comment }`; el comentario, recortado, ≥ 10 caracteres. Vale desde `PENDING` o `ACCEPTED`. Con ≥ 24 h de anticipación → `REJECTED`; con < 24 h → `REJECTION_REQUESTED` | 200, 400, 403, 404, 409, 422 `REJECTION_REASON_REQUIRED` |
| POST | `/assignments/:id/rejection/approve` | Solo ADMIN: `REJECTION_REQUESTED → REJECTED` | 200, 403, 404, 409 |
| POST | `/assignments/:id/rejection/deny` | Solo ADMIN: vuelve a `PENDING` o `ACCEPTED`. `{ comment }` (≥ 10 caracteres) | 200, 400, 403, 404, 409, 422 `DENIAL_COMMENT_REQUIRED` |

Un árbitro que responde la designación de **otro** recibe 403 (R8); una designación que no existe, 404 `ASSIGNMENT_NOT_FOUND`. Los códigos de motivo son `ILLNESS`, `INJURY`, `PERSONAL`, `WORK`, `TRAVEL` y `OTHER`; uno fuera de la lista da 400 `VALIDATION_ERROR`. La respuesta de una designación incluye `id`, `role`, `status`, `referee`, `match` (resumen), `rejectionReasonCode`, `rejectionComment`, `decisionComment`, `respondedAt` y `allowedActions` (qué botones puede mostrar cada rol; el servidor valida igual).

```json
// POST /matches/:id/assignments
{ "refereeId": "…", "role": "CENTER" }

// 422 – ejemplo
{ "error": { "code": "LICENSE_EXPIRED", "message": "La licencia venció el 2026-10-01.", "requestId": "…" } }
// 409 – ejemplo
{ "error": { "code": "ASSIGNMENT_OVERLAP", "message": "…", "details": [{ "conflictingMatchId": "…" }], "requestId": "…" } }
```

Códigos de error posibles al designar: `MATCH_NOT_FOUND`, `REFEREE_NOT_FOUND` (404) · `ROLE_ALREADY_TAKEN`, `REFEREE_ALREADY_IN_MATCH`, `REFEREE_ALREADY_REJECTED`, `ASSIGNMENT_OVERLAP`, `INVALID_STATE_TRANSITION`, `CONCURRENT_MODIFICATION` (409) · `LICENSE_EXPIRED`, `CATEGORY_TOO_LOW`, `CONFLICT_OF_INTEREST`, `REFEREE_NOT_AVAILABLE` (422). Se evalúan en el orden de `reglas-de-negocio.md` y se devuelve el primero.

```json
// GET /matches/:id/eligible-referees
{ "data": [
  { "referee": { "id": "…", "fullName": "…", "category": { "id": 2, "name": "Regional", "level": 2 }, "licenseExpiresOn": "2027-06-30" },
    "eligible": false,
    "violations": [{ "code": "REFEREE_NOT_AVAILABLE", "message": "…" }] }
] }
```

> Las **notificaciones** que los docs asocian a estas acciones (HU-014, HU-015, HU-022, HU-024, HU-036) llegan con `feature/notifications`; esta rama no las genera. El registro de **auditoría** (`audit_log`) llega con `feature/reports`.

## Reports

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| GET | `/matches/:id/report` | Informe con eventos | 200, 403, 404 |
| PUT | `/matches/:id/report` | Crea/actualiza borrador `{ summary }` (solo central; partido en `CONFIRMED` o posterior) | 200, 201, 403, 409 |
| POST | `/matches/:id/report/events` | Agrega evento (solo central, informe no enviado) | 201, 400, 403, 409 |
| PATCH | `/matches/:id/report/events/:eventId` | Edita evento | 200, 403, 409 (`REPORT_LOCKED`) |
| DELETE | `/matches/:id/report/events/:eventId` | Elimina evento | 204, 403, 409 |
| POST | `/matches/:id/report/submit` | Envía y bloquea (R9) | 200, 403, 409, 422 |
| POST | `/matches/:id/report/reopen` | `{ reason }` (≥ 10 caracteres), solo ADMIN (R10) | 200, 403, 409, 422 |
| GET | `/matches/:id/report/history` | Auditoría del informe (A) | 200, 403 |

```json
// POST …/report/events
{ "type": "YELLOW_CARD", "minute": 34, "teamId": "…", "playerName": "J. Pérez", "playerNumber": 8, "description": "Juego brusco" }
```

## Evaluations

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| POST | `/matches/:id/evaluations` | `{ refereeId, rulesApplication, positioning, gameControl, discipline, communication, fitness, comments }`, cada criterio de 1 a 10 (D, A). `overallScore` es el promedio, calculado por el servidor. Solo si el partido está `FINISHED` o `REPORT_SUBMITTED` y el árbitro participó (si no, 422 `REFEREE_NOT_IN_MATCH`) | 201, 400, 403, 409 (duplicada), 422 |
| GET | `/evaluations` | Filtros: `refereeId`, `matchId`, `from`, `to` | 200 |
| PATCH | `/evaluations/:id` | Edita (se audita) | 200, 403, 404 |
| DELETE | `/evaluations/:id` | Solo A (se audita) | 204 |

## Stats

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/stats/referees/:id` | Partidos dirigidos, tarjetas, promedio de evaluación, tasa de rechazo |
| GET | `/stats/overview` | (A, D) Partidos por estado, árbitros sin designaciones, informes pendientes |

Ambos aceptan `from` y `to`. Un partido cuenta como "dirigido" cuando está `FINISHED` o posterior; goles y tarjetas se toman del informe cuando existe. Respuesta 200; 403 si un árbitro consulta a otro.

## Notifications

| Método | Ruta | Descripción | Códigos |
|---|---|---|---|
| GET | `/notifications` | Las mías. Filtro `unread=true` | 200 |
| POST | `/notifications/:id/read` | Marca como leída | 204, 404 |
| POST | `/notifications/read-all` | Marca todas | 204 |

Se generan en el servicio al: crear designación, aceptar/rechazar, retirar, confirmar partido, enviar/reabrir informe.

## Health

`GET /health` → 200 `{ "status": "ok", "db": "up", "version": "…", "uptime": 123 }`; 503 si la BD no responde.

## Resultados en vivo (opcional, `feature/live-scores`)

No forma parte del núcleo. Un puerto `LiveScoreProvider` permite conectar una API externa (por elegir, con plan gratuito) que dispare las mismas transiciones (`start`, `suspend`, `resume`, `finish`) que hoy ejecuta un designador o administrador. En staging y en las pruebas se usa un proveedor falso para que los tests sean deterministas. Flashscore no ofrece API pública oficial, así que no se considera.

## Endpoints solo para entornos no productivos

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/test-support/reset` | Re-ejecuta el seed. Responde 404 si `NODE_ENV=production`. Protegido por header secreto |
