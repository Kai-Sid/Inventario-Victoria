# Menajería y mobiliario

Los artículos reutilizables no usan el stock de cocina. Un despacho es un documento propio (`dispatches`) ligado a un evento existente. Los insumos consumibles siguen en movimientos de cocina.

## Disponible

El disponible no se guarda ni se acepta desde el cliente. Cada lectura lo calcula:

`disponible = total registrado − reservado − despachado pendiente de devolución − en reparación − dado de baja`

| Operación | Efecto |
| --- | --- |
| Alta | El total queda disponible. Reservado, despachado, reparación y baja empiezan en cero. |
| Preparar borrador | Reserva la cantidad. El disponible baja. |
| Confirmar salida | La reserva pasa a despachado. El disponible sigue reducido hasta la devolución en buen estado. |
| Devolución en buen estado | Sale de despachado y vuelve al disponible. |
| Devolución dañada | Sale de despachado y entra en reparación. No vuelve al disponible. |
| Pérdida confirmada | Sale de despachado y pasa a baja. Exige motivo y responsable. Una devolución incompleta no crea la pérdida. |
| Liberar reparación | Sale de reparación y vuelve al disponible. |
| Corrección | Reclasifica cantidades ya conciliadas. La suma de los ajustes es cero y queda auditada. No borra la devolución. |

Pendiente de una línea = despachado − buen estado − dañado − perdido.

El despacho queda en devolución parcial mientras haya pendiente. Se cierra solo cuando el pendiente es cero. Cerrar conserva el historial. Un despacho confirmado no se edita ni se elimina.

Hay dos controles:

- **Por cantidad:** sillas, platos, vasos y piezas equivalentes. Se mueven enteros, sin decimales.
- **Identificación individual:** cada equipo tiene código propio. La cantidad sale de esos identificadores y el servidor no acepta un total escrito a mano.

## Concurrencia

Cada caso de uso corre dentro de `runTransaction`. En memoria las transacciones se ejecutan en serie y, si fallan, no se conservan los cambios. La misma `operationId` devuelve el resultado ya guardado y no aplica el movimiento otra vez. Otra `operationId` sobre un despacho ya confirmado, o una devolución que supera lo pendiente, se rechaza.

El usuario que registra la operación es el de la sesión. Las cantidades se contrastan con el despacho y el artículo guardados, no con un disponible enviado por el navegador.

## Permisos

Consulta y cocina pueden ver el catálogo, los despachos y el material del evento. No crean artículos, no despachan, no devuelven ni corrigen. Almacén y administración sí. La auditoría de estas operaciones la ven almacén y administración.

## Endpoints

Todos exigen sesión, salvo que se indique lo contrario. Las escrituras llevan `operationId` de 8 a 80 caracteres.

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/api/asset-meta` | Categorías, modos, unidades y estados |
| GET | `/api/assets` | Catálogo. Filtros `q`, `category`, `controlMode`, `active` |
| GET | `/api/assets/:id` | Detalle con disponible calculado |
| POST | `/api/assets` | Alta |
| PATCH | `/api/assets/:id` | Edición de ficha o total autorizado |
| POST | `/api/assets/:id/release-repair` | Liberar reparación |
| GET | `/api/dispatches` | Lista. Filtros `q`, `status`, `eventId` |
| POST | `/api/dispatches` | Preparar borrador y reservar |
| GET | `/api/dispatches/:id` | Detalle, devoluciones y correcciones |
| PATCH | `/api/dispatches/:id` | Editar solo un borrador |
| GET | `/api/dispatches/:id/availability` | Comprobar si la reserva del borrador sigue vigente |
| POST | `/api/dispatches/:id/issue` | Confirmar la salida una sola vez |
| POST | `/api/dispatches/:id/cancel` | Anular un borrador y liberar la reserva |
| POST | `/api/dispatches/:id/returns` | Devolución parcial o completa |
| POST | `/api/dispatches/:id/close` | Cerrar cuando no queda pendiente |
| POST | `/api/dispatches/:id/corrections` | Corrección auditada |
| POST | `/api/logistics/availability` | Verificar una lista antes de guardar |
| GET | `/api/logistics/movements` | Historial. Filtros `q`, `eventId`, `assetId`, `action` |
| GET | `/api/events/:id/logistics` | Material, despachos y movimientos del evento |
| POST | `/api/events/:id/logistics/availability` | Disponibilidad para ese evento |

La auditoría registra `asset.create`, `asset.update`, `asset.repair_release`, `dispatch.prepare`, `dispatch.issue`, `dispatch.return`, `dispatch.damage`, `dispatch.loss`, `dispatch.correct` y `dispatch.close`.
