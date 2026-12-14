# Modelo de datos

Las colecciones viven en un proyecto Firebase exclusivo de Victoria Inventario. El navegador no las modifica: `firestore.rules` niega todo acceso del cliente. El API usa Firebase Admin dentro de transacciones. `DATA_STORE=memory` no lee ni escribe esas colecciones. Pasar a Firestore no copia la memoria ni reemplaza documentos ya guardados.

## Entidades

- **Usuario**: nombre, correo, rol (`admin`, `almacen`, `cocina`, `consulta`) y hash de contraseña.
- **Categoría**: nombre, tipo `ingredient` o `dish`, activa o no.
- **Insumo**: código, nombre, categoría, unidad base (`g`, `ml` o `und`), existencias, reservado, mínimo, costo promedio, proveedor opcional, ubicación opcional y estado.
- **Plato**: código, nombre, categoría, descripción, porciones de referencia y líneas de insumo.
- **Evento**: código, nombre, cliente, fecha, asistentes, platos con porciones, estado, requerimientos, consumo real y responsable.
- **Movimiento**: insumo, tipo, cantidad, unidad base, fecha, motivo, evento, usuario, documento y `operationId`.
- **Operación**: clave de idempotencia. Reintentar el mismo identificador no vuelve a aplicar el cambio.
- **Compensación**: vincula un movimiento original con su corrección. El original no se edita ni se borra.
- **Auditoría**: actor, acción, entidad y resumen.

## Relaciones

Un insumo pertenece a una categoría. Una línea de receta apunta a un insumo y guarda la cantidad ya convertida a la unidad base. Un evento guarda copias del nombre del plato y, al reservar, la cantidad y el costo de cada insumo. Esas copias no siguen los cambios posteriores de la receta ni del precio.

## Estados del evento

`draft` → `planned` → `reserved` → `in_preparation` → `consumed`

Desde `planned` se puede volver a `draft`. Desde `reserved` o `in_preparation` se puede liberar la reserva y regresar a `planned`, o cancelar. `consumed` y `cancelled` no se revierten de estado: una corrección de stock es un movimiento compensatorio.

## Cómo se calculan las cantidades

Disponible = existencias − reservado.

Para cada línea de receta:

`requerido = cantidad de referencia × (porciones pedidas / porciones de referencia)`

Si varios platos usan el mismo insumo, las cantidades se suman una sola vez en la unidad base. No se convierte masa a volumen.

Al reservar, el evento toma todo el requerimiento o no reserva nada. El faltante es `max(0, previsto − (existencias − reservado por otros eventos))`.

Al consumir, la cantidad real puede diferir. Si difiere, el motivo es obligatorio. El máximo consumible es el disponible más lo reservado por ese evento. Luego las existencias bajan en lo real y la reserva de ese evento vuelve a cero.

## Valorización

Método: costo promedio ponderado.

`nuevo costo = (existencias × costo actual + entrada × costo de compra) / (existencias + entrada)`

El valor del inventario es existencias físicas × costo promedio. Incluye lo reservado porque sigue en almacén. Cada movimiento guarda el costo aplicado. La reserva guarda una copia para el costo planificado del evento. El consumo guarda el costo vigente en ese instante. Cambiar el precio después no reescribe esos documentos.

## Menajería

Colecciones propias: `assets`, `dispatches`, `assetReturns`, `assetCorrections` y `logisticsMovements`. No comparten la unidad base de los alimentos ni los movimientos de cocina.

Un artículo guarda total, reservado, despachado pendiente, reparación y baja. El disponible se calcula y no se escribe. El control es por cantidad o por equipo identificado. Un despacho apunta a un evento, reserva al prepararse y pasa a despachado al confirmarse. Las devoluciones, daños, pérdidas y correcciones son documentos nuevos. Las reglas y los endpoints están en [menajeria.md](menajeria.md).

## Extensión prevista

Proveedores y compras usarán otra colección (`purchases`) y el mismo mecanismo de operación, transacción y auditoría.
