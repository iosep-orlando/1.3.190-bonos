# Lenga · Obligaciones negociables en dólares

Una plataforma de **deuda corporativa** (proyecto 1.3.190 de CodeCrypto
Academy). Del lado del **admin**: estructurar emisiones de obligaciones
negociables (ON), seguir el **libro de órdenes** durante la licitación,
fijar la tasa de corte y adjudicar, publicar precios, administrar los pagos
y los documentos de cumplimiento. Del lado del **inversor**: buscar bonos en
un **screener**, ofertar en licitaciones o comprar en el secundario, y seguir
la **cartera** con sus próximos cobros, su rendimiento y sus **alertas**.

El mercado es el argentino de ON en dólares: se emite **a la par** y se
licita **la tasa** (o el margen, en las de tasa variable), como en las
licitaciones locales. Todo el dinero va en centavos de dólar y todas las
tasas en puntos básicos (enteros).

El diseño se pensó como un sitio de **banca privada**: papel crema, verde
bosque y un hilo de latón; Newsreader (serif) para títulos y cifras, y
Instrument Sans para la interfaz, con números tabulares.

Es un sitio de práctica: los emisores son inventados, el dinero es simulado
y nada de esto es una recomendación de inversión. El enunciado original está
en [README-enunciado.md](README-enunciado.md).

## Demo

**https://lenga-bonos.onrender.com** (Render gratis: si estuvo un rato sin
visitas, la primera carga tarda cerca de un minuto en despertar).

| Para entrar como | Email |
|------------------|-------|
| Admin | `admin@demo.test` |
| Inversora con cartera e historia | `ana@lenga.test` |
| Inversor con alertas de calificación y rebalanceo | `beto@lenga.test` |
| Inversora con efectivo y sin bonos | `carla@lenga.test` |
| Inversor nuevo | cualquier otro, por ejemplo `tu-nombre@demo.test` |

La demo no manda correos de verdad: el enlace para entrar y los avisos
aparecen en la **bandeja de demo** (`/bandeja`).

## Stack

| Capa | Tecnología |
|------|------------|
| Frontend | Next.js 16 (App Router, Cache Components, `proxy.ts`) + TypeScript + Tailwind CSS 4, `GlobalContext` |
| Base de datos | MongoDB, driver nativo con un cliente único (`lib/db.ts`); importes en centavos y tasas en pb |
| Auth | Enlace mágico, sesión en JWT (`jose`) en cookie httpOnly, rol admin por `ADMIN_EMAILS` |
| Correo | Nodemailer a MailHog en local; bandeja en la base en la demo |
| Documentos | S3 compatible: RustFS en local (Docker), un bucket en la demo; sin bucket, MongoDB |
| PDF | `pdf-lib` (constancias fiscales y reportes de pagos, generados en el servidor) |
| Pagos programados | Botón del admin + cron diario de GitHub Actions |
| Tests | **Jest** (lógica y flujos con la base en memoria) + **Playwright** (de punta a punta) |
| Tipografía | Newsreader e Instrument Sans, servidas desde el propio sitio (licencia OFL) |

## Arquitectura

![Arquitectura de Lenga: el inversor y el administrador entran a una app Next.js 16 en Render, organizada en tres capas (páginas y rutas API, reglas de negocio y cálculo puro), que guarda su estado en MongoDB Atlas y los PDF en S3 o en MongoDB](docs/arquitectura.png)

- **Páginas y rutas API**: el acceso es por enlace al email y `proxy.ts` protege las rutas. También expone `/api/pagos/procesar`, que usan el botón del admin y el workflow opcional de GitHub Actions.
- **Reglas de negocio** (`lib/store`): libro de órdenes, cuenta de efectivo, pagos, alertas, documentos y mercado. Es la única capa que habla con la base.
- **Cálculo puro** (`lib/finance`, `lib/allocation`): TIR, subasta por tasa y prorrateo. No toca la base de datos, por eso se prueba con tests unitarios sin infraestructura.
- **Datos**: MongoDB Atlas guarda todo el estado, incluida la bandeja de correos de la demo. Los PDF van a S3 o RustFS si hay bucket y, si no, a MongoDB.

## Cómo funciona

```
 ADMIN                                         INVERSOR
 ─────                                         ────────
 alta del emisor (sector, calificación)
 estructura la emisión ─── en licitación ───►  screener / ficha técnica
   monto, plazo, frecuencia,                   oferta: nominal + tasa mínima
   cupón fijo o variable,                        (el efectivo queda comprometido)
   uso de fondos, covenants
 libro de órdenes: demanda por tasa ◄──────────┘
 elige la tasa de corte y adjudica ──────────►  adjudicado a la par: se debita,
                                                se arma su calendario de pagos
 publica precios (recalcula la TIR) ─────────►  alerta si el precio se movió
 cambia la calificación del emisor ──────────►  alerta de calificación
 acredita los pagos vencidos (o el cron) ────►  cupón / capital a la cuenta
 sube prospectos, genera reportes              constancia fiscal anual (PDF)
```

### Modelo de datos

| Colección | Qué guarda | Índices |
|-----------|------------|---------|
| `issuers` | emisor, sector, calificación y su historial | nombre único |
| `bonds` | **la entidad central**: términos, estado, tasa, emisión, vencimiento, precio, TIR, uso de fondos, covenants; copia el sector y la calificación del emisor para filtrar | ticker único; `{status, ytmBp}`; `{status, ratingRank, maturity}` |
| `orders` | órdenes del libro: nominal, tasa pedida, estado, adjudicado | `{bondId, status, bidBp}` |
| `holdings` | cada compra es un lote (primario o secundario) | `ref` único |
| `payments` | **el calendario guardado** de cada lote: fecha, cupón, capital, estado | `{holdingId, date}` único; `{status, date}` |
| `movements` | la cuenta de efectivo: depósitos, compras, cupones, capital | `ref` único |
| `prices` | historial de precios y TIR | `{bondId, at}` |
| `alerts` | avisos de calificación, precio y rebalanceo | `{userId, createdAt}` |
| `documents` | ficha de cada documento; el archivo va al storage | `{bondId}`, `{userId}` |
| `users`, `magic_links`, `outbox` | sesión y correo de demo | email único; TTL |

### Las pantallas

| Ruta | Quién | Qué |
|------|-------|-----|
| `/` | todos | licitaciones abiertas y **screener** (calificación mínima, TIR, vencimiento, sector, orden) |
| `/bonos/[id]` | todos | ficha técnica, precio en el tiempo, flujo por US$ 1.000, uso de fondos, covenants, calificación, documentos; **ofertar** o **comprar** |
| `/cartera` | inversor | patrimonio, resultado, gráfico del año, próximos cobros por mes, calendario, tenencias con peso, órdenes, movimientos, depósito simulado |
| `/alertas` | inversor | alertas y sus umbrales (variación de precio, peso máximo por emisor) |
| `/documentos` | inversor | constancias de cobros por año y documentos de sus emisiones |
| `/admin` | admin | emisiones, pagos vencidos, tasa de referencia |
| `/admin/nueva` | admin | estructurar una emisión |
| `/admin/emisores` | admin | emisores y cambios de calificación |
| `/admin/bonos/[id]` | admin | **libro de órdenes** con la curva de demanda, adjudicar o declarar desierta, precio, calendario de pagos, covenants, documentos y reportes |

## Cómo ejecutar

1. **MongoDB, MailHog y RustFS** en Docker: `docker compose up -d` (si ya
   tenés MongoDB o MailHog por otro proyecto, levantá solo lo que falta:
   `docker compose up -d rustfs`).
2. **`.env.local`** a partir de [`.env.example`](.env.example):

   ```env
   MONGODB_URI=mongodb://localhost:27017
   MONGODB_DB=bonos
   ADMIN_EMAILS=admin@lenga.test
   APP_URL=http://localhost:3000
   MAILHOG_HOST=localhost
   MAILHOG_PORT=1025
   S3_ENDPOINT=http://localhost:9000
   S3_BUCKET=lenga-docs
   S3_ACCESS_KEY_ID=lenga-dev
   S3_SECRET_ACCESS_KEY=lenga-dev-secreto
   ```

   Las claves de RustFS son las de desarrollo del `docker-compose.yml`. El
   bucket se crea solo con el primer archivo. Sin `S3_BUCKET`, los archivos
   van a MongoDB.
3. Instalar, sembrar y arrancar:

   ```bash
   npm install
   npx tsx scripts/seed.ts      # o: npm run seed
   npm run dev
   ```

4. Entrar en http://localhost:3000 con **`admin@lenga.test`** o con
   **`ana@lenga.test`**, y abrir el enlace desde MailHog (http://localhost:8025).
   La consola de RustFS está en http://localhost:9001.

El seed (fechas relativas a hoy) crea:

- 8 emisores inventados, con sector y calificación;
- **7 emisiones vigentes con historia**: emitidas entre hace 6 y 29 meses,
  con precios de cada mes y los cupones del pasado ya cobrados;
- **CNP2O, vencida**: pagó el cupón y devolvió el capital;
- **BLS5O, con un cupón que vence hoy sin acreditar**, para probar el
  proceso de pagos desde `/admin`;
- **dos licitaciones abiertas**: ECB2O (fija, US$ 20 M; la demanda cubre el
  monto recién al 8 %, así que conviene mirar la curva y decidir el corte) y
  CNP3O (variable, sin cubrir);
- alertas recientes: Ruta Sur bajó a BBB(arg), Eólica Cabo Blanco subió a
  AA(arg) y LTS1O bajó 2,58 %;
- prospectos en PDF de tres emisiones, guardados en el storage.

Se puede correr las veces que haga falta: rehace solo esos emisores, sus
emisiones y las cuentas `@lenga.test`.

### Tests

```bash
npx jest                 # unitarios y de flujo: 50 tests (npm test)
npx jest --coverage      # con el informe en coverage/ (npm run test:coverage)
npx playwright test      # de punta a punta (npm run test:e2e)
```

Las pruebas de **Playwright** usan la `MONGODB_URI` de `.env.local` (o
MongoDB en `localhost`), con su propia base, `bonos_e2e`. Compilan y
arrancan la app solas en el puerto 3100 y leen los enlaces mágicos de la
bandeja de demo. Cada corrida usa emails y ticker propios: no hace falta
vaciar la base.

### Scripts

| Comando | Qué hace |
|---------|----------|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Compilar y servir en producción (pide `JWT_SECRET`) |
| `npm test` / `npm run test:coverage` | Jest (con cobertura) |
| `npm run test:e2e` | Playwright |
| `npm run lint` / `npm run typecheck` | ESLint y TypeScript |
| `npm run seed` | Datos de ejemplo |

### La API

| Ruta | Método | Quién | Qué |
|------|--------|-------|-----|
| `/api/emisiones` | GET / POST | todos / admin | screener (mismos filtros que la página) / alta |
| `/api/emisiones/[id]` | GET | todos | ficha e historial de precios |
| `/api/emisiones/[id]/ordenes` | GET / POST | admin / inversor | libro con la demanda por tasa / cargar una orden |
| `/api/emisiones/[id]/adjudicar` | POST | admin | adjudicar con una tasa de corte (o `preview`) |
| `/api/emisiones/[id]/desierta` | POST | admin | declarar desierta |
| `/api/emisiones/[id]/precio` | POST | admin | nuevo precio (recalcula la TIR, dispara alertas) |
| `/api/emisiones/[id]/cotizacion` | GET | todos | precio limpio + corrido para un nominal |
| `/api/emisiones/[id]/comprar` | POST | inversor | compra en el secundario |
| `/api/emisiones/[id]/covenants`, `/documentos`, `/reporte` | POST | admin | cumplimiento y reportes |
| `/api/ordenes/[id]` | DELETE | su dueño | retirar una orden |
| `/api/cartera`, `/api/cartera/deposito` | GET / POST | inversor | tablero / depósito simulado |
| `/api/alertas` | GET / POST / PUT | inversor | alertas / marcar leída / umbrales |
| `/api/documentos/[id]`, `/api/documentos/fiscal` | GET / POST | con control de acceso | descargar / generar la constancia |
| `/api/emisores`, `/api/emisores/[id]/calificacion` | GET / POST | todos / admin | emisores / cambio de calificación |
| `/api/referencia` | GET / POST | todos / admin | tasa de referencia de las variables |
| `/api/pagos/procesar` | POST | admin o cron | acreditar los pagos vencidos |

## Despliegue

La demo va en **Render** (plan gratuito), con la base en **MongoDB Atlas**.
La configuración está en [`render.yaml`](render.yaml).

| Pieza | Servicio | Plan |
|-------|----------|------|
| App Next.js | Render, servicio web (Virginia) | Free |
| Base de datos | MongoDB Atlas, AWS N. Virginia | Free (M0) |
| Documentos | Bucket S3 compatible, o MongoDB si no se configura | — |
| Correo | Bandeja de demo en la propia base (`MAIL_TRANSPORT=outbox`) | Sin coste |
| Pagos del día | GitHub Actions, cron diario ([`pagos.yml`](.github/workflows/pagos.yml)) | Free |

1. **Base.** El clúster de Atlas de otros proyectos sirve: esta app usa la
   base `bonos`.
2. **Código en GitHub**, porque Render no se conecta al GitLab de la academia.
3. **Servicio.** En Render, *New → Blueprint* con ese repositorio. Render
   inventa `JWT_SECRET` y `CRON_SECRET`, y pide `MONGODB_URI` y las variables
   del bucket (`S3_*`), que se pueden dejar vacías: sin bucket, los
   documentos van a MongoDB. `ADMIN_EMAILS=admin@demo.test` ya viene en el
   `render.yaml`.
4. **Datos de ejemplo**, desde tu máquina. La cadena de Atlas se pide sin
   mostrarla:

   ```bash
   read -rs -p "Cadena de Atlas: " ATLAS; echo
   MONGODB_URI="$ATLAS" MONGODB_DB=bonos SEED_ADMIN_EMAIL=admin@demo.test ADMIN_EMAILS=admin@demo.test npm run seed; unset ATLAS
   ```

5. **Cron de pagos** (opcional). En GitHub, *Settings → Secrets → Actions*:
   `APP_URL` con la URL de la demo y `CRON_SECRET` con el valor que generó
   Render. Todos los días a las 10:00 de Buenos Aires, el workflow llama a
   `/api/pagos/procesar`.

Lo que implica el plan gratuito:

- **Render duerme a los 15 minutos sin visitas** (la primera visita tarda
  unos 50 segundos). El cron primero lo despierta y después acredita.
- **Atlas pausa el clúster tras 30 días sin conexiones.**

## Tests y cobertura

| Archivo | Qué prueba |
|---------|------------|
| `finance.test.ts` | **Las cuentas**: fechas civiles en hora de Buenos Aires; meses con fin de mes; el calendario desde el vencimiento hacia atrás; cupón al centavo; interés corrido; **TIR**: a la par en fecha de pago es la tasa del cupón, bajo la par rinde más, precio → TIR → precio vuelve al mismo precio; plazos corto/medio/largo. **La licitación**: curva de demanda, corte que cubre, prorrata en el corte (3/7 de cada orden), corte más bajo emite menos, sin cubrir entran todos, el dólar que sobra a la orden más antigua, y **300 libros al azar** en los que nunca se adjudica más que el monto ni más de lo pedido |
| `flow.test.ts` | **El circuito completo** con la base en memoria: órdenes con efectivo comprometido, retiro, adjudicación con débitos y calendario, una sola adjudicación; desierta; pagos que se acreditan una sola vez y el vencimiento; variables con la referencia del día; secundario con corrido y precio que cambió; alertas de precio (por umbral de cada uno), calificación y rebalanceo (una sola vez); screener; tablero; covenants; PDF subido, reporte solo para el admin, constancia fiscal solo para su dueño |
| `rules.test.ts` | Validación de órdenes, compras, depósitos, precios, emisores, calificaciones y covenants; hora del formulario; filtros del screener desde la URL; secreto del cron; configuración de S3/RustFS; PDF de varias páginas |
| `auth.test.ts` | Roles por `ADMIN_EMAILS`, JWT con rol, `proxy.ts` por rol, redirección segura; formatos |
| `mail.test.ts` | SMTP y bandeja de demo |
| `e2e/bonos.spec.ts` (Playwright) | **Emisión → licitación → adjudicación → cartera → precio → secundario**: el admin da de alta un emisor y una emisión de US$ 100.000; tres inversores entran con el enlace mágico, depositan y ofertan (a ana no le alcanza el efectivo para 200.000); la demanda es de US$ 190 mil y el corte 7,50 %; ana entra entera, beto recibe lo que queda y carla queda afuera con el efectivo liberado; el precio baja 3 % y beto recibe la alerta; carla compra en el secundario a 97. Además: la API de pagos pide admin o el secreto del cron, y un inversor no entra a `/admin` |
| `e2e/sesion.spec.ts` (Playwright) | Una sesión bien firmada de un usuario que no existe lleva al login y se borra, sin dar vueltas |

La cobertura de Jest es **90 % de líneas** y 77 % de ramas, sobre `lib/`
(la lógica y los `store/`) y `proxy.ts`. El cableado con Next.js y MongoDB
(`db.ts`, `api.ts`, `page-auth.ts`) se prueba de punta a punta. El pipeline
(`.gitlab-ci.yml`) corre lint, tipos y Jest con cobertura en cada cambio.

## Decisiones de diseño

### 1. Licitación por tasa a la par (subasta holandesa)

**Contexto.** El enunciado pide un libro de órdenes durante la oferta para
«ajustar el precio final». En las ON argentinas el precio de emisión es la
par y lo que se licita es la tasa.

**Decisión.** Cada orden dice nominal y **tasa mínima** (o margen mínimo, en
las variables). Se ordenan de la tasa más baja a la más alta; la **tasa de
corte** es la primera donde la demanda acumulada cubre el monto. Todos los
adjudicados cobran **la misma tasa**, la de corte. El admin ve la curva y
puede cortar **más abajo** (paga menos tasa y emite menos), pero no más
arriba: más tasa que la que cubre sería pagar de más.

**Consecuencias.** El «precio final» del bookbuilding es una tasa, que es
como se ve en la práctica. Las órdenes por debajo del corte reciben todo, las
del corte se prorratean y las de arriba quedan afuera.

### 2. Prorrata en dólares enteros, con el mayor resto

**Contexto.** En el corte, lo que queda casi nunca se divide exacto entre
las órdenes.

**Decisión.** Cada orden del corte recibe la parte entera de su proporción,
en dólares de nominal; los dólares que sobran van de a uno a los **restos
más grandes** (a igual resto, a la orden más antigua).

**Consecuencias.** Lo adjudicado suma exactamente lo emitido. Lo prueban los
casos puntuales y 300 libros al azar.

### 3. El calendario de pagos se guarda, no se calcula

**Contexto.** El enunciado lo sugiere: con los pagos guardados, el tablero y
las alertas son simples.

**Decisión.** Al adjudicar (o comprar en el secundario) se crea un **lote**
con su calendario en `payments`: una fila por fecha, con cupón y capital. El
calendario se arma **desde el vencimiento hacia atrás**, cada `frecuencia`
meses, y el plazo tiene que ser múltiplo de la frecuencia: todos los
períodos son iguales.

**Consecuencias.** «Próximos cobros» es un `$group` por mes, y el reporte de
pagos es otro. Los cupones de las variables se guardan estimados y se fijan
con la referencia del día del pago.

### 4. Pagos idempotentes, con botón y con cron

**Contexto.** Hay que acreditar cupones y capital en su fecha, y Render
gratis no tiene tareas programadas.

**Decisión.** `processDuePayments` toma los pagos vencidos y, por cada uno,
hace un update condicional `scheduled → paid`; el movimiento de la cuenta
lleva la clave única `payment:<id>`. Lo dispara el admin con un botón o un
**cron diario de GitHub Actions** con `Authorization: Bearer CRON_SECRET`.

**Consecuencias.** Correrlo dos veces (o el botón y el cron a la vez) no
paga dos veces. Al pagar el último, la emisión pasa a vencida.

### 5. La cuenta de efectivo es un libro de movimientos

**Contexto.** El inversor compra y cobra; no hay pasarela de pagos (se
eligió efectivo simulado).

**Decisión.** No hay un saldo guardado: el saldo es la **suma de los
movimientos** (depósitos, compras, cupones, capital), cada uno con una clave
única de la operación que lo generó. Lo comprometido en órdenes pendientes
se resta para el disponible. Las operaciones que gastan efectivo pasan **de
a una por inversor** (un candado con vencimiento en el usuario).

**Consecuencias.** No se puede gastar dos veces el mismo saldo con dos
compras simultáneas, y cada importe se puede rastrear hasta su origen.

### 6. Secundario: precio limpio más interés corrido

**Contexto.** «Compra de bonos» en el screener, para bonos que ya cotizan.

**Decisión.** Se compra al **precio limpio** que publica el admin más el
**interés corrido** (la parte del cupón en curso que ya pasó). La
plataforma hace de contraparte. El navegador manda el precio que mostró: si
cambió, se avisa en vez de comprar a otro precio.

**Consecuencias.** Quien compra cobra el cupón entero en la próxima fecha,
como en el mercado real.

### 7. TIR por bisección, guardada en la emisión

**Contexto.** El screener filtra por rendimiento (YTM), y eso tiene que
resolverse en MongoDB.

**Decisión.** La TIR se calcula al publicar cada precio (bisección sobre el
precio sucio, con la frecuencia del cupón) y se **guarda en el bono**, igual
que la calificación copiada del emisor. El screener es un `$match` + `$sort`
con índices. En las variables se supone que la referencia no cambia, y se
recalculan cuando el admin la actualiza.

**Consecuencias.** Filtrar es rápido y no hay cuentas en memoria. Un cambio
de calificación actualiza el emisor y todas sus emisiones.

### 8. Tres alertas, guardadas y por correo

**Contexto.** El enunciado pide alertas de calificación, precio y
rebalanceo.

**Decisión.** **Calificación**: a los tenedores de cualquier emisión del
emisor. **Precio**: cuando el movimiento supera el umbral de cada inversor
(2 % por defecto). **Rebalanceo**: cuando un emisor pesa más que el máximo
elegido (40 % por defecto); no se repite mientras haya una sin leer de la
última semana.

**Consecuencias.** Las alertas quedan en `/alertas` y llegan por correo; los
umbrales los elige cada uno.

### 9. Documentos en un storage S3, con MongoDB de respaldo

**Contexto.** El enunciado pide S3/RustFS para reportes y documentos
fiscales.

**Decisión.** `lib/storage.ts` habla S3 (en local, RustFS en Docker, con el
bucket creado al primer archivo). Sin `S3_BUCKET`, los archivos van a una
colección de MongoDB: así corren los tests y la demo no depende de un bucket.
Los PDF se validan por contenido (`%PDF-`) y se generan en el servidor con
`pdf-lib`. La descarga controla el acceso: la constancia fiscal, solo su
dueño o el admin; el reporte de pagos, solo el admin.

**Consecuencias.** El resto de la app no sabe dónde está el archivo.

### 10. Dólares, puntos básicos y hora de Buenos Aires

**Contexto.** Se eligió el mercado argentino de ON en dólares.

**Decisión.** Montos en **centavos de dólar** (enteros), tasas y precios en
**puntos básicos**, formato `es-AR` (US$ 1.234,56). Las fechas de pago son
«civiles»: el día de Buenos Aires guardado a las 12:00 UTC, así ningún huso
mueve un pago de día. Calificaciones en escala nacional, «AA+(arg)».

**Consecuencias.** No hay errores de redondeo de coma flotante en importes,
y los vencimientos caen el mismo día en el servidor (UTC) y en la pantalla.

## Uso de IA

El proyecto se desarrolló con Claude como asistente de programación. Antes
de escribir código decidí:

- el mercado: Argentina, obligaciones negociables en dólares;
- el bookbuilding: licitación por tasa con prorrata en el corte;
- el dinero: cuenta de efectivo simulada, sin pasarela;
- el estilo visual: «banca privada», distinto de los proyectos anteriores;
- publicar como los proyectos anteriores.

Lo que se revisó y cambió sobre lo generado:

- **La TIR en fecha de pago daba mal** (8,99 % en vez de 8 % a la par): el
  período en curso se calculaba con la lista de fechas ya filtrada y tomaba
  la fecha de emisión como inicio. Lo encontró el test «a la par, en fecha de
  pago, la TIR es la tasa del cupón», y se corrigió.
- **La base en memoria de los tests perdía las fechas en las agregaciones**
  (pasaba el pipeline por JSON y las convertía en texto), así que el filtro
  por vencimiento del screener no encontraba nada. Se cambió por un recorrido
  que conserva las fechas.
- **El gráfico de la cartera mostraba un pico falso**: graficaba solo los
  bonos, y una compra lo subía y un vencimiento lo bajaba. Ahora grafica el
  patrimonio (bonos más efectivo), que solo se mueve con cupones, precios y
  depósitos.
- **El seed llenaba la bandeja de avisos viejos**: al armar la historia,
  cada cupón del pasado mandaba un mail y cada adjudicación una alerta de
  rebalanceo. Ahora se borran y las alertas de rebalanceo se recalculan al
  final, con la cartera de hoy.
- **Al probarlo en local, el login se quedaba dando vueltas**: la cookie se
  llamaba `session`, igual que en los proyectos anteriores, y como todos
  corren en `localhost:3000`, la sesión de otro proyecto se colaba. La firma
  era válida, pero el usuario no existía en esta base: `/cartera` mandaba al
  login y el login, al ver una sesión, devolvía a `/cartera`. Ahora la cookie
  se llama `lenga_session` y, si la sesión es de un usuario que no existe, el
  login la borra. Hay un test de cada lado (Jest y Playwright).
- **El gráfico y la cabecera se probaron en el celular**: la tabla de flujos
  se partía en varias líneas y el texto del gráfico se achicaba. Ahora la
  tabla se desplaza de costado y el gráfico mide su ancho real.
- **Los emisores son inventados** y todas las páginas dicen que es un sitio
  de práctica y que no es una recomendación de inversión.

## Estructura

```
app/
  page.tsx                          mercado: licitaciones abiertas y screener
  bonos/[id]/                       ficha técnica, precio, flujo, documentos; ofertar o comprar
  cartera/, alertas/, documentos/   el inversor
  admin/                            emisiones, nueva, emisores, bonos/[id] (libro, adjudicar, pagos, cumplimiento)
  login/, auth/verify/, bandeja/    ingreso con enlace mágico y bandeja de demo
  api/                              emisiones (+ órdenes, adjudicar, precio, comprar…), cartera,
                                    alertas, documentos, emisores, referencia, pagos, auth, outbox
components/                         gráficos (LineChart, DemandChart), paneles de orden, compra y adjudicación…
lib/
  finance.ts                        fechas, calendario, cupón, corrido, TIR (sin base de datos)
  allocation.ts                     la licitación por tasa y la prorrata (sin base de datos)
  money.ts, ratings.ts, format.ts   centavos y pb, escala de calificación, hora de Buenos Aires
  store/                            MongoDB: emisiones, libro, lotes, pagos, efectivo, cartera,
                                    alertas, mercado, documentos, avisos por correo
  storage.ts, pdf.ts                S3/RustFS (o MongoDB) y PDF
  db.ts                             el cliente único, las colecciones y los índices
  auth.ts, jwt.ts, roles.ts         sesión con rol
proxy.ts                            /cartera, /alertas, /documentos para inversores; /admin para el admin
scripts/seed.ts                     datos de ejemplo con historia
e2e/                                Playwright
tests/                              Jest y la base en memoria
.github/workflows/pagos.yml         el cron diario de pagos
```
