# HomeCare – Haus- und Garten-Aufgabenplaner

Eine moderne Next.js-Web-App/PWA zur gemeinsamen Verwaltung wiederkehrender Aufgaben im Haus, Garten, Pool und bei Fahrzeugen.

## Enthalten
- Responsive Dashboard für Desktop und Smartphone
- Supabase-Anmeldung mit E-Mail und Passwort
- Haushalt erstellen und per persönlich erzeugtem Einladungslink teilen
- Gemeinsame Aufgabenverwaltung über Supabase
- Wiederholungen in Tagen, Wochen, Monaten, Quartalen und Jahren
- Nächste Fälligkeit ab tatsächlicher Erledigung oder im festen Kalender-Rhythmus
- Erledigungshistorie mit Benutzer- und Zeitstempel
- Row Level Security für haushaltsbezogene Daten

## Supabase

Die folgenden SQL-Dateien wurden für das Projekt vorbereitet und in der beschriebenen Reihenfolge im Supabase SQL Editor ausgeführt:

1. `supabase/schema.sql`
2. `supabase/invitations.sql`

In Supabase unter **Authentication → URL Configuration** nach der Vercel-Veröffentlichung die Produktionsadresse als Site URL eintragen und `https://DEINE-APP.vercel.app/**` zu den Redirect URLs hinzufügen. Für lokale Entwicklung zusätzlich `http://localhost:3000/**` eintragen.

## Umgebungsvariablen

In Vercel unter **Settings → Environment Variables** diese beiden Variablen für Production, Preview und Development hinterlegen:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Die Publishable Key ist für Browser-Apps bestimmt. Niemals einen `service_role`- oder `sb_secret_`-Schlüssel in `NEXT_PUBLIC_*`-Variablen oder Browsercode hinterlegen.

## Lokal starten

Node.js 20 oder neuer installieren und im Projektordner ausführen:

```bash
npm install
npm run dev
```

Dann `http://localhost:3000` öffnen.

## Veröffentlichung mit GitHub Desktop und Vercel

1. ZIP-Datei vollständig entpacken. Der Projektordner muss direkt `package.json`, `app/`, `lib/`, `public/` und `supabase/` enthalten.
2. Ein leeres **privates** GitHub-Repository mit dem Namen `homecare` erstellen.
3. GitHub Desktop installieren und öffnen: `https://desktop.github.com/`.
4. In GitHub Desktop **File → Add Local Repository** wählen und den entpackten HomeCare-Projektordner auswählen. Falls er noch kein Repository ist, **create a repository** wählen.
5. **Publish repository** anklicken und die Option **Keep this code private** aktiviert lassen.
6. In Vercel `https://vercel.com/new` öffnen, GitHub verbinden und das Repository `homecare` importieren.
7. Framework Preset **Next.js** und Root Directory `./` beibehalten. Vor dem Deploy die zwei Supabase-Umgebungsvariablen eintragen.
8. Deploy ausführen. Anschließend die erzeugte `*.vercel.app`-Adresse in Supabase unter **Authentication → URL Configuration** als Site URL und Redirect URL hinterlegen.

Vercel baut die App bei jedem Push auf den verbundenen GitHub-Branch erneut.

## Vivian einladen

1. In HomeCare unten links auf das Benutzerprofil und **Person einladen** klicken.
2. Vivians E-Mail-Adresse eingeben und den Einladungslink erstellen.
3. Den Link an Vivian schicken.
4. Vivian öffnet den Link und registriert sich mit genau dieser E-Mail-Adresse.
5. Falls E-Mail-Bestätigung aktiviert ist, muss sie die Bestätigung öffnen. Der Einladungslink führt sie danach in euren Haushalt.

Der Link ist 14 Tage gültig.

## Noch nicht enthalten

Echte Push-Erinnerungen für iOS/Android sind noch nicht aktiviert. Dafür fehlen noch Service Worker/Push-Subscription-Registrierung, VAPID-Schlüssel und ein serverseitiger geplanter Versand (Cron). Der Benachrichtigungsbutton zeigt deshalb derzeit bewusst an, dass dieser Schritt noch aussteht.

## Sicherheit und Grenzen

- Haushaltsdaten werden über Row Level Security geschützt.
- Einladungslinks sind E-Mail-gebunden, einmalig verwendbar und laufen nach 14 Tagen ab.
- Browsercode verwendet ausschließlich den Publishable Key.
- Der Supabase Secret-/Service-Role-Key gehört niemals in das Frontend.
- Ein erfolgreicher Produktionsbuild wurde in dieser Umgebung noch nicht verifiziert.
