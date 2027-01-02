# Feature Log – Travel Quest RPG

Dieses Dokument beschreibt den aktuellen Funktionsumfang und alle technischen Aspekte von **Travel Quest RPG**. Es dient als lebende Referenz und wird bei jeder funktionalen oder technischen Änderung am Code aktualisiert.

---

## 1. Architektur & Tech-Stack

- **Backend:** FastAPI (Python 3.11+), SQLAlchemy 2.0 (async), PostgreSQL (Produktion via Cloud SQL `talumi-dev:europe-west3:talumi-db`, logische DB `travel_quest`) mit SQLite-Fallback für lokale Entwicklung und Tests.
- **Frontend:** React Native / Expo (TypeScript), Zustand (App-State & Persistenz), TanStack Query (Server-State & Caching), Expo SQLite (Offline-Cache & SyncQueue), Expo Updates (OTA-Auslieferung).
- **Native Zurück-Navigation & Gesten (`frontend/src/utils/backNavigation.tsx`):** Deterministischer LIFO-`BackHandler`-Stack (`useBackHandler`) für Android-Zurück-Button & System-Zurück-Geste sowie `EdgeSwipeBackView` für iOS-Rand-Wischgesten. Unterstützt hierarchisches Zurück-Navigieren über Karten-Pin-Details → Feed-Liste → Tab-History → Kampagnen-Übersicht, schrittweises Zurück im `ProfileWizardScreen` und `CreateCampaignWizardModal` sowie korrektes Schließen aller (auch verschachtelter) Modals.
- **Medien & Push:** Google Cloud Storage (GCS) mit lokalem Filesystem-Fallback (`/media`), Firebase Cloud Messaging (FCM) für Push-Benachrichtigungen.
- **Deployment & Infrastruktur:** Google Cloud Run (`travel-quest-backend` in `europe-west3`), Expo EAS Builds & OTA-Updates, GitHub Actions CI/CD, lokales Docker-Compose-Setup und `deploy.ps1`.
- **Branding & Design-System:** Warmes Reise-RPG-Theme (`frontend/src/theme.ts`: Terrakotta-Rot, tiefes Waldgrün, Pergament-/Sandtöne), weltweit einsetzbar (neutralisiertes Wording statt reiner Japan-Bindung). Texte in der gesamten App (u. a. bei Quests, Loots, Paketen, Filtern, Recaps und im Header) werden stets vollständig ohne Zeilen-Kürzung (`numberOfLines`) dargestellt.

---

## 2. Authentifizierung, Nutzerprofil & Einstellungen

- **Google Sign-In:** Login über Google ID-Token (`POST /api/v1/auth/google`) mit serverseitiger Token-Verifizierung und Ausstellung einer JWT-Session.
- **Dev-Login:** Entwicklungs- und Test-Login (`POST /api/v1/auth/dev-login`) per E-Mail und Anzeigename.
- **Geführter Profil-Wizard (`frontend/src/screens/ProfileWizardScreen.tsx`, `users.onboarding_completed`):**
  - Startet automatisch nach der ersten Registrierung sowie einmalig für Bestandsnutzer beim nächsten App-Start (`onboarding_completed = false`, inkl. idempotenter Startup-Migration in `backend/app/main.py`).
  - 5-stufiger geführter Ablauf: (1) **Nickname**, (2) **Charakter-Designer** (direkt eingebetteter `AvatarBuilderContent` inkl. Live-Vorschau, Zufalls-Generator & 10 Kategorien), (3) **Klassenauswahl** (`default_class_id` mit Perks), (4) **Persönliche Profil-Loots** (bis zu 3 Wunsch-Loots aus dem Katalog, optional/überspringbar) und (5) **Zusammenfassung** („Dein Reise-Held ist bereit!“). Eingehende Einladungs-Deep-Links (`pendingInviteCode`) bleiben über den Wizard hinweg erhalten.
- **Nutzerprofil (`GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`):**
  - Bearbeitbarer Anzeigename / Nickname (`display_name`, direkt änderbar im Profil-Wizard und im `SettingsModal`).
  - **Modulares RPG-Charakter-Avatar-System (`avatar_config`):** Persistente JSON-Konfiguration am Nutzer (`users.avatar_config`, inkl. Startup-Migration in `backend/app/main.py`) mit Validierung über `AvatarConfig` für **Figur & Stil** (`gender`: neutral/inklusiv *Neutral*, *Feminin*, *Maskulin*; alle Kleidung/Frisuren frei kombinierbar; `body_type`: *Schlank*, *Standard*, *Athletisch*, *Muskulös*, *Korpulenter* mit dynamisch skalierender SVG-Körper- & Kleidungsgeometrie; `skin_tone`: 6 Hauttöne für den gesamten Körper) sowie alle 9 Körper-/Ausstattungskategorien: **Kopf** (`head_shape`: Oval, Rund, Markant, Schmal), **Augenfarbe** (`eye_color`: 7 Farben), **Haare** (`hair_style`: 8 Frisuren + 8 Haarfarben), **Kopfbedeckung** (`headwear`: Keine, Basecap, Beanie, Bucket Hat, Entdecker-Hut, Stirnband, Krone + Farben), **Sonnenbrille** (`sunglasses`: Keine, Pilotenbrille, Klassisch, Rund Retro, Sportbrille, Stern-Brille + Farben), **Oberteil** (`top_style`: T-Shirt, Hoodie, Reise-Jacke, Hemd, Pullover, Tanktop + Farben), **Hose** (`pants_style`: Jeans, Cargo-Hose, Shorts, Chino, Jogger, Reiserock + Farben), **Schuhe** (`shoes_style`: Sneaker, Wanderstiefel, Sandalen, Stiefel, Slip-Ons + Farben) sowie **Rucksack/Tasche** (`bag_style`: Keine, Trekking-Pack, Tages-Rucksack, Umhängetasche, Bauchtasche, Kamera-Tasche + Farben). Wird automatisch in Kampagnen-Mitgliedern, Reise-Feed-Events und Kapitel-Leaderboards mitgeliefert.
  - Persistente Standard-Spielerklasse (`default_class_id`), die beim Erstellen oder Beitreten von Reisen vorausgewählt wird.
  - **Bis zu 3 persönliche Profil-Loots** aus dem globalen Loot-Katalog (`personal_loot_template_ids`, gespeichert als JSON-Liste am Nutzer inkl. Abwärtskompatibilität zu `personal_loot_template_id`), die in jeder Reise zusätzlich im XP-Shop verfügbar und gezielt per `template_key` erwerbbar sind.
- **Charakter-Editor & SVG-Renderer (`frontend/src/types/avatar.ts`, `CharacterAvatar.tsx`, `AvatarBuilderModal.tsx`, `AvatarBadge.tsx`):**
  - Vollständig OTA-kompatibler, mehrschichtiger `react-native-svg`-Charakter-Renderer (`CharacterAvatar`) mit Ganzkörper-, Porträt-, Oberkörper-, Unterkörper- und Schuh-Zoom-Modi.
  - Wiederverwendbarer Charakter-Editor (`AvatarBuilderContent` & `AvatarBuilderModal`) mit Live-Ganzkörper- & Badge-Vorschau, Zufalls-Generator (`🎲 Zufällig`), Reset (`↺ Standard`), 10 Kategorie-Tabs, visuellen SVG-Kacheln pro Grafik-Variante und Farb-Swatches.
  - Direkt zugänglich über den Profil-Wizard, `SettingsModal` („Mein Charakter-Avatar“), die Hero-Card im `LootScreen` („🎨 Avatar“) sowie das Avatar-Icon in der Top-Bar des `CampaignHubScreen`; Darstellung in `AvatarBadge` (Reisegruppe, Reise-Feed/`PolaroidCard`, `ChapterRecapModal`).
- **Geräte-Registrierung (`POST /api/v1/auth/devices`):** Speicherung von FCM-Tokens und Plattform-Infos für gezielte Push-Benachrichtigungen.
- **Settings-Modal (`frontend/src/components/SettingsModal.tsx`):**
  - Profil-Einstellungen (inline Nickname-Änderung, Charakter-Avatar, Standardklasse, bis zu 3 persönliche Profil-Loots inkl. Multi-Select-Katalog-Auswahl und einzelnem Entfernen).
  - **Developer Mode** (versteckter/umschaltbarer Entwicklermodus für Diagnose- und Update-Funktionen).
  - **Expo OTA Updates:** Prüfen, Herunterladen und Neustarten für Over-the-Air-Updates direkt aus der App.
  - Logout-Funktion.

---

## 3. Kampagnen- & Gruppenverwaltung (Reisen)

- **4-Stufen-Reise-Wizard (`frontend/src/components/CreateCampaignWizardModal.tsx`):**
  1. **Reise-Details & optionale Story-Kapitel:** Titel, Reiseziel (`location`), Beschreibung und optionaler Story-Kapitel-Modus (Stationen anlegen, per Drag & Drop oder ↑/↓ sortieren, entfernen; bereits hinzugefügte Orte werden aus der Schnell-Auswahlliste ausgeblendet und erscheinen beim Entfernen wieder). Die Spielerklasse wird dabei automatisch aus der Profil-Standardklasse (`default_class_id`, Fallback `map_ranger`) übernommen und kann bei Bedarf später in der Kampagne angepasst werden.
  2. **Quest-Auswahl:** Suche, Scope-Filter (`all`, `matching`, `general`, `country`, `city`), automatisches Location-Matching sowie Paket- und Einzel-Template-Auswahl (`import_package_ids`, `import_template_ids`) – im Kapitel-Modus separat pro Kapitel oder reise-weit (`global`).
  3. **Loot-Auswahl:** Auswahl aus dem globalen Loot-Katalog mit Suche, Kategorie-Filter (`genuss`, `entscheidung`, `komfort`, `erlebnis`), Fehler-/Retry-Zustand bei fehlgeschlagenem Katalog-Abruf und Paket-/Template-Import (`import_loot_package_ids`, `import_loot_template_ids`).
  4. **Einladen & Teilen:** Anzeige des 6-stelligen Einladungscodes, Web-Link & App-Deep-Link inkl. Teilen- und Kopieren-Funktion.
- **Optionale Story-Kapitel (Game-Story-Modus, `CampaignChapter`):**
  - Sequentielle Strukturierung von Reisen/Rundreisen in Stationen/Kapitel (`LOCKED` → `ACTIVE` → `COMPLETED`) über `GET/POST /api/v1/campaigns/{id}/chapters`, `POST /api/v1/campaigns/{id}/chapters/reorder`, `PATCH/DELETE /api/v1/campaigns/{id}/chapters/{chapter_id}`, `POST /api/v1/campaigns/{id}/chapters/{chapter_id}/complete` und `GET /api/v1/campaigns/{id}/chapters/{chapter_id}/recap`.
  - Beim Start einer Reise wird automatisch Kapitel 1 aktiviert; reise-weite Quests (`chapter_id = null`) bleiben kapitelübergreifend aktiv.
  - Nur der Reise-Admin darf Kapitel verwalten und das aktive Kapitel abschließen; beim Abschluss werden alle Quests des Kapitels serverseitig und im UI deaktiviert (kein Abschließen, Fortschritt, Bearbeiten oder Rückgängigmachen mehr), das nächste Kapitel wird automatisch freigeschaltet, ein `chapter_completed`-Meilenstein im Reise-Feed erzeugt und ein Kampagnen-Push versendet.
  - **Kapitel-Recap & Gruppen-Leaderboard (`ChapterRecapModal.tsx`):** Übersicht über Gruppen-XP, gelöste Quests, Abschlüsse, Polaroids und nach Kapitel-XP sortierte Gruppen-Rangliste (direkt nach Abschluss sowie jederzeit über QuestsScreen, AdminScreen und Feed-Meilenstein abrufbar).
- **Kampagnen-Lifecycle:**
  - `PLANNED`: Reise befindet sich in Planung; Quests können vorbereitet und Klassen kostenlos gewechselt werden; Quest-Abschlüsse und Loot-Käufe sind bis zum Start gesperrt.
  - `ACTIVE`: Reise gestartet (`POST /api/v1/campaigns/{id}/start`, inkl. Push-Benachrichtigung an alle Teilnehmer); voller Spielbetrieb.
  - `COMPLETED`: Reise abgeschlossen (`POST /api/v1/campaigns/{id}/complete`); schreibgeschützter Abschlusszustand für Quests und Loot-Käufe.
- **Einladungen & Deep-Linking:**
  - Eindeutiger 6-stelliger Invite-Code pro Kampagne.
  - Web-Landingpage `GET /join/{invite_code}` im Backend mit Reise-Titel, Ort, Einladungscode, Kopier-Button, automatischer Weiterleitung an `travelquest://join/{code}` sowie Download-Fallback für Nutzer ohne installierte App.
  - Dynamische App-Download-Endpunkte `GET /download/android`, `GET /download/ios` und `GET /download/info` (`backend/app/services/app_download.py`), umschaltbar per `APP_DOWNLOAD_MODE` (`dev` vs. `store`): Im Dev/Test-Modus wird über die Expo EAS GraphQL API (`EXPO_TOKEN`, Profil `development`, Channel `ai-draft`, inkl. TTL-Cache und `ANDROID_APK_FALLBACK_URL`) automatisch die zuletzt gebaute Android-APK verlinkt; im Store-Modus wird auf `ANDROID_STORE_URL` (Google Play) und `IOS_STORE_URL` (Apple App Store) weitergeleitet.
  - URL-Schema `travelquest` in `frontend/app.json` und globaler `Linking`-Listener in `frontend/App.tsx`, der eingehende Einladungslinks erkennt und im `CampaignHubScreen` vorbefüllt.
- **Admin-Gatekeeping & Mitgliederverwaltung:**
  - Beitritt per Code (`POST /api/v1/campaigns/join`) startet im Status `PENDING` (inkl. 1:1 FCM-Push an den Admin).
  - Admin kann Anfragen annehmen (`ACTIVE`) oder ablehnen (`REJECTED`) sowie Mitglieder entfernen (`DELETE /api/v1/campaigns/{id}/members/{user_id}`).
- **Admin-Screen (`frontend/src/screens/AdminScreen.tsx`):**
  - Reise starten / abschließen.
  - Einladungscode & Einladungslink teilen.
  - Beitrittsanfragen verwalten und Mitgliederliste einsehen.
  - Quest-Pakete duplikatfrei nachladen (aufklappbar mit Vorschau aller enthaltenen Quests inkl. Einzel-Import pro Quest über `POST /api/v1/campaigns/{id}/quests/import` sowie Import-Ergebnis-Modal mit Liste der neu hinzugefügten Quests, optional direkt in ein Ziel-Kapitel) und eigene Quests inkl. Kapitel-Zuordnung verwalten.
  - Story-Kapitel anlegen, kommende Kapitel per Drag & Drop (`DraggableChapterList.tsx`) oder ↑/↓ umsortieren, löschen (Quests werden automatisch reise-weit), abschließen und Kapitel-Recaps einsehen.
  - Loot-Pakete (aufklappbar mit Vorschau aller enthaltenen Loots inkl. Einzel-Import pro Loot sowie Import-Ergebnis-Modal mit Liste der neu hinzugefügten Loots) und einzelne Katalog-Loots importieren sowie eigene Loots mit XP-Kosten, Scope und Ortsbezug anlegen/löschen.

---

## 4. RPG-System, Klassen, Level & Perks

- **Spielerklassen (`GET /api/v1/rpg/classes`):**
  - **Foodie-Alchemist** (`foodie_alchemist`): Foodie ×1.20, Genuss ×1.10.
  - **Karten-Waldläufer** (`map_ranger`, Standardklasse): Abenteuer ×1.20, Entdecker ×1.15.
  - **Gassen-Scout** (`alley_scout`): Entdecker ×1.20, Kultur ×1.10.
  - **Reise-Barde** (`story_bard`): Social ×1.20, Kultur ×1.15.
- **Quest-Typen (`GET /api/v1/rpg/quest-types`):** 6 Kategorien (`foodie`, `adventure`, `culture`, `social`, `explorer`, `relax`) mit Icon und Farbe.
- **Highest-Perk-Wins-Berechnung:** M:N-Zuordnung zwischen Klassen und Quest-Typen (`class_type_perks`). Bei Quests mit mehreren Typen greift serverseitig automatisch der höchste zutreffende Multiplikator.
- **Level-Kurve (`GET /api/v1/rpg/levels`):** 8 Stufen von Level 1 (*Rucksack-Neuling*, 0 XP) bis Level 8 (*Legende der Reise*, 4.700 XP) mit Gear-Badges (`backpack`, `compass`, `map`, `scroll`, `globe`, `shield`, `laurel`, `crown`) und Rahmenfarben (`AvatarBadge`).
- **Klassenwechsel in der Kampagne (`PATCH /api/v1/campaigns/{id}/me`):**
  - Kostenlos, solange die Reise `PLANNED` ist oder im Status `ACTIVE` noch 0 Quests abgeschlossen wurden (`can_change_class_free`).
  - Danach gegen Einsatz von **200 XP** (`CLASS_CHANGE_XP_COST`), verbucht über `xp_spent` inkl. Neuberechnung des aktuellen Levels; bereits erworbene Loots bleiben erhalten.

---

## 5. Quest-System & Quest-Pakete

- **Hierarchische Scopes:** `general` → `country` → `city` (mit `location_ref`).
- **Quest-Pakete & Templates (`GET /api/v1/rpg/packages`, `GET /api/v1/campaigns/{id}/packages`, `POST /api/v1/campaigns/{id}/packages/import`, `POST /api/v1/campaigns/{id}/quests/import`):**
  - Vorbefüllte Pakete für **Allgemein (Reise-Klassiker)**, **Japan**, **Tokio**, **Kyoto**, **Osaka**, **Nara** und **Hakone**.
  - Duplikatfreier Import ganzer Pakete oder einzelner Quest-Templates über `template_key` inkl. Rückgabe der konkret importierten `imported_items` (`ImportPackagesResponse`) zur Anzeige im Import-Ergebnis-Modal und `already_imported`-Markierung pro Template im aufklappbaren Paket-Viewer des `AdminScreen`.
- **Quest-Varianten & Mechaniken:**
  - **Standard-Quests** (`max_claims = null`): Jeder Teilnehmer kann die Quest abschließen.
  - **First-Claim-Quests** (`max_claims = 1`): Nur der erste Abschluss erhält die XP (Wettlauf-Mechanik).
  - **Co-op-Quests** (`is_coop = true`): Visuell als Gruppen-Mission hervorgehoben; jeder Spieler hakt für sich ab.
  - **Fortschritts-Quests / Progress Bar** (`target_count > 1`, optional `progress_unit`, Tabelle `quest_progress`): Mehrstufige Challenges („Mache etwas X Mal“, u. a. *3× in Landessprache bestellen*, *5 lokale Spezialitäten probieren*, *3 versteckte Spots entdecken*, *Konbini-Trilogie: 3 unbekannte Snacks testen*, *5 Automaten-Drinks testen*, *3-Gänge-Streetfood-Tour*). Spieler zählen Schritte per `+1` / `−1` über `POST /api/v1/campaigns/{id}/quests/{quest_id}/progress` direkt an der `QuestCard` mit visuellem Fortschrittsbalken hoch; der letzte Schritt öffnet das Polaroid-Abschluss-Modal. Beim Rückgängigmachen wird der Fortschritt auf `target_count - 1` zurückgesetzt. Im `AdminScreen` können eigene Fortschritts-Quests mit Ziel-Anzahl und optionaler Einheit angelegt werden.
  - **Schritt-Quests & Schritt-Synchronisation (`step_goal_mode`, Tabelle `campaign_step_logs`, `GET /api/v1/campaigns/{id}/steps/summary`, `POST /api/v1/campaigns/{id}/steps/sync`):**
    - Admins können eigene Schritt-Quests im `AdminScreen` wahlweise als **Tagesziel** (`daily`, z. B. 10.000 Schritte an einem Tag) oder **Reise-Gesamtziel** (`campaign_total`, z. B. 50.000 Schritte über die Reise) anlegen (inkl. Preset-Buttons).
    - Clientseitiger Schritt-Reader (`frontend/src/services/stepTracker.ts`) liest tägliche Schritte seit Reisestart auf **Android via Health Connect (`react-native-health-connect`, `minSdkVersion: 26` via `expo-build-properties`)** und auf **iOS via Apple Health / Bewegung (`expo-sensors` Pedometer)** aus; zusätzlich steht jederzeit eine **manuelle Eingabe als Fallback** im `StepSyncModal` bereit (z. B. für Web, Expo Go oder ältere Builds).
    - Idempotenter Tages-Sync in `campaign_step_logs` aktualisiert automatisch den Fortschritt aller offenen Schritt-Quests (`QuestCard` + Step-Sync-Banner im `QuestsScreen`). Sobald 100 % des Schrittziels erreicht sind, kann der Spieler die Quest regulär (optional mit Polaroid & Notiz) abschließen.
- **Verwaltung & Interaktion (`frontend/src/screens/QuestsScreen.tsx`, `QuestFilterBar.tsx`, `QuestCard.tsx`):**
  - Haupt-Umschalter „Offen“ / „Abgeschlossen“, Suche mit Clear-Button sowie gruppierte **Dropdown-Filter-Pills (`QuestFilterBar`)** für **Land & Ort** (nach Scope `Allgemein` / `Länder` / `Städte & Orte` gruppiert, Mehrfachauswahl & Trefferzahl), **Quest-Typ** (mit Emoji-Icon, Farbakzent & Mehrfachauswahl), **Mehr** (Quest-Art-Highlights: Gepinnt, Klassen-Bonus, First-Claim, Co-op Boss, Schritte, In Arbeit sowie Sortierung nach Standard, Meiste XP oder Fortschritt), 1-Tap-Gepinnt-Toggle und Filter-Reset.
  - Anpinnen wichtiger Quests (`QuestPin`).
  - Vorschau von Quest-Foto-Thumbnails bei abgeschlossenen Quests.
  - Admin-CRUD für eigene Kampagnen-Quests (Erstellen, Bearbeiten, Löschen).
  - Nachträgliches Bearbeiten eigener Abschlüsse (Notiz & Foto mit Edit-Preloading) sowie Rückgängigmachen inkl. serverseitiger XP- und Level-Neuberechnung.

---

## 6. Polaroid-Abschluss, Medien & Live-Reise-Feed

- **Polaroid-Abschluss-Modal (`frontend/src/components/CompleteQuestModal.tsx`):**
  - Optionale Notiz und optionales Beweis-/Erinnerungsfoto (Kamera oder Galerie via `expo-image-picker` mit `exif: true`, `expo-image-manipulator` und nativem `expo-file-system` für `AppDirectories` / Cache-Verzeichnis).
  - **EXIF-GPS-Extraktion (`frontend/src/utils/exifGps.ts`):** Liest beim Auswählen/Aufnehmen eines Fotos vorhandene GPS-Koordinaten (`GPSLatitude`/`GPSLongitude` inkl. Hemisphären-Ref, Dezimal-, Rational- & DMS-Formaten) vor der Bildkomprimierung aus, zeigt den erkannten Standort im Modal an (optional entfernbar) und speichert `completed_lat`/`completed_lng` am `FeedEvent` (inkl. Offline-`SyncQueue` in `frontend/src/offline/db.ts` und Android-Berechtigung `ACCESS_MEDIA_LOCATION` in `frontend/app.json`).
  - Clientseitige Bildkomprimierung (max. 1200 px, JPEG ~75 %) bei Erhalt der lokalen Original-URI (Roh-EXIF-Daten werden beim Upload entfernt).
  - Vollbild-Vorschau-Overlay (`PolaroidPreviewOverlay.tsx`) und Lightbox (`ImageLightboxModal.tsx`).
- **Medien-Upload (`POST /api/v1/media/upload`):** Multipart-Upload in GCS oder lokales `/media`-Verzeichnis mit Rückgabe der öffentlichen URL.
- **Live-Reise-Feed & Quest-Karte (`frontend/src/screens/FeedScreen.tsx`, `PolaroidCard.tsx`, `QuestMapView.tsx`):**
  - Chronologischer Gruppen-Feed (Tab „Reise-Feed“) mit **Umschalter „📰 Liste / 🗺️ Karte“** (inkl. Pin-Zähler) für Quest-Abschlüsse, Level-Ups, Kapitel-Meilensteine und protokollierte Loot-Einlösungen.
  - **Interaktive Leaflet-Karte (`QuestMapView.tsx`, `react-native-webview`):** Zeigt alle abgeschlossenen Quests mit Foto-EXIF-Standort als Polaroid-Thumbnail-Pins auf OpenStreetMap/CartoDB-Voyager-Kacheln inkl. umschaltbarer chronologischer Reiseroute, „Alle zeigen“-Zoom, Tippen auf Pins für Detail-Bottom-Sheet (volle `PolaroidCard` mit Lightbox & Reaktionen) sowie Direkt-Sprung „📍 Auf der Karte anzeigen“ aus einzelnen Feed-Karten. Das native `react-native-webview`-Modul wird OTA-sicher erst zur Laufzeit geprüft und geladen; auf älteren APK-Builds ohne einkompiliertes WebView-Modul erscheint ein Fallback mit Koordinatenliste und externen Maps-Links statt eines Start-Absturzes.
  - Polaroid-Darstellung (inkl. Vollbild-Lightbox beim Antippen) und Emoji-Reaktionen (`🔥`, `😂`, `👏`, `❤️`) sowohl für Quest-Abschlüsse als auch für Loot-Einlösungen (`loot_redeemed`, mit Gold-Akzent, Loot-Icon/-Titel, XP-Badge, optionaler Beschreibung, Polaroid-Foto und Notiz).

---

## 7. Loot-System, Katalog & XP-Shop

- **Kuratierter Loot-Katalog (`backend/app/services/loot_catalog.py`):**
  - **70 vordefinierte Loots:** 50 universelle Reise-Loots (`general`) + 20 Japan-spezifische Loots über die Scopes `general`, `country`, `city` und `place` (Japan, Tokio/Akihabara/Omoide Yokocho, Kyoto/Nishiki-Markt/Gion, Osaka/Dotonbori/Kuromon-Markt, Nara/Nara-Park, Hakone/Owakudani).
  - Organisiert in `LootPackage` und `LootTemplate` (Kategorien: `genuss`, `entscheidung`, `komfort`, `erlebnis`) mit individuellen XP-Kosten.
  - API-Endpunkte: `GET /api/v1/rpg/loot-catalog` (filterbar nach `scope`, `location_ref`, `package_id`, `category`, `search`) und `GET /api/v1/rpg/loot-packages`.
- **Kampagnen-Loot-Pool:**
  - Verwaltung über `GET/POST/DELETE /api/v1/campaigns/{id}/loot/pool`.
  - Duplikatfreier Import von Loot-Paketen (`GET/POST /api/v1/campaigns/{id}/loot/packages[/import]`) und Einzel-Templates (`POST /api/v1/campaigns/{id}/loot/pool/import`) mit Rückgabe der konkret importierten `imported_items` (`ImportLootResponse`) zur Anzeige im Import-Ergebnis-Modal. Im `AdminScreen` lassen sich Loot-Pakete aufklappen, um enthaltene Loots samt XP-Kosten und Beschreibung anzuzeigen und einzeln nachzuladen.
  - Unterstützung eigener Admin-Loots mit Titel, Beschreibung, Icon, XP-Kosten, Scope und Ortsbezug.
- **Zufälliger Level-Up-Loot:** Beim Erreichen eines neuen Levels wird automatisch ein zufälliger Loot (mit Zurücklegen) aus dem Kampagnen-Pool ins Inventar gelegt (`source_type = "level_up"`).
- **Wiederholbarer XP-Shop (`GET /api/v1/campaigns/{id}/loot/overview`, `POST /api/v1/campaigns/{id}/loot/purchase`, `LootScreen.tsx`):**
  - Spieler können verfügbare XP gezielt gegen Loots aus dem `campaign_pool` oder ihren `personal_profile`-Loot eintauschen (mehrfach erwerbbar).
  - Verfolgung von `available_xp`, `xp_spent`, `acquired_count`, `redeemed_count` und Snapshot-Feldern (`template_key_snapshot`, `source_type`, `xp_cost_snapshot`).
  - Anzeige gesperrter Loots mit fehlenden XP sowie Hinweis zur Auswahl eines persönlichen Profil-Loots.
- **Inventar & protokollierte Loot-Einlösung (`GET /api/v1/campaigns/{id}/loot/inventory`, `POST /api/v1/campaigns/{id}/loot/inventory/{item_id}/redeem`, `PATCH /api/v1/campaigns/{id}/loot/inventory/{item_id}/redemption`, `RedeemLootModal.tsx`):**
  - Übersicht offener und bereits eingelöster Loot-Gutscheine.
  - Einlösen bei der Gruppe erfolgt analog zum Quest-Abschluss über `RedeemLootModal` mit optionalem Polaroid-Foto (Kamera/Galerie inkl. `PolaroidPreviewOverlay`) und optionaler Notiz (`LootRedeemRequest`).
  - Erzeugt ein verknüpftes `loot_redeemed`-Event (`feed_events.inventory_item_id`) mit vollständigen Loot-Metadaten, Polaroid, Notiz und Gruppen-Reaktionen im Reise-Feed sowie einen Kampagnen-Push.
  - Bereits eingelöste Loots zeigen im Verlauf Foto-Thumbnail (mit Lightbox) und Notiz und können nachträglich bearbeitet werden (`PATCH .../redemption`).

---

## 8. Offline-First & Synchronisation

- **Lokaler Cache & Queue (`frontend/src/offline/db.ts`, `syncManager.ts`):**
  - Expo SQLite speichert Kampagnen-/Quest-Daten sowie eine lokale `SyncQueue` für Offline-Quest-Abschlüsse (inkl. Text und Foto).
  - Automatischer Flush der Queue bei App-Start/Online-Verbindung.
- **First-to-Sync-Wins-Konfliktlösung:** Bei First-Claim-Quests entscheidet der Server-Eingang über die XP-Vergabe. Zu späte Offline-Abschlüsse behalten Polaroid und Notiz als Erinnerung im Feed (`xp_awarded = 0`, Hinweis im Feed).

---

## 9. Push-Benachrichtigungen (FCM)

- **Direkt-Push (1:1):** Benachrichtigung an Kampagnen-Admins bei neuen Beitrittsanfragen (`send_direct_token_push`).
- **Topic-Push (Kampagne):** Benachrichtigungen an alle Kampagnen-Mitglieder bei Reisestart, Quest-Abschlüssen und Loot-Einlösungen (`send_campaign_topic_push`).

---

## 10. Deployment, CI/CD, Migrationen & Tests

- **CI/CD Workflows (`.github/workflows/` & `frontend/.eas/workflows/`):**
  - `deploy-backend.yml`: Automatisches Bauen und Deployen des FastAPI-Backends auf Google Cloud Run (inkl. automatischer Übergabe von `EXPO_TOKEN` und Dev-Download-Config für Cloud Run DEV).
  - `deploy-frontend-ota.yml`: Automatisches Veröffentlichen von Expo EAS OTA-Updates für reine JS/UI-Änderungen (`ai-draft`, `develop`, `main`).
  - `frontend/.eas/workflows/` (`ai-draft.yml`, `develop.yml`, `production.yml`): Automatische native Android-EAS-Builds per Fingerprint-Prüfung (`fingerprint` → `get-build` → `build` bzw. Fallback `update`), ausgelöst bei nativen/Build-relevanten Änderungen (`app.json`, `eas.json`, `package.json`, Assets, `android/`/`ios/`). Das `development`-Profil erzeugt dabei ein eigenständiges internes Android-APK für den Channel `ai-draft`.
- **Datenbank-Lifecycle (`backend/app/main.py`, `backend/app/services/seed.py`):**
  - Automatische Tabellenerstellung (`Base.metadata.create_all`) sowie idempotente Startup-Schemamigrationen (`_ensure_schema_migrations`) für neue Spalten und PostgreSQL-Check-Constraints.
  - Idempotentes Seeding von Quest-Typen, Spielerklassen, Perks, Quest-Paketen, Loot-Paketen und Loot-Katalog beim Serverstart.
- **Automatisierte Tests (`backend/tests/test_travel_quest.py`):**
  - End-to-End-Integrationstests für Auth, Kampagnen, Quests, First-Claim, Polaroid-Feed, Profil/Standardklasse, Kampagnen-Planungsphase, XP-Klassenwechsel, 4-Stufen-Wizard/Deep-Link, Loot-Katalog (50 generisch + 20 Japan), persönlichen Profil-Loot, wiederholbaren XP-Loot-Kauf, Fortschritts-Quests (`QuestProgress`), Schritt-Quests sowie Story-Kapitel inkl. Quest-Sperre und Gruppen-Leaderboard-Recap.

---

## 11. Geplante Features (Phase 2 / Roadmap)

- OS-Geofencing (max. 15–20 aktive Geofences).
- Mistral KI-Quest-Generator mit Admin-Review-Screen.
- Automatisches Reise-Jahrbuch (PDF-Export) & Highlight-Diashow bei Kampagnen-Status `COMPLETED`.
- Community-Plattform für Quest-Pakete & iOS-Release.
