# Decisiones

## Cerradas en esta etapa

- Unidad base inmutable: gramos, mililitros o unidades. El catálogo también muestra kg y L.
- Aritmética entera con tres decimales para cantidades y micro-soles para costos. Moneda PEN. Zona horaria America/Lima.
- Un almacén lógico. La ubicación es una etiqueta, no una bodega distinta.
- Los asistentes son informativos. Las porciones se declaran por plato.
- No hay borrado físico de insumos, platos con uso ni movimientos.
- La compensación revierte un movimiento completo. No edita el documento original.
- La reserva es total. Si falta un insumo, no se reserva ninguno.
- El consumo solo se confirma en preparación y una sola vez por evento.
- Identidad propia del API: usuarios y contraseñas con JWT. No usa Firebase Auth ni las credenciales de otro proyecto.
- Producción rechaza el almacén en memoria y la contraseña de ejemplo.

## Pendientes antes de ampliar

- Crear el proyecto Firebase nuevo y definir quién administra sus claves.
- Nombres públicos de los servicios en Render y el origen CORS definitivo.
- Si más adelante se permitirá reservar solo una parte del evento.
- Umbral de monto a partir del cual un ajuste requiere una segunda autorización.
- Si la identidad pasará a Firebase Auth.
- Cuánto tiempo se conservan auditoría y movimientos.
- Reglas de menajería: el despacho es un documento propio ligado al evento. Ver [menajeria.md](menajeria.md).
- Impuestos y varios locales. Hoy no están modelados.
