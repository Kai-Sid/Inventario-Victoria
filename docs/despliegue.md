# Firebase y Render

No despliegues hasta tener un proyecto Firebase distinto del de AsistenciaVictoria. Este repositorio no crea proyectos, no publica reglas y no guarda secretos.

Memoria y Firestore son almacenes separados. Cambiar `DATA_STORE` no copia ni borra documentos. Lo que está en memoria desaparece al reiniciar el proceso. Lo que ya está en Firestore se actualiza solo cuando una operación del API guarda esa misma entidad.

## Variables

El API las lee del entorno o de `.env` en la raíz. El ejemplo versionado es `.env.example`.

| Variable | Dónde | Uso |
| --- | --- | --- |
| `NODE_ENV` | API | `development`, `test` o `production`. En production solo se admite Firestore. |
| `PORT` | API | Puerto HTTP. Render lo define. En local, `4002`. |
| `DATA_STORE` | API | `memory` o `firestore`. Si se omite, queda `memory`. No cambia solo a Firestore. |
| `JWT_SECRET` | API | Firma de sesión. 16 caracteres como mínimo; 24 en production. |
| `CORS_ORIGINS` | API | Orígenes del navegador, separados por coma. En Render, `https://<servicio-web>.onrender.com`. |
| `ADMIN_EMAIL` | API | Correo del administrador inicial. No se sobrescribe si ya existe. |
| `ADMIN_PASSWORD` | API | Contraseña inicial. En production no puede ser `cambiar-esta-clave`. |
| `ADMIN_NAME` | API | Nombre visible. Si falta, `Administrador`. |
| `SEED_DEMO` | API | `true` solo en local. No siembra si ya hay insumos, platos, eventos, artículos o despachos. En production, `false`. |
| `FIREBASE_PROJECT_ID` | API | Id del proyecto nuevo. |
| `FIREBASE_CLIENT_EMAIL` | API | Correo de la cuenta de servicio. |
| `FIREBASE_PRIVATE_KEY` | API | PEM en una sola línea. Los saltos se escriben como `\n`. |
| `VITE_API_URL` | Frontend, al compilar | Vacía en local. En Render, `https://<servicio-api>.onrender.com`. |

`firestore.rules` niega lectura y escritura a cualquier SDK de cliente. Firebase Admin, usado solo en el API, no pasa por esas reglas. Publica el archivo en la consola del proyecto nuevo; el despliegue no lo hace.

## Firestore

1. Crea un proyecto Firebase nuevo y una base Firestore.
2. Publica `firestore.rules`.
3. Crea una cuenta de servicio solo para este API y descarga la clave fuera del repositorio.
4. En local, copia `.env.example` a `.env`. Deja `DATA_STORE=memory` para trabajar sin nube.
5. Para probar Firestore, pon `DATA_STORE=firestore` y las tres variables. Si falta alguna, o la clave no contiene `BEGIN PRIVATE KEY`, el proceso termina y no abre conexión.
6. Arranca con `npm run dev`. El log debe decir el id del proyecto. `/api/health` responde `dataStore: "firestore"` y `firebaseConfigured: true`.
7. Reinicia el API. El administrador, los insumos y los despachos siguen en la base. Una reserva, un consumo o una devolución a medias no se confirman si la transacción falla.

La semilla de demostración y el alta del administrador solo insertan si el correo o las colecciones de negocio todavía no existen.

## Render

`render.yaml` describe dos servicios y no contiene secretos ni URLs reales:

- `victoria-inventario-api`: Web Service de Node. Compila dominio y API. Arranca con `npm run start -w @victoria/api`. Salud: `/api/health`.
- `victoria-inventario-web`: sitio estático. Publica `apps/web/dist` y reescribe las rutas a `index.html`.

En el panel, sin escribirlos en git:

1. API: `NODE_ENV=production`, `DATA_STORE=firestore`, `JWT_SECRET`, `CORS_ORIGINS=https://<servicio-web>.onrender.com`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `SEED_DEMO=false`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`.
2. Sitio: `VITE_API_URL=https://<servicio-api>.onrender.com` antes del build. Si la cambias, vuelve a compilar el sitio.
3. No definas `PORT`: Render lo inyecta.

Comprueba `https://<servicio-api>.onrender.com/api/health` y luego el login del sitio. El navegador solo llama al API; no usa el SDK de Firebase.

## Comprobación local

```bash
npm test
npm run typecheck
npm run build
```

Las pruebas del adaptador reabren un almacén de documentos y comprueban reservas, consumo, devolución, idempotencia, permisos y que una transacción fallida no deja documentos. No llaman a Google. El modo `memory` sigue cubierto por las pruebas de la API.
