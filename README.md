# Control GP — Control Presupuestario

Aplicación web para controlar el presupuesto de la Gerencia de Proyectos, revisar la ejecución mensual y administrar los gastos del año en curso.

## Funciones principales

- Dashboard consolidado para 2024, 2025 y 2026.
- Presupuesto total y presupuesto bajo control.
- Gastos, saldos y porcentaje de ejecución.
- Detalle de cuentas desde enero hasta diciembre.
- Registro, edición y eliminación de gastos 2026.
- Exportación del detalle mensual a Excel y PDF.
- Comparación histórica entre períodos.
- Persistencia de movimientos mediante Cloudflare D1.

## Tecnologías

- React y Next.js.
- vinext y Vite.
- Cloudflare Workers.
- Cloudflare D1.
- Drizzle ORM.

## Ejecución local

Requiere Node.js 22 o superior.

```bash
npm install
npm run dev
```

Para generar la versión de producción:

```bash
npm run build
```

## Base de datos

Los movimientos ingresados desde la aplicación se almacenan en la tabla `expense_entries`.
La definición se encuentra en `db/schema.ts` y las migraciones en la carpeta `drizzle`.

Antes de publicar el proyecto de manera independiente se debe crear una base de datos D1 y configurar el binding `DB`.

## Publicación

El proyecto está preparado para publicarse gratuitamente en Cloudflare Workers. La configuración final de la cuenta, la base de datos y la dirección pública se realizará como siguiente etapa.

## Uso

Proyecto desarrollado para la administración interna del presupuesto de la Gerencia de Proyectos.
