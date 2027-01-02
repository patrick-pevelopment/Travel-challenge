# Changelog – Travel Quest RPG

Alle nennenswerten Änderungen an diesem Projekt werden in dieser Datei dokumentiert.
Das Format orientiert sich an [Keep a Changelog](https://keepachangelog.com/de/1.1.0/).

---

## [Unreleased]

### Added
- **Foto-EXIF-Geo-Daten & interaktive Leaflet-Quest-Karte im Reise-Feed (`exifGps.ts`, `QuestMapView.tsx`, `CompleteQuestModal.tsx`, `FeedScreen.tsx`, `PolaroidCard.tsx`, `models.py`, `schemas.py`, `quests.py`, `feed.py`, `main.py`):**
  - Neue optionale Felder `feed_events.completed_lat` und `feed_events.completed_lng` (inkl. idempotenter Startup-Schemamigration in `backend/app/main.py`), unterstützt in `POST /api/v1/campaigns/{id}/quests/{quest_id}/complete`, `PATCH /api/v1/campaigns/{id}/quests/{quest_id}/completion` (inkl. `clear_location`) und `FeedEventOut`.
  - Neues Utility `frontend/src/utils/exifGps.ts`: Liest beim Auswählen/Aufnehmen von Quest-Fotos via `expo-image-picker` (`exif: true`) vorhandene GPS-EXIF-Daten (Dezimal-, Rational- & DMS-Formate inkl. N/S/E/W-Ref) **vor** der clientseitigen Bildkomprimierung aus; zeigt den erkannten Standort im `CompleteQuestModal` an (optional entfernbar) und speichert ihn auch offline-fähig in `frontend/src/offline/db.ts` (`sync_queue`).
  - `android.permission.ACCESS_MEDIA_LOCATION` in `frontend/app.json` ergänzt, damit Android 10+ GPS-EXIF-Daten aus Galerie-Fotos nicht redigiert.
  - Neue Leaflet-Kartenansicht `QuestMapView.tsx` (via `react-native-webview` auf Mobilgeräten und `iframe` im Web) mit OpenStreetMap/CartoDB-Voyager-Kacheln, Polaroid-Thumbnail-Pins, umschaltbarer chronologischer Reiseroute, „Alle zeigen“-Zoom und nativem Detail-Bottom-Sheet (`PolaroidCard` inkl. Lightbox & Reaktionen).
  - Neuer Umschalter **„📰 Liste / 🗺️ Karte“** (inkl. Pin-Zähler) im `FeedScreen` sowie `📍 Auf der Karte anzeigen`-Shortcut direkt an geotaggten `PolaroidCard`-Einträgen.
  - Neuer Backend-Integrationstest `test_quest_completion_photo_exif_coordinates` in `backend/tests/test_travel_quest.py`.
- **Protokollierte Loot-Einlösung mit Polaroid & Notiz im Reise-Feed (`RedeemLootModal.tsx`, `LootScreen.tsx`, `PolaroidCard.tsx`, `loot.py`, `feed.py`, `models.py`, `schemas.py`, `main.py`):**
  - Neues optionales Feld `feed_events.inventory_item_id` (inkl. idempotenter Startup-Schemamigration in `backend/app/main.py`) verknüpft `loot_redeemed`-Feed-Events direkt mit dem eingelösten `UserInventoryItem`.
  - `POST /api/v1/campaigns/{id}/loot/inventory/{item_id}/redeem` akzeptiert nun optional `note`, `polaroid_url`, `original_local_uri` und `client_completed_at` (abwärtskompatibel bei leerem Body); neuer Endpunkt `PATCH /api/v1/campaigns/{id}/loot/inventory/{item_id}/redemption` ermöglicht das nachträgliche Bearbeiten von Foto und Notiz.
  - `FeedEventOut` liefert nun `inventory_item_id`, `loot_title`, `loot_icon`, `loot_description` und `loot_xp_cost`; `InventoryItemOut` liefert `redemption_event_id`, `redemption_note`, `redemption_polaroid_url` und `redemption_original_local_uri`.
  - Neue Komponente `RedeemLootModal` (analog zu `CompleteQuestModal`) zum Protokollieren der Loot-Einlösung mit Kamera-/Galerie-Foto inkl. `PolaroidPreviewOverlay` und optionaler Notiz; im `LootScreen` zeigen bereits eingelöste Loots nun Foto-Thumbnail (mit Lightbox), Notiz und einen `✏️ Foto / Notiz`-Button.
  - `PolaroidCard` rendert `loot_redeemed`-Events im Reise-Feed nun als vollwertige Polaroid-Karte mit Gold-Akzent, `AvatarBadge`, `🎁 Loot eingelöst`-Badge, Foto-Lightbox, Notiz und Emoji-Reaktionen.
  - Neuer Backend-Integrationstest `test_loot_redemption_with_polaroid_note_feed_and_edit` in `backend/tests/test_travel_quest.py`.
- **Dynamischer APK- & Store-Download-Fallback auf der Deep-Link-Landingpage (`app_download.py`, `main.py`, `config.py`, `deploy-backend.yml`):**
  - Neue Backend-Endpunkte `GET /download/android`, `GET /download/ios` und `GET /download/info` sowie neuer Service `backend/app/services/app_download.py`.
  - Über `APP_DOWNLOAD_MODE` (`dev` | `store`) umschaltbar: Im aktuellen Dev/Test-Modus (`dev`) fragt das Backend per Expo EAS GraphQL API (`EXPO_TOKEN`, Profil `development`, Channel `ai-draft`, mit 10-Minuten-In-Memory-Cache und `ANDROID_APK_FALLBACK_URL`) automatisch die zuletzt gebaute Android-APK ab und leitet `/download/android` per `302` (`Cache-Control: no-store`) direkt darauf weiter. Für den späteren Store-Release genügt das Umschalten auf `APP_DOWNLOAD_MODE=store` mit `ANDROID_STORE_URL` und `IOS_STORE_URL`.
  - Die Einladungs-Landingpage `GET /join/{invite_code}` zeigt nun unterhalb von „In Travel Quest App öffnen“ den Bereich **„App noch nicht installiert?“** mit direktem APK-Download-Button (inkl. Channel-/Versions-Hinweis im Dev-Modus) bzw. Google-Play-/App-Store-Buttons im Store-Modus.
  - `deploy-backend.yml` übergibt das bestehende GitHub-Secret `EXPO_TOKEN` im DEV-Deploy automatisch per `--update-env-vars` an Cloud Run.
  - Neuer Backend-Integrationstest `test_join_deeplink_and_app_download_dev_and_store_modes` in `backend/tests/test_travel_quest.py`.
- **Quest- & Loot-Paket-Vorschau, Einzel-Import & Import-Zusammenfassung (`AdminScreen.tsx`, `quests.py`, `loot.py`, `campaigns.py`, `schemas.py`):**
  - `ImportPackagesResponse` (`POST /api/v1/campaigns/{id}/packages/import`, neu `POST /api/v1/campaigns/{id}/quests/import`) und `ImportLootResponse` (`POST /api/v1/campaigns/{id}/loot/packages/import`, `POST /api/v1/campaigns/{id}/loot/pool/import`) liefern nun zusätzlich `imported_items` mit den konkret neu hinzugefügten Quests bzw. Loots zurück; `GET /api/v1/campaigns/{id}/packages` liefert nun auch die enthaltenen `templates` inkl. `already_imported`-Status.
  - Beim Importieren eines Quest- oder Loot-Pakets (und beim Katalog-Import) im `AdminScreen` zeigt ein scrollbares Ergebnis-Modal nun alle neu importierten Quests bzw. Loots (Icon, Titel, XP, Metadaten und Beschreibung) statt nur der Anzahl.
  - In den Listen **„Quest-Pakete nachladen“** und **„Loot-Pakete nachladen“** lässt sich jedes Paket aufklappen, um alle enthaltenen Quests bzw. Loots anzusehen (inkl. Status `✓ Geladen`) und fehlende Einträge direkt einzeln per `＋ Import` nachzuladen (bei Quests inkl. gewähltem Ziel-Kapitel).
  - Neue Backend-Integrationstests `test_loot_package_import_returns_imported_items_and_single_import` und `test_quest_package_import_returns_imported_items_and_single_import` in `backend/tests/test_travel_quest.py`.
- **Geführter Profil-Wizard beim ersten Start / nach Registrierung (`ProfileWizardScreen.tsx`, `users.onboarding_completed`):**
  - Neues serverseitiges Flag `users.onboarding_completed` (Standard `false`, inkl. idempotenter Startup-Schemamigration in `backend/app/main.py`), sodass der Wizard sowohl für neue Registrierungen als auch einmalig für bestehende Nutzer beim nächsten App-Start erscheint.
  - 5-stufiger geführter Ablauf: **Nickname**, direkt eingebetteter **Charakter-Designer** (`AvatarBuilderContent` aus `AvatarBuilderModal.tsx`), **Klassenauswahl** (`default_class_id`), **persönliche Profil-Loots** (bis zu 3 Wunsch-Loots aus dem Katalog, optional/überspringbar) und **Abschluss-Zusammenfassung** mit atomarem Speichern über `PATCH /api/v1/auth/me`.
  - Neuer Backend-Integrationstest `test_profile_wizard_onboarding_and_three_personal_loots` in `backend/tests/test_travel_quest.py`.
- **Inline-Nickname-Änderung im Profil (`SettingsModal.tsx`):**
  - Nutzer können ihren Anzeigenamen (`display_name`) nun direkt im Profil-Bereich der Einstellungen bearbeiten und speichern (inkl. automatischer Aktualisierung von Kampagnen und Feed).
- **Modulares RPG-Charakter-Avatar-System (`AvatarConfig`, `CharacterAvatar.tsx`, `AvatarBuilderModal.tsx`):**
  - Neues Feld `users.avatar_config` (inkl. idempotenter Startup-Schemamigration in `backend/app/main.py`) sowie validiertes Pydantic-Schema `AvatarConfig` in `PATCH /api/v1/auth/me`, `UserOut`, `CampaignMemberOut`, `FeedEventOut` und `ChapterLeaderboardEntryOut`.
  - Mehrschichtiger, OTA-kompatibler `react-native-svg`-Charakter-Renderer (`CharacterAvatar.tsx`) und Optionskatalog (`frontend/src/types/avatar.ts`) mit neutraler **Geschlechter-/Stil-Auswahl** (`gender`: *Neutral*, *Feminin*, *Maskulin* — alle Frisuren & Kleidungsstücke frei kombinierbar), **5 Körpertypen** (`body_type`: *Schlank*, *Standard*, *Athletisch*, *Muskulös*, *Korpulenter* mit parametrischer Körper-, Kleidungs- & Rucksack-Geometrie), **6 Hauttönen** unter *Figur & Stil* sowie unterschiedlichen Vektor-Grafiken und Farbpaletten für alle 9 Kategorien: **Kopf** (4 Formen), **Augenfarbe** (7 Farben), **Haare** (8 Frisuren + 8 Farben), **Kopfbedeckung** (7 Varianten + Farben), **Sonnenbrille** (6 Varianten + Farben), **Oberteil** (6 Varianten + Farben), **Hose** (6 Varianten + Farben), **Schuhe** (5 Varianten + Farben) und **Rucksack/Tasche** (6 Varianten + Farben).
  - Interaktiver Charakter-Editor (`AvatarBuilderModal.tsx`) mit Ganzkörper- & Badge-Live-Vorschau, `🎲 Zufällig`-Generator, Reset, Kategorie-Tabs (inkl. *Figur & Stil*) und visuellen SVG-Kacheln; erreichbar über `SettingsModal`, die Hero-Card im `LootScreen` und die Top-Bar des `CampaignHubScreen`.
  - Integration des eigenen Avatars in `AvatarBadge.tsx`, `LootScreen.tsx`, `PolaroidCard.tsx` und `ChapterRecapModal.tsx` sowie neuer Backend-Integrationstest `test_character_avatar_customization_and_propagation`.
- **Drag-&-Drop-Sortierung für Story-Kapitel & gefilterte Schnell-Auswahl (`DraggableChapterList.tsx`, `CreateCampaignWizardModal.tsx`, `AdminScreen.tsx`, `chapters.py`):**
  - Neue rein JS-basierte, OTA-kompatible Komponente `DraggableChapterList` (auf Basis von `PanResponder` + `Animated`) zum Umsortieren von Kapiteln per `⋮⋮`-Drag-Handle (zusätzlich zu `↑`/`↓`-Buttons) im Reise-Wizard und im `AdminScreen`.
  - Neuer Backend-Endpunkt `POST /api/v1/campaigns/{id}/chapters/reorder` (Admin-only, inkl. Schutz für bereits aktive/abgeschlossene Kapitel) sowie neuer Integrationstest `test_chapter_reordering_planned_and_active`.
  - Bereits als Kapitel hinzugefügte Orte werden automatisch aus der Kapitel-Schnell-Auswahlliste im Reise-Wizard ausgeblendet (und erscheinen wieder, falls das Kapitel entfernt wird).
- **Automatische native Android-EAS-Builds per Fingerprint-Workflow (`frontend/.eas/workflows/`):**
  - Neue EAS-Workflows `ai-draft.yml` (Profil `development`), `develop.yml` (Profil `preview`) und `production.yml` (Profil `production`) nach Talumi-Vorbild: Prüfen bei nativen/Build-relevanten Änderungen (`app.json`, `eas.json`, `package.json`, Assets, `android/`/`ios/`) den Android-Fingerprint und starten automatisch einen neuen nativen Build, falls noch kein passender Build existiert (sonst OTA-Update).
- **Optionale Story-Kapitel (Game-Story-Modus) inkl. Kapitel-Recap & Gruppen-Leaderboard (`CampaignChapter`, `ChapterRecapModal`):**
  - Neues Datenbankmodell `CampaignChapter` (`campaign_chapters`) mit sequentiellem Status (`LOCKED` → `ACTIVE` → `COMPLETED`), neues optionales Feld `chapter_id` an `Quest` und `FeedEvent`, neuer Feed-Event-Typ `chapter_completed` sowie idempotente Startup-Schemamigration in `backend/app/main.py`.
  - Neue API-Route `backend/app/api/routes/chapters.py` mit `GET/POST /api/v1/campaigns/{id}/chapters`, `PATCH/DELETE /api/v1/campaigns/{id}/chapters/{chapter_id}`, `POST /api/v1/campaigns/{id}/chapters/{chapter_id}/complete` (Admin-only) und `GET /api/v1/campaigns/{id}/chapters/{chapter_id}/recap`.
  - Sequentielle Story-Logik: Beim Start einer Reise wird automatisch Kapitel 1 aktiviert; reise-weite Quests (`chapter_id = null`) bleiben immer aktiv. Beim Abschluss des aktiven Kapitels werden dessen Quests serverseitig deaktiviert (kein Abschließen, Fortschritt, Bearbeiten oder Rückgängigmachen mehr), das nächste Kapitel wird automatisch freigeschaltet, ein `chapter_completed`-Feed-Meilenstein angelegt und ein Kampagnen-Push gesendet.
  - **Wizard & Admin:** Optionaler Kapitel-Builder in Schritt 1 & separate Quest-Auswahl pro Kapitel (inkl. Location-Matching) in Schritt 2 des `CreateCampaignWizardModal`; Kapitel-Verwaltung sowie Ziel-Kapitel-Auswahl für Paket-Importe und eigene Quests im `AdminScreen`.
  - **Quests, Feed & Recap-Modal:** Horizontale Story-Kapitel-Leiste mit Status-Banner, Deaktivierungs-Badges an `QuestCard`, hervorgehobene Kapitel-Abschluss-Karte im `FeedScreen`/`PolaroidCard` und neues `ChapterRecapModal` mit Kapitel-Statistiken (Gruppen-XP, gelöste Quests, Abschlüsse, Polaroids) und Gruppen-Leaderboard.
  - Neuer Backend-Integrationstest `test_story_chapters_lifecycle_locking_and_recap_leaderboard` in `backend/tests/test_travel_quest.py`.
- **Schritt-Quests & Schritt-Synchronisation (`step_goal_mode`, `CampaignStepLog`, `StepSyncModal`):**
  - Neues Datenbankmodell `CampaignStepLog` (`campaign_step_logs`), neues Feld `step_goal_mode` (`daily` | `campaign_total`) an `Quest`/`QuestTemplate` inkl. Startup-Schemamigration sowie neue API-Endpunkte `GET /api/v1/campaigns/{id}/steps/summary` und `POST /api/v1/campaigns/{id}/steps/sync`.
  - Serverseitige Prüfung in `complete_quest`, dass Schritt-Quests erst nach Erreichen von 100 % des Schrittziels abgeschlossen werden können, sowie automatische Fortschrittsberechnung für Tages- und Reise-Gesamtziele.
  - Native Schritt-Integration (`frontend/src/services/stepTracker.ts`) für **Android Health Connect** (`react-native-health-connect`) und **iOS Apple Health / Bewegung** (`expo-sensors` Pedometer) inkl. Berechtigungen & Plugins in `frontend/app.json` sowie graceful **manueller Fallback-Eingabe** im neuen `StepSyncModal`.
  - Schritt-Sync-Banner im `QuestsScreen`, Schritt-Quest-Darstellung & Sync-Button an der `QuestCard` sowie Schritt-Quest-Erstellung (Tagesziel / Reise-Gesamtziel + Ziel-Presets) im `AdminScreen`.
  - Neuer Backend-Integrationstest `test_step_quests_and_step_sync_lifecycle` in `backend/tests/test_travel_quest.py`.
- **Fortschritts-Quests mit Progress Bar (`target_count`, `progress_unit`, `QuestProgress`):**
  - Mehrstufige Challenges („Mache etwas X Mal“) inkl. neuem Endpunkt `POST /api/v1/campaigns/{id}/quests/{quest_id}/progress`, automatischer Startup-Migration (`quest_templates`/`quests`) und Synchronisation bei Abschluss sowie Schritt-zurück (`target_count - 1`) beim Rückgängigmachen.
  - Neue und umgestellte Fortschritts-Quests in den Seed-Paketen (`gen_local_greeting` → 3 Bestellungen, `jp_konbini_mystery` → 3 Konbinis, `osa_kuromon_tasting` → 3 Spezialitäten, sowie neu `gen_5_local_dishes`, `gen_3_new_places` und `jp_5_vending_machines`); idempotentes Seeding aktualisiert bestehende Templates inkl. Titel, Beschreibung, XP und Zielwert.
  - Visueller Fortschrittsbalken mit `+1` / `−1` Buttons direkt auf `QuestCard`, Ziel-Hinweis im `CompleteQuestModal`, Badge im `CreateCampaignWizardModal` und Formularfelder (Ziel-Anzahl & Einheit) beim Anlegen eigener Quests im `AdminScreen`.
  - Neuer Integrationstest `test_progress_bar_quests_lifecycle` in `backend/tests/test_travel_quest.py`.
- **4-Stufen-Reise-Wizard (`CreateCampaignWizardModal`):** Geführte Kampagnenerstellung mit Reise-Details & Zielort (`location`), Quest-Auswahl inkl. Location-Matching/Suche/Scope-Filter, Loot-Katalog-Auswahl sowie Einladungs- und Teilen-Schritt.
- **Kuratierter Loot-Katalog & Loot-Pakete (`backend/app/services/loot_catalog.py`):** 70 vordefinierte Loots (50 generische Reise-Loots + 20 Japan-spezifische Loots) mit Scopes `general`, `country`, `city` und `place` sowie Kategorien (`genuss`, `entscheidung`, `komfort`, `erlebnis`).
- **Neue Loot-Modelle & API-Endpunkte:** `LootPackage`, `LootTemplate`, `GET /api/v1/rpg/loot-catalog`, `GET /api/v1/rpg/loot-packages`, `GET /api/v1/campaigns/{id}/loot/packages`, `POST /api/v1/campaigns/{id}/loot/packages/import`, `POST /api/v1/campaigns/{id}/loot/pool/import`.
- **Wiederholbarer XP-Loot-Shop:** Neue Endpunkte `GET /api/v1/campaigns/{id}/loot/overview` und `POST /api/v1/campaigns/{id}/loot/purchase` sowie komplett überarbeiteter `LootScreen` mit XP-Budget, Kauf aus Kampagnen-Pool oder persönlichem Profil-Loot und Statistik-Übersicht.
- **Nutzerprofil-Verwaltung (`PATCH /api/v1/auth/me` & `SettingsModal`):** Bearbeitung von Anzeigename, Standard-Spielerklasse (`default_class_id`) und persönlichem Lieblings-Loot (`personal_loot_template_id`).
- **Kampagnen-Planungsphase (`PLANNED` → `ACTIVE`):** Neuer Endpunkt `POST /api/v1/campaigns/{id}/start` inkl. Start-Button im `AdminScreen` und Push-Benachrichtigung; Quest-Abschlüsse und Loot-Käufe sind in `PLANNED` und `COMPLETED` gesperrt.
- **Flexibler Klassenwechsel (`PATCH /api/v1/campaigns/{id}/me`):** Kostenloser Klassenwechsel in `PLANNED` oder bei 0 abgeschlossenen Quests, danach gegen **200 XP** (`CLASS_CHANGE_XP_COST`) mit `xp_spent`-Tracking.
- **Web-Einladungsseite & Deep-Linking:** Neue HTML-Landingpage `GET /join/{invite_code}` im Backend, Custom URL Scheme `travelquest://` in `frontend/app.json` sowie `Linking`-Handler in `frontend/App.tsx` und `extractInviteCodeFromUrl` / `buildInviteLinks` im API-Client.
- **Automatische Startup-Schemamigrationen:** `_ensure_schema_migrations` in `backend/app/main.py` ergänzt neue Spalten und PostgreSQL-Check-Constraints idempotent beim Start.
- **Erweiterte Backend-Tests:** 4 neue Integrationstests in `backend/tests/test_travel_quest.py` für Profil/Planungsphase/XP-Klassenwechsel, Wizard/Deep-Link, XP-Loot-Shop/Profil-Loot und den 70-Item-Loot-Katalog.

### Changed
- **Persönliche Profil-Loots auf bis zu 3 Slots erhöht (`models.py`, `auth.py`, `loot.py`, `SettingsModal.tsx`, `LootScreen.tsx`):**
  - Nutzer können nun bis zu **3 persönliche Wunsch-Loots** (`personal_loot_template_ids`, inkl. Startup-Migration & Abwärtskompatibilität zu `personal_loot_template_id`) im Profil-Wizard und im `SettingsModal` (Multi-Select-Katalog & einzelnes Entfernen) festlegen.
  - Alle bis zu 3 Profil-Loots erscheinen im XP-Shop (`GET /api/v1/campaigns/{id}/loot/overview`) und können gezielt über `template_key` (`POST /api/v1/campaigns/{id}/loot/purchase`) erworben werden.
- **Klassenauswahl aus Kampagnen-Erstellung entfernt (`CreateCampaignWizardModal.tsx`, `CampaignHubScreen.tsx`):**
  - Die Auswahl der Spielerklasse in Schritt 1 des Reise-Wizards wurde entfernt; beim Erstellen einer Kampagne wird automatisch die im Nutzerprofil hinterlegte Standardklasse (`default_class_id`, Fallback `map_ranger`) serverseitig verwendet.
- **Vollständige Textanzeige ohne Abschneiden (app-weit):**
  - Alle `numberOfLines`- und `ellipsizeMode`-Kürzungen (inkl. fester `maxWidth`-Beschränkung in `QuestFilterBar`) wurden in `CreateCampaignWizardModal`, `AdminScreen`, `ChapterRecapModal`, `PolaroidPreviewOverlay`, `QuestFilterBar`, `SettingsModal` und `App` entfernt, sodass Texte bei Loots, Quests, Paketen, Filtern, Recaps, Polaroids, Links und im Header immer vollständig und ohne Auslassungspunkte sichtbar sind.
- **Übersichtliche gruppierte Quest-Filterleiste (`frontend/src/components/QuestFilterBar.tsx`, `frontend/src/screens/QuestsScreen.tsx`):**
  - Die flache Chip-Leiste unterhalb des Haupt-Umschalters „Offen / Abgeschlossen“ wurde durch kompakte **Dropdown-Filter-Pills** ersetzt: **📍 Ort ▾** (gruppiert nach *Allgemein*, *Länder* und *Städte & Orte* inkl. Trefferzahl & Mehrfachauswahl), **🏷️ Typ ▾** (mit Typ-Icon, Farbakzent, Trefferzahl & Mehrfachauswahl), **⚡ Mehr ▾** (Quest-Art-Highlights wie *Klassen-Bonus*, *First-Claim*, *Co-op Boss*, *Schritte*, *In Arbeit* sowie Sortierung nach *Standard*, *Meiste XP* oder *Fortschritt*), 1-Tap-Toggle **📌 Gepinnt** und **✕ Zurücksetzen** bei aktiven Filtern.
  - Suchfeld um einen `✕`-Clear-Button erweitert; Orts- und Typ-Optionen orientieren sich dynamisch am aktuell gewählten Kapitel und Status.
- **Android `minSdkVersion: 26` über `expo-build-properties` (`frontend/app.json`, `frontend/package.json`):** Für `react-native-health-connect` (`androidx.health.connect:connect-client`) auf API Level 26 (Android 8.0+) angehoben, damit der native Android-EAS-Build erfolgreich durchläuft.
- **Standalone-APK für `ai-draft` (`frontend/eas.json`):** `developmentClient: true` im `development`-Profil entfernt, sodass `ai-draft`-Builds direkt als eigenständiges internes Android-APK installierbar sind.
- **Weltweites Reise-RPG-Branding:** Neutralisierung rein Japan-spezifischer Texte, Icons und Gear-Badges (`map`, `globe`, Standardklasse `map_ranger`, Tab-Umbenennung „Polaroids“ → „Reise-Feed“, Theme-Kommentare).
- **Admin-Screen erweitert:** Zusätzliche Bereiche zum Starten geplanter Reisen, Teilen von Einladungslinks, Importieren von Loot-Paketen und einzelnen Katalog-Loots sowie Erstellen eigener Loots mit XP-Kosten, Scope und Ortsbezug.
- **Idempotentes Seeding erweitert:** `seed_initial_data` aktualisiert bestehende Quest-Typen, Spielerklassen, Loot-Pakete und Loot-Templates zuverlässig bei jedem Start.

### Fixed
- **Native Zurück-Buttons & Zurück-Gesten korrigiert (`backNavigation.tsx`, `App.tsx`, `ProfileWizardScreen.tsx`, `FeedScreen.tsx`, `QuestMapView.tsx`, `CampaignHubScreen.tsx`, `CreateCampaignWizardModal.tsx`, `SettingsModal.tsx`):**
  - Neues zentrales Utility `frontend/src/utils/backNavigation.tsx` mit LIFO-`useBackHandler`-Stack (für Android Hardware-Zurück-Button & System-Zurück-Geste) sowie `EdgeSwipeBackView` (für iOS-Rand-Wischgeste vom linken Bildschirmrand, 100 % OTA-kompatibel ohne native Abhängigkeiten).
  - In `CampaignShell` (`App.tsx`) navigiert Zurück nun schrittweise durch die Tab-History zurück und verlässt anschließend sauber die Kampagne zurück zur Reisen-Übersicht (`CampaignHubScreen`), statt die App zu beenden.
  - Im `FeedScreen` & `QuestMapView` schließt Zurück zuerst das geöffnete Pin-Detail-Sheet, wechselt danach von der Kartenansicht zurück zur Feed-Liste und erst danach zum vorherigen Tab.
  - Im `ProfileWizardScreen` und im `CreateCampaignWizardModal` (Schritt 2 & 3) springen native Zurück-Buttons und -Gesten nun einen Wizard-Schritt zurück, statt die App zu schließen bzw. den gesamten Wizard abzubrechen.
  - Fehlendes `onRequestClose` im Beitritts-Modal (`CampaignHubScreen.tsx`) ergänzt sowie verschachtelte Modals im `SettingsModal.tsx` (`lootPickerOpen`, `avatarBuilderOpen`) bei `onRequestClose` sauber priorisiert.
- **Leerer Start-Screen nach OTA-Update durch `react-native-webview` behoben (`frontend/src/components/QuestMapView.tsx`):** Der statische Top-Level-Import von `react-native-webview` (der beim Laden des Bundles sofort `TurboModuleRegistry.getEnforcing('RNCWebViewModule')` aufruft und dadurch auf bestehenden APK-Builds ohne einkompiliertes WebView-Modul zu einem Start-Crash/leeren Screen führte) wurde durch ein OTA-sicheres Lazy-Loading mit Runtime-Prüfung (`TurboModuleRegistry.get` / `UIManager.getViewManagerConfig`) ersetzt. Auf älteren APKs zeigt der Karten-Tab nun eine Hinweis-Ansicht inkl. Liste der Quest-Orte mit direkten Google-Maps-Links statt die App abstürzen zu lassen.
- **Quest-Filterleiste in der Höhe abgeschnitten (`frontend/src/components/QuestFilterBar.tsx`):** Die horizontale Filter-`ScrollView` wurde in einen nicht schrumpfenden Container (`flexGrow: 0`, `flexShrink: 0`) gekapselt und von der festen `maxHeight: 40` befreit, sodass sie neben der vertikalen Quest-Liste nicht mehr vertikal zusammengedrückt und abgeschnitten wird.
- **Kamera- & Galerie-Zugriff (`frontend/package.json`, `frontend/package-lock.json`):** Fehlendes natives Expo-Modul `expo-file-system` (`~18.0.12`) ergänzt, das `expo.modules.interfaces.filesystem.AppDirectories` (`appContext.cacheDirectory`) für `expo-image-picker` (`launchCameraAsync` & `launchImageLibraryAsync`) und `expo-image-manipulator` bereitstellt (erfordert einen neuen nativen Android-/iOS-Build).
- **Loot-Pool-Migration (`backend/app/main.py`):** Fehlende Startup-Migration für die Spalte `loot_pool.chapter_id` in `_ensure_schema_migrations` ergänzt, damit bestehende PostgreSQL-Datenbanken beim Deploy ohne Schema-Fehler migriert werden.
- **Loot-Katalog-Fehlerbehandlung im Reise-Wizard (`CreateCampaignWizardModal.tsx`, `CampaignHubScreen.tsx`):** Bei Ladefehlern von `/api/v1/rpg/loot-catalog` wird nun ein expliziter Fehlerhinweis mit „Erneut laden“-Button angezeigt statt eines irreführenden „Keine passenden Loots gefunden“-Leerzustands; nachgeladenen Katalog-Loots werden die Standard-Loots automatisch vorselektiert.

---

## [2027-01-02]

### Added
- **Settings-Modal mit Developer Mode & Expo OTA Updates (`03e860f`):** Neues `SettingsModal` in `frontend/src/components/SettingsModal.tsx` inkl. Integration in `App.tsx`, `CampaignHubScreen.tsx` und `useAppStore.ts` zum Prüfen und Installieren von Expo OTA-Updates sowie Umschalten des Developer Mode.
- **Repository-Richtlinien (`72453bb`):** `AGENTS.md` mit verbindlicher `ai-draft`-Branching-Regel hinzugefügt.

---

## [2027-01-01]

### Added
- **Vollbild-Polaroid-Viewer & Quest-Foto-Thumbnails (`d0f4aa5`):** Neue Komponenten `ImageLightboxModal.tsx` und `PolaroidPreviewOverlay.tsx`, Foto-Thumbnails an Quest-Karten sowie Vorbefüllung bestehender Notizen/Fotos beim Bearbeiten von Abschlüssen.
- **Expo EAS & OTA-Updates (`1672baf`, `132250f`):** Konfiguration von Expo EAS (`eas.json`), `expo-updates` für OTA-Deployments, `expo-asset` für Android Metro-Bundling und `appVersionSource`.
- **Initiales MVP (`bb1a46e`):**
  - FastAPI-Backend mit Auth (Google Sign-In & Dev-Login), Kampagnen & Admin-Gatekeeping, RPG-Klassen & Highest-Perk-Wins-Logik, hierarchischen Quest-Paketen (Allgemein & Japan), First-Claim/Co-op-Quests, Live-Polaroid-Feed mit Emoji-Reaktionen, Loot-Pool & Inventar, Medien-Upload (GCS/lokal) und FCM-Push.
  - React Native / Expo Frontend mit Zustand, TanStack Query, Offline-SQLite-Cache & SyncQueue, Login-, Hub-, Quests-, Feed-, Loot- und Admin-Screens.
  - CI/CD-Pipelines (`.github/workflows/deploy-backend.yml`, `.github/workflows/deploy-frontend-ota.yml`), Docker Compose, `deploy.ps1` und `docs/PRD.md`.

### Fixed
- **Polaroid-Upload behoben (`d0f4aa5`):** Stabilisierung des Foto-Uploads und der Darstellung in `CompleteQuestModal.tsx`, `PolaroidCard.tsx` und `client.ts`.
