# agenda-citas

[![CI](https://github.com/Gaap72/agenda-citas/actions/workflows/ci.yml/badge.svg)](https://github.com/Gaap72/agenda-citas/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-0a6a66.svg)](LICENSE)

Sistema de citas en línea para un negocio pequeño: los clientes reservan desde el celular sin crear una cuenta y el
negocio lo administra todo desde un panel. React, Express, Prisma y PostgreSQL, con TypeScript de punta a punta.

**[Probar la demo](https://gaap72.github.io/agenda-citas/)** · funciona entera en tu navegador, con datos ficticios.
Para ver el panel, pulsa «Ver el panel del negocio» y entra como Renata (administradora) o como Paola (empleada).

![Página de reservas en escritorio](capturas/reservar.png)

| Agenda del día | Desde el celular |
|---|---|
| ![Agenda con una columna por profesional](capturas/agenda.png) | ![Reserva en el celular](capturas/movil.png) |

## Qué hace

**Para el cliente**
- Elige servicio, profesional (o «me da igual») y hora, y confirma con su nombre y teléfono.
- Recibe un enlace propio para consultar la cita, añadirla a su calendario, cambiarla de hora o cancelarla dentro del plazo.
- Si alguien se le adelanta mientras escribe, se lo explica, conserva lo escrito y le ofrece otra hora.

**Para el negocio**
- Agenda por día (una columna por profesional) y por semana, con bloqueos, festivos y descansos.
- Clientes con historial y notas internas, resumen de ingresos, ocupación y ausencias, y registro de quién cambió qué.
- Servicios, equipo, horarios con varios tramos por día y reglas de reserva (antelación, plazo para cancelar…).
- Dos roles: administración ve todo; cada empleado, solo su agenda y sus clientes.

## Lo más interesante por dentro

**Dos citas no se pueden encimar, pase lo que pase.** No depende solo del código: es una
[restricción de exclusión](servidor/prisma/migrations/20261226000000_inicial/migration.sql) de PostgreSQL sobre el rango
de cada cita. Una prueba lanza 20 reservas simultáneas de la misma hora: entra una y se rechazan 19.

```sql
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_sin_solapes"
  EXCLUDE USING gist ("profesionalId" WITH =, tstzrange("inicio", "fin", '[)') WITH &&)
  WHERE ("estado" <> 'CANCELADA');
```

**Lo que esa restricción no cubre se protege con candados** en un [orden único](servidor/src/lib/candados.ts): bloquear
un horario justo cuando alguien reserva, dos administradores que se desactivan a la vez, cancelar en una pestaña y mover
en otra. Todo eso se prueba con peticiones simultáneas contra una base real.

**La demo y el servidor cumplen las mismas reglas.** La demo de GitHub Pages no es una maqueta: implementa la misma
interfaz `Api` guardando los datos en el navegador. Una [batería común](pruebas-comunes/reglas-api.ts) se ejecuta igual
contra las dos, con los mismos datos y el mismo reloj.

**Un solo contrato.** [`compartido/`](compartido/src) tiene los esquemas de Zod, los tipos y el cálculo de huecos libres:
el servidor valida con ellos, los formularios muestran los mismos errores y la demo los reutiliza.

**Las horas son siempre las del negocio**, no las del dispositivo. Las pruebas del navegador corren con el reloj en Tokio,
y el cálculo de huecos contempla los cambios al horario de verano.

## Privacidad y seguridad

- Contraseñas con `scrypt`; sesiones y enlaces de citas, con tokens aleatorios de los que solo se guarda el hash.
- Cookie `HttpOnly`, `Secure` y `SameSite=Lax`; comprobación de origen contra CSRF, CSP estricta y límites de peticiones.
- Quien reserve con el teléfono de otra persona no ve su nombre ni puede cambiar sus datos.
- Las notas del personal nunca salen en el enlace del cliente.
- **Decisión consciente:** el personal puede agendar a cualquier cliente del negocio y, desde entonces, ve su ficha (sin
  las citas de otros profesionales). Queda en el registro de actividad.

## Probarlo en tu equipo

Solo hace falta [Node.js](https://nodejs.org) 22.12 o posterior. No hay que instalar PostgreSQL: el proyecto trae uno para
desarrollo.

```bash
npm install
npm run dev
```

Abre <http://localhost:5173>. El primer arranque crea la base y carga datos de ejemplo. Para el panel:

| Correo | Contraseña | Rol |
|---|---|---|
| `admin@flamboyan.example` | `demo-admin-2026` | Administración |
| `paola@flamboyan.example` | `demo-paola-2026` | Empleada |

Con Docker: `docker compose up --build` y abre <http://localhost:3000>.

### Pruebas

```bash
npm test             # reglas, servidor contra PostgreSQL real e interfaz
npm run test:e2e     # la app completa en el navegador, en escritorio y celular
npm run tipos && npm run lint
```

La primera vez, `npx playwright install chromium`; o usa tu Chrome con la variable `PW_CANAL=chrome`.

## Ponerlo en internet gratis

Con [Neon](https://neon.com) (PostgreSQL) y [Render](https://render.com) (aplicación):

1. En Neon, crea un proyecto y copia la cadena de conexión **directa** (la que no dice `-pooler`).
2. En Render, elige **New → Blueprint**, conecta tu copia de este repositorio y pega esa cadena en `DATABASE_URL`.
   [`render.yaml`](render.yaml) define lo demás.

Así queda en modo demostración: datos ficticios que se renuevan solos y usuarios que no se pueden cambiar. Para un negocio
real usa una base **nueva** (la de demostración tiene contraseñas públicas), quita `MODO_DEMO` y crea tu cuenta desde tu
equipo, con la conexión de esa base:

```bash
DATABASE_URL="…" CLAVE_ADMIN="una contraseña larga" npm --workspace servidor run crear-admin -- tu@correo.example
```

El plan gratuito de Render apaga la aplicación tras 15 minutos sin visitas, y la siguiente tarda en despertar.

## Estructura

```
compartido/        contrato (Zod), cálculo de huecos, fechas por zona horaria y datos de ejemplo
servidor/          Express 5 y Prisma 7, un módulo por recurso: rutas finas y reglas en el servicio
web/               React 19 y Vite; el panel se descarga solo cuando hace falta
  src/api/         interfaz Api, con una versión HTTP y otra para la demo
pruebas-comunes/   reglas que se comprueban igual en la demo y en el servidor
e2e/               pruebas de principio a fin con Playwright
```

## Limitaciones

- No envía recordatorios por correo ni WhatsApp: el cliente guarda su enlace o añade la cita a su calendario.
- Un negocio por instalación, y no cobra en línea.
- Los límites de peticiones viven en la memoria del proceso: con varias instancias haría falta un almacén común.
- La interfaz está solo en español.

La Estética Flamboyán, su personal y sus clientes son ficticios. La ilustración es original del proyecto.

## Licencia

[MIT](LICENSE) © 2026 Genaro Aurelio Antonio Pacheco.

## Uso y atribución

Puedes usar este código bajo la licencia MIT, también en proyectos comerciales. La condición es conservar el aviso de copyright y el texto de la licencia. Si te sirve, se agradece una mención con enlace a [este repositorio](https://github.com/Gaap72/agenda-citas).

Los archivos llevan un encabezado de autoría y un identificador de origen (`gaap72-fp-ab5e065315`) que solo sirve para reconocer copias: es texto fijo y no recopila ni envía datos. Más en [NOTICE](NOTICE) y [CITATION.cff](CITATION.cff).

---

## English

Online booking system for a small business: customers book from their phones without creating an account, and the business
runs everything from an admin panel. React, Express, Prisma and PostgreSQL, with TypeScript end to end.

**[Try the demo](https://gaap72.github.io/agenda-citas/)** · it runs entirely in your browser with made-up data (interface
in Spanish). To see the panel, click “Ver el panel del negocio” and sign in as Renata (admin) or Paola (employee).

### What it does

- **Customers** pick a service, a professional (or “no preference”) and a time, and get a private link to view, reschedule
  or cancel the appointment, or add it to their calendar.
- **The business** gets a daily and weekly schedule, time blocks and holidays, customer history with internal notes, a
  summary of income, occupancy and no-shows, and a log of who changed what.
- **Two roles**: admins see everything; each employee sees only their own schedule and customers.

### The interesting parts

- **Appointments can never overlap.** A PostgreSQL
  [exclusion constraint](servidor/prisma/migrations/20261226000000_inicial/migration.sql) on each appointment’s time range
  guarantees it. A test fires 20 simultaneous bookings for the same slot: one gets in, 19 are rejected.
- **Everything that constraint does not cover uses locks taken in [one fixed order](servidor/src/lib/candados.ts)**:
  blocking time while someone is booking, two admins deactivating each other, canceling in one tab while rescheduling in
  another. All of it is tested with concurrent requests against a real database.
- **The demo and the server follow the same rules.** The GitHub Pages demo implements the same `Api` interface on top of
  browser storage, and a [shared test suite](pruebas-comunes/reglas-api.ts) runs against both with the same data and clock.
- **One contract.** [`compartido/`](compartido/src) holds the Zod schemas, types and free-slot calculation used by the
  server, the forms and the demo.
- **Times always belong to the business**, not the device. Browser tests run with the clock set to Tokyo.

### Security and privacy

Passwords use `scrypt`; only hashes of session and booking tokens are stored. Cookies are `HttpOnly`, `Secure` and
`SameSite=Lax`, with origin checks against CSRF, a strict CSP and rate limits. Booking with someone else’s phone number
never reveals or changes that person’s data, and staff notes never appear on the customer’s link. By design, staff can book
any of the business’s customers and see their record from then on, without other professionals’ appointments.

### Run it locally

You only need [Node.js](https://nodejs.org) 22.12 or later; the project ships its own PostgreSQL for development.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # rules, server against real PostgreSQL, and UI
npm run test:e2e     # the whole app in a browser, desktop and mobile
```

Demo accounts: `admin@flamboyan.example` / `demo-admin-2026` and `paola@flamboyan.example` / `demo-paola-2026`. With Docker,
run `docker compose up --build` and open <http://localhost:3000>.

To deploy it for free, create a [Neon](https://neon.com) project, copy its **direct** connection string, and create a
**Blueprint** on [Render](https://render.com) from your fork with that string as `DATABASE_URL`. For a real
business, use a **new** database (the demo one has public passwords), remove `MODO_DEMO` and create your account with
`npm --workspace servidor run crear-admin`. Render’s free plan puts the app to
sleep after 15 minutes without visits.

### Limitations

No email or WhatsApp reminders, one business per installation, no online payments, in-memory rate limits, and a
Spanish-only interface. The salon, its staff and its customers are fictional.

### License

[MIT](LICENSE) © 2026 Genaro Aurelio Antonio Pacheco.

### Use and attribution

You may use this code under the MIT License, including in commercial projects, as long as you keep the copyright notice and the license text. If you find it useful, a mention linking to [this repository](https://github.com/Gaap72/agenda-citas) is appreciated.

Files carry an authorship header and an origin identifier (`gaap72-fp-ab5e065315`) whose only purpose is to recognize copies: it is fixed text and neither collects nor sends data. See [NOTICE](NOTICE) and [CITATION.cff](CITATION.cff).
