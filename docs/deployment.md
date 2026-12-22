# Deployment auf Proxmox mit Cloudflare Tunnel

Ziel: Die App läuft als Docker-Compose-Stack in einer Debian-13-VM und ist unter
`https://finanzen.rxf-sys.de` erreichbar (Annahme, anpassbar). Am Router wird kein Port geöffnet.

## 1. VM anlegen

- Debian 13 (netinst), 2 vCPU, 4 GB RAM, 32 GB Disk; Disk auf verschlüsseltem Storage oder mit LUKS.
- QEMU Guest Agent aktivieren, feste IP im LAN.
- Eigener Benutzer, SSH nur mit Key, `unattended-upgrades` aktivieren.
- Docker Engine und Compose-Plugin aus dem offiziellen Docker-Repository installieren.

## 2. Cloudflare Access (zuerst!)

Access muss stehen, bevor der Tunnel den Hostnamen veröffentlicht, sonst ist die App kurz offen.

1. Zero Trust → Access → Applications → *Add an application* → *Self-hosted*.
2. Hostname: `finanzen.rxf-sys.de`. Session Duration z. B. 24 h.
3. Policy *Allow*: Include → Emails → die E-Mail-Adressen aller Haushaltsmitglieder.
4. Login-Methode: One-time PIN oder ein vorhandener Identity Provider.
5. Nach dem Speichern unter *Additional settings* den **Application Audience (AUD) Tag** kopieren.
6. Die Team-Domain notieren (`<team>.cloudflareaccess.com`, steht in den Zero-Trust-Einstellungen).

## 3. Tunnel

1. Zero Trust → Networks → Tunnels → *Create a tunnel* → Typ *Cloudflared*.
2. Den Token aus dem angezeigten Docker-Befehl kopieren (nur den Teil nach `--token`).
3. *Public Hostname*: `finanzen.rxf-sys.de` → Service `http://web:8080`.

## 4. Stack einrichten

```sh
git clone git@github.com:rxf-sys/finance-app.git && cd finance-app
cp .env.example .env            # Werte aus Schritt 2 und 3 eintragen

# Secrets: Ordner nur für deinen Benutzer, Dateien lesbar für die Container-Benutzer
chmod 700 secrets
openssl rand -base64 32 > secrets/fa_db_password
openssl rand -base64 32 > secrets/fa_encryption_key
openssl rand -base64 32 > secrets/restic_password
chmod 644 secrets/fa_db_password secrets/fa_encryption_key secrets/restic_password
```

`fa_encryption_key` und `restic_password` zusätzlich offline sichern (Passwortmanager). Ohne den
Schlüssel lassen sich TOTP-Geheimnisse nicht mehr entschlüsseln, ohne das restic-Passwort keine Backups lesen.

Images kommen aus der GitHub Container Registry (gebaut von der CI auf `main`). Ist das Repo privat,
einmalig anmelden: `echo <PAT mit read:packages> | docker login ghcr.io -u rxf-sys --password-stdin`.

```sh
docker compose pull
docker compose up -d
docker compose exec api python -m app.cli create-owner --email <deine-mail> --name "Robin" --household "Zuhause"
```

## 5. Prüfen

- `https://finanzen.rxf-sys.de` zeigt zuerst die Cloudflare-Anmeldung, danach den App-Login.
- `docker compose ps`: alle Dienste `healthy`.
- Nach dem ersten Login unter *Sicherheit* einen Passkey anlegen.
- Haushaltsmitglieder unter *Haushalt* einladen; ihre E-Mail muss auch in der Access-Policy stehen.

## Backups

Der `backup`-Dienst sichert täglich um 02:30 UTC (`BACKUP_SCHEDULE`) per `pg_dump` in ein restic-Repository
unter `BACKUP_DIR` (Standard `./backups`). Für ein NAS den Share auf der VM mounten und `BACKUP_DIR`
darauf zeigen lassen. Aufbewahrung: 7 täglich, 4 wöchentlich, 12 monatlich.

Nach jedem Lauf prüft `restic check` die Struktur des Repositorys.

**Wiederherstellung testen:** läuft automatisch sonntags um 04:00 UTC (`RESTORE_CHECK_SCHEDULE`). Der Test spielt
den neuesten Snapshot in eine Wegwerf-Datenbank `finance_restore_check` neben der echten ein, prüft Migrationsstand
und Anzahl der Benutzer und löscht sie wieder. Die laufende Datenbank bleibt unberührt. Von Hand:

```sh
docker compose exec backup restic snapshots
docker compose exec backup restore-check.sh            # oder: restore-check.sh <snapshot-id>
# Restore check OK: migration 0e1dedbd7b3d, 2 users, 1234 transactions
```

**Ernstfall: Datenbank aus dem Backup ersetzen.** Das Skript verweigert die Arbeit, solange noch andere
Verbindungen offen sind, und läuft in einer Transaktion: Bricht es ab, bleibt die Datenbank wie sie war.

```sh
docker compose stop api worker web
docker compose exec backup restore.sh latest --confirm   # oder eine Snapshot-ID aus `restic snapshots`
docker compose up -d
```

Auf einer neuen VM zuerst `secrets/` mit denselben Werten anlegen (vor allem `fa_encryption_key` und
`restic_password` aus dem Passwortmanager, siehe Schritt 4), `BACKUP_DIR` auf das alte Repository zeigen
lassen und nur `db` und `backup` starten (`docker compose up -d db backup`), dann wie oben fortfahren.

Zusätzlich einen Proxmox-Backup-Job für die ganze VM anlegen.

## Alarme einrichten

Optional, aber vor echten Daten empfohlen: Ohne diese Einrichtung bleibt ein ausgefallenes Backup unbemerkt.

Backup, Wiederherstellungstest und Worker rufen nach jedem Erfolg eine eigene Adresse auf. Ein Überwachungsdienst
meldet sich, wenn die Aufrufe ausbleiben. So fällt auch auf, wenn der ganze Server steht. Geeignet ist jeder Dienst,
der solche Aufrufe per GET annimmt, zum Beispiel [healthchecks.io](https://healthchecks.io) oder ein Monitor vom Typ
*Push* in [Uptime Kuma](https://github.com/louislam/uptime-kuma). Ein selbst betriebener Dienst sollte auf einem
anderen Gerät laufen als die App.

1. Im Dienst drei Überwachungen anlegen und dort den Meldeweg (E-Mail, Push, ...) einstellen:

   | Überwachung | Erwarteter Abstand | Karenzzeit | Variable in `.env` |
   |---|---|---|---|
   | Worker | 5 Minuten | 15 Minuten | `FA_WORKER_PING_URL` |
   | Backup | 1 Tag | 2 Stunden | `BACKUP_PING_URL` |
   | Wiederherstellungstest | 7 Tage | 1 Tag | `RESTORE_CHECK_PING_URL` |

2. Die drei Adressen in `.env` eintragen und mit `docker compose up -d` übernehmen. Die Adressen enthalten ein
   Token und gehören nicht ins Repo.
3. Prüfen:
   - `docker compose exec backup backup.sh` und `docker compose exec backup restore-check.sh`: Beide Überwachungen
     zeigen einen Eingang.
   - `docker compose stop worker`: Nach etwa 20 Minuten kommt der Alarm. Danach `docker compose start worker`.

Eine fehlgeschlagene Meldung steht als `monitoring ping failed` im Log und bricht weder Backup noch Worker ab.

## Bankabruf mit Enable Banking einrichten

Optional. Ohne diese Einrichtung antworten alle `/api/bank-connections`-Endpunkte mit 503 „Bank sync is not configured“,
die App läuft normal weiter (CSV-Import bleibt).

1. Im [Enable-Banking-Control-Panel](https://enablebanking.com/cp/applications) eine Anwendung anlegen
   (Umgebung *Production*). Den privaten Schlüssel im Browser erzeugen lassen und als PEM herunterladen;
   die angezeigte *Application ID* notieren.
2. **Redirect-URL** der Anwendung eintragen, exakt (HTTPS, siehe `FA_PUBLIC_ORIGIN`):
   `https://finanzen.rxf-sys.de/api/bank-connections/callback`
3. Schlüssel als Secret ablegen (die Datei nicht committen, `secrets/` ist ignoriert):

   ```sh
   cp ~/Downloads/<application-id>.pem secrets/fa_enablebanking_private_key
   chmod 644 secrets/fa_enablebanking_private_key
   ```

4. In `.env` eintragen und mit `docker compose up -d` übernehmen:

   ```sh
   FA_ENABLEBANKING_APP_ID=<application-id>
   FA_ENABLEBANKING_KEY_FILE=./secrets/fa_enablebanking_private_key
   ```

   Fehlt einer der beiden Werte, bleibt der Bankabruf ausgeschaltet.
5. **Eingeschränkter Modus (restricted mode):** Eine nicht vertraglich aktivierte Anwendung darf nur Konten
   abrufen, die im Control Panel mit der Anwendung *verknüpft* wurden („Activate by linking accounts“).
   Jedes Konto, das du in der App verbinden willst, musst du daher zuerst dort verknüpfen und beim Bank
   autorisieren; ein nicht verknüpftes Konto liefert in der App keine Umsätze. Das gilt auch für Konten
   weiterer Haushaltsmitglieder (ungeklärt, ob diese selbst verknüpfen dürfen: im Zweifel macht es der Inhaber der Anwendung).
6. In der App unter *Bank* die Bank wählen und die Freigabe erteilen. Danach die Konten mit lokalen Konten
   verknüpfen. Für ein Konto mit CSV-Historie startet der Abruf standardmäßig am Tag nach der letzten Buchung,
   sonst 90 Tage zurück; das Datum lässt sich beim Verknüpfen ändern.

**Abruflimit:** Viele Banken erlauben nur etwa **4 automatische Abrufe pro Tag** ohne Anwesenheit des Nutzers.
Der Worker ruft deshalb stündlich nur Verbindungen ab, deren letzter Abruf mehr als 6 Stunden zurückliegt
(sieben Tage Überlappung gegen Nachbuchungen). Der manuelle Abruf ist auf einmal pro 15 Minuten begrenzt.
Meldet die Bank ein Limit (429), versucht der Worker es später erneut. Die Freigabe läuft je nach Bank nach
höchstens 90 bis 180 Tagen ab; dann erscheint eine Benachrichtigung und die Verbindung muss erneuert werden.

## Push-Benachrichtigungen einrichten

Optional. Ohne diese Einrichtung zeigt die Karte *Push-Benachrichtigungen* unter *Sicherheit* „auf dem Server nicht
eingerichtet“, `/api/push/subscriptions` und `/api/push/test` antworten mit 503 „Push is not configured“.
Die Benachrichtigungen in der App funktionieren unverändert.

1. VAPID-Schlüssel erzeugen und als Secret ablegen (die Datei nicht committen, `secrets/` ist ignoriert):

   ```sh
   docker compose run --rm api python -m app.cli generate-vapid-key > secrets/fa_vapid_private_key
   chmod 644 secrets/fa_vapid_private_key
   ```

2. In `.env` eintragen und mit `docker compose up -d` übernehmen:

   ```sh
   FA_VAPID_KEY_FILE=./secrets/fa_vapid_private_key
   FA_VAPID_SUBJECT=mailto:du@example.com   # optional
   ```

   `FA_VAPID_SUBJECT` ist die Kontaktadresse für die Push-Dienste der Browser (`mailto:...` oder `https://...`).
   Ohne Angabe gilt `FA_PUBLIC_ORIGIN`, sofern es mit `https://` beginnt.
3. In der App unter *Sicherheit* bei *Push-Benachrichtigungen* den Schalter *Auf diesem Gerät* einschalten und die
   Berechtigung des Browsers erteilen. Jedes Gerät und jeder Browser schaltet sich selbst ein.
4. Prüfen: *Test senden* drücken. Es erscheint „Testbenachrichtigung“ auf dem Gerät. Bleibt sie aus, meldet die
   Karte, ob der Push-Dienst die Nachricht abgelehnt hat oder das Gerät dort nicht mehr bekannt war (es wird dann
   entfernt und muss neu eingeschaltet werden).

**Neuer Schlüssel:** Abos sind an den öffentlichen Schlüssel gebunden. Wird `fa_vapid_private_key` ausgetauscht,
werden alle bestehenden Geräte-Abos ungültig; jedes Gerät muss den Schalter aus- und wieder einschalten
(die App ersetzt dabei das alte Abo). Den Schlüssel deshalb wie die anderen Secrets sichern.

**iPhone und iPad:** Push funktioniert dort nur in der installierten App. In Safari über *Teilen* →
*Zum Home-Bildschirm* hinzufügen und die App von dort öffnen; im normalen Safari-Tab ist der Schalter gesperrt.

**Versand:** Der worker prüft alle 2 Minuten auf neue Hinweise und schickt sie an die Geräte des jeweiligen
Mitglieds. Hinweise, die älter als 24 Stunden sind, werden nicht mehr gepusht. Im Log stehen bei Fehlern nur
Statuscode und Push-Dienst, nie Inhalte.

**Ruhezeiten:** Zwischen 22 und 7 Uhr (Europe/Berlin) wird nichts gepusht. Hinweise aus der Nacht gehen mit dem
ersten Lauf nach 7 Uhr raus. *Test senden* gilt nicht als Hinweis und funktioniert auch nachts.

**Abmelden:** Beim Abmelden über die App wird das Abo dieses Geräts entfernt; nach der nächsten Anmeldung muss
der Schalter wieder eingeschaltet werden. Die Abos anderer Geräte bleiben bestehen.

## Updates

Releases sind Git-Tags `vX.Y.Z`; die CI baut dafür Images mit den Tags `X.Y.Z` und `X.Y`. In `.env` steht
die Version, die laufen soll (`APP_VERSION=1.0.0`).

```sh
git pull
# APP_VERSION in .env auf die neue Version setzen
docker compose pull && docker compose up -d   # Migrationen laufen beim Start des api-Dienstes
```

**Rollback:** `APP_VERSION` auf die vorige Version zurücksetzen und `docker compose up -d`. Hat die neue
Version Migrationen mitgebracht, vorher das Backup von vor dem Update einspielen (siehe *Backups*), weil
die alte Version das neue Schema nicht kennt. Vor einem Update daher ein Backup auslösen:
`docker compose exec backup backup.sh`.

**Neue Version veröffentlichen:** `version` in `backend/pyproject.toml` und `frontend/package.json`
anheben (`cd backend && uv lock`), mergen, dann auf `main` taggen: `git tag v1.0.1 && git push origin v1.0.1`.
Die CI bricht ab, wenn Tag und Version nicht übereinstimmen.

## Fehlerbilder

- **403 „Cloudflare Access token missing“**: Aufruf ging am Tunnel vorbei, oder die Access-App fehlt.
- **403 „token invalid“**: `FA_CF_ACCESS_AUD` oder `FA_CF_ACCESS_TEAM_DOMAIN` in `.env` prüfen.
- **Passkey-Fehler**: `FA_WEBAUTHN_RP_ID` muss genau der Hostname sein, `FA_PUBLIC_ORIGIN` die volle URL.
- **Backup meldet „repository is already locked“**: Ein abgebrochener Lauf hat eine Sperre hinterlassen. Läuft gerade
  kein Backup, hilft `docker compose exec backup restic unlock`.
- **TOTP-Gerät verloren**: `docker compose exec api python -m app.cli reset-totp --email <mail>`.
- **Passwort vergessen oder Passkey verloren**: `docker compose exec api python -m app.cli reset-password --email <mail>`
  setzt ein neues Passwort, hebt eine Sperre auf und beendet alle Sitzungen. Mit `--remove-passkeys` werden
  zusätzlich alle Passkeys gelöscht (z. B. bei gestohlenem Gerät); danach unter *Sicherheit* neu anlegen.
