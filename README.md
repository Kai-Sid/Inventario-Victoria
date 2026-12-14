# Victoria Inventario

Aplicación independiente para el inventario de cocina de Victoria Catering & Eventos.

Este directorio estaba vacío al empezar. No contiene ni modifica AsistenciaVictoria, sus credenciales, su Firestore ni su despliegue en Render.

## Qué incluye esta etapa

- Panel, insumos, categorías, unidades, platos, eventos, movimientos, reportes, usuarios y auditoría.
- Menajería, despachos, devoluciones y movimientos logísticos. El detalle está en [docs/menajeria.md](docs/menajeria.md).
- Proveedores queda reservado en la navegación. No está implementado.
- El API valida stock, recetas, unidades y permisos. El navegador no escribe en Firestore.
- Sin credenciales de Firebase el API usa memoria local y no abre conexión.

## Requisitos

Node.js 20 o superior.

```bash
npm install
copy .env.example .env
npm test
npm run dev
```

- Interfaz: Vite la muestra al iniciar. Empieza en http://localhost:5180 y, si ese puerto está ocupado, usa el siguiente libre hasta el 5199.
- API: http://localhost:4002/api/health

El usuario inicial sale de `ADMIN_EMAIL` y `ADMIN_PASSWORD`. El valor de ejemplo no es una credencial real y el API lo rechaza en producción.

Con `SEED_DEMO=true` se cargan insumos y platos marcados como ejemplo de prueba. No son recetas de Victoria.

## Estructura

```text
apps/web        React, TypeScript, Vite y Tailwind
apps/api        Express, Zod y Firebase Admin
packages/domain Reglas de inventario, recetas y eventos
docs            Modelo, decisiones y despliegue
```

## Stock

- Disponible = existencias físicas − reservado.
- Reservar aumenta lo reservado y no baja las existencias.
- Consumir descuenta la cantidad real y libera la reserva del evento.
- Cancelar un evento reservado libera esa reserva.
- El valor usa costo promedio ponderado sobre el stock físico.

El detalle de cocina está en [docs/modelo-de-datos.md](docs/modelo-de-datos.md) y [docs/decisiones.md](docs/decisiones.md). La menajería usa otra regla: disponible = total − reservado − despachado pendiente − reparación − baja. Ver [docs/menajeria.md](docs/menajeria.md).

## Firebase y Render

No se desplegó nada. La configuración de referencia está en `render.yaml`, `firestore.rules` y [docs/despliegue.md](docs/despliegue.md). Hace falta un proyecto Firebase nuevo, distinto del de AsistenciaVictoria.
