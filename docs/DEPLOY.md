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

1. Este comando deja preparado `.env.online`, con las claves de los avisos ya hechas:
   ```bash
   npm run online
   ```
2. 👤 Rellena sus tres primeras líneas: la dirección de Supabase, la clave **pública** (la que
   empieza por `sb_publishable_`) y el correo para dudas sobre los datos.
3. 👤 En [vercel.com](https://vercel.com), importa el repositorio y pega el archivo entero en
   *Environment Variables*. Publica.

El plan gratuito de Vercel es para uso personal, no comercial.

## 4. Los textos y los avisos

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

Dile a la base de datos dónde está la web, para que mande los avisos. Al acabar comprueba que
la web contesta:
```bash
npm run online -- https://TU-WEB.vercel.app --remote
```

## 5. Estrenarla

1. 👤 **Crea tu cuenta la primera.** Quien llega antes es quien la lleva y quien invita. Hazlo
   antes de pasar la dirección a nadie.
2. 👤 En el iPhone: ábrela en Safari, *Compartir → Añadir a pantalla de inicio*, y entra otra vez
   desde el icono. La app instalada tiene memoria aparte, y sin ella el iPhone no deja recibir avisos.
3. Prueba una sesión fuera de casa, y un aviso puesto para dentro de cinco minutos.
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
copia hay que repetir el paso 4 de los avisos y las invitaciones con IA incluida.

## Hasta dónde llega lo gratis

- **Supabase:** 500 MB de base de datos, 1 GB de archivos y 5 GB de descargas al mes. Ningún
  archivo puede pasar de 50 MB. Se para si nadie la usa en una semana; se reactiva con un botón.
- **Vercel:** 100 GB al mes.
- **Correo para todos** («he olvidado mi contraseña»): conectar un servicio de envío en
  *Authentication → SMTP*. Se puede dejar para más adelante gracias a `npm run recover`.

Lo primero que se llenará son los archivos, si alguien sube muchos vídeos.
