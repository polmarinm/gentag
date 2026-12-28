# Poner Gentag en internet

Para Pol, la primera vez. Son unos 40 minutos, todo en planes gratuitos. Está probado en
local; lo que pasa dentro de GitHub, Supabase y Vercel se comprobará al hacerlo.

Lo marcado con 👤 lo haces tú (cuentas, contraseñas y claves). Lo demás lo puede hacer Claude.

## 1. El código, en GitHub

👤 Entra en tu cuenta y crea un repositorio vacío. Puede ser público: el código es abierto y
no lleva claves ni datos de nadie. Los archivos `.env*`, `backups/` e `insights/` no se suben.

```bash
git remote add origin https://github.com/TU-CUENTA/gentag.git
```
```bash
git push -u origin main
```

## 2. La base de datos, en Supabase

1. 👤 Crea un proyecto en [supabase.com](https://supabase.com), en una región de la UE (por
   ejemplo, Fráncfort). Guarda la contraseña de la base de datos en tu gestor.
2. 👤 Añade tres líneas a `.env.catalog`. Es el mismo archivo donde ya está tu clave de OpenRouter:
   - `SUPABASE_URL`: en *Project Settings → Data API*. Da igual si acaba en `/rest/v1/`.
   - `SUPABASE_SERVICE_ROLE_KEY`: la **secreta**, en *Project Settings → API Keys*. Lo puede todo: solo va aquí.
   - `SUPABASE_DB_URL`: en *Connect → Session pooler*, con la contraseña puesta en su sitio.
3. Crea las tablas:
   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link
   ```
   ```bash
   npx supabase db push --remote
   ```
   Sin `--remote` las crea en tu ordenador, no en internet. Tiene que acabar diciendo el nombre de tu proyecto.
4. 👤 En *Authentication*:
   - *Sign In / Providers → Email*: **desactiva «Confirm email»**. El correo de Supabase solo
     escribe a los miembros de tu proyecto, y nadie más podría terminar de crear su cuenta. La
     puerta ya la guarda la invitación.
   - *Policies*: contraseña mínima de 8 caracteres.
   - *URL Configuration*: la dirección de la web en *Site URL*, y la misma acabada en `/**` en
     *Redirect URLs*. La tendrás después del paso 3.

## 3. La web, en Vercel

1. 👤 En [vercel.com](https://vercel.com), importa el repositorio.
2. 👤 En *Environment Variables* pon estas tres, y publica:

   | | |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | La dirección de Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | La clave **pública**, la que empieza por `sb_publishable_` |
   | `NEXT_PUBLIC_CONTACT` | El correo para dudas sobre los datos |

Si la publicaste antes del 28 de diciembre de 2026, las variables que empiezan por `VAPID` o
`REMIND` eran de los avisos, que ya no existen: puedes borrarlas.

El plan gratuito de Vercel es para uso personal, no comercial.

## 4. Los textos

Sube los cuentos, las frases y las voces del danés:
```bash
npm run catalog:publish -- da --remote
```

Y las lecciones para aprender a leer japonés, coreano y chino. Si nadie va a estudiar alguno,
sáltatelo: se puede subir otro día.
```bash
npm run catalog:publish -- ja --remote
```
```bash
npm run catalog:publish -- ko --remote
```
```bash
npm run catalog:publish -- zh --remote
```

## 5. Estrenarla

1. 👤 **Crea tu cuenta la primera.** Quien llega antes es quien la lleva y quien invita. Hazlo
   antes de pasar la dirección a nadie.
2. 👤 En el iPhone: ábrela en Safari, *Compartir → Añadir a pantalla de inicio*, y entra otra vez
   desde el icono. La app instalada tiene memoria aparte.
3. Prueba una sesión fuera de casa, y añade un vídeo tuyo.
4. Invita desde *Yo → Ajustes*. Si vas a pagar la IA de alguien, crea en OpenRouter una clave
   nueva con su límite: nunca la tuya.

## De vez en cuando

| | |
| --- | --- |
| **Copia de seguridad** (cada semana). El plan gratuito no hace ninguna. | `npm run backup -- --remote` |
| **Volver de una copia**, a un proyecto nuevo y vacío | `npm run restore -- backups/…/data-….sql --remote` |
| **Alguien ha olvidado su contraseña** y no le llega el correo: le das el enlace que sale | `npm run recover -- su@correo https://TU-WEB --remote` |
| **Cómo se usa Gentag**: prepara los datos sin nombres y un agente escribe el informe | `npm run insights -- --remote` |
| **Publicar un cambio** | `npx supabase db push --remote` si hay tablas nuevas, y `git push` |

Las copias llevan datos personales: no salen de tu ordenador, y lo que alguien borra desaparece
también de ellas a los 30 días. Llevan las cuentas, pero no las claves: después de volver de una
copia hay que repetir las invitaciones con IA incluida.

## Hasta dónde llega lo gratis

- **Supabase:** 500 MB de base de datos, 1 GB de archivos y 5 GB de descargas al mes. Ningún
  archivo puede pasar de 50 MB. Se para si nadie la usa en una semana; se reactiva con un botón.
- **Vercel:** 100 GB al mes.
- **Correo para todos** («he olvidado mi contraseña»): conectar un servicio de envío en
  *Authentication → SMTP*. Se puede dejar para más adelante gracias a `npm run recover`.

Lo primero que se llenará son los archivos. Un vídeo de 3 minutos ocupa unos 16 MB si se añade
desde un iPhone, y unos 7 desde otros: en 1 GB caben entre 60 y 140 de los más largos.
