# Anforderungs- und Designdokument (PRD & Technical Design)
## Projekt: Travel Challenge App (Travel Quest RPG)

| Metadaten | Details |
| :--- | :--- |
| **Status** | Finalisiertes Konzept & Architektur-Basis (v1.1 – MVP-Entscheidungen eingearbeitet) |
| **Erster Feldtest** | Japan-Reise im Mai (MVP-Ziel: Ende April) |
| **Zielplattformen** | Phase 1: Android App (Expo / React Native) · Phase 1b/2: iOS & Web |
| **Infrastruktur** | Google Cloud Platform (`talumi-dev`, `europe-west3`, Cloud Run, Cloud SQL `talumi-db` mit eigener DB `travel_quest`, Cloud Storage), Firebase (FCM & Google Auth), Mistral API (Phase 2) |

---

## 1. Vision & Produktkern

Die **Travel Challenge App** ist eine gamifizierte Reise-Begleit-App, die klassische Urlaubsplanung mit RPG-Elementen, asynchronem/synchronem Gruppen-Wettbewerb und echten, einlösbaren Belohnungen verbindet.

* **Leitprinzip:** *„Erinnerungen schaffen statt Foto-Spots abklappern.“* Es gibt bewusst **keine separaten Foto-Quests**. Fotos sind immer optionales Beweismaterial und Erinnerungsstück im Polaroid-Stil.
* **Abgrenzung zum Markt:** Kombiniert **Gruppen-Modus (1 bis X Spieler)**, **First-Claim-Wettläufe**, **hierarchische Länder-/Stadt-Quest-Pakete**, **echtes Belohnungs-Inventar („Loot“)** und einen **gemeinsamen Live-Polaroid-Feed**.

---

## 2. Finalisierte MVP-Entscheidungen (Phase 1)

1. **Infrastruktur:** Deployment ins bestehende GCP-Projekt `talumi-dev` (`europe-west3`), eigene logische PostgreSQL-Datenbank `travel_quest` auf der bestehenden Instanz `talumi-db` (`talumi-dev:europe-west3:talumi-db`), Cloud Run Service `travel-quest-backend`.
2. **Tech-Stack:** FastAPI (Python 3.11+, SQLAlchemy 2.0 async, Alembic) + React Native / Expo (TypeScript, Zustand, TanStack Query, Expo SQLite).
3. **Plattform-Fokus:** Zuerst Android-App, iOS folgt im zweiten Schritt.
4. **Authentifizierung:** Fokus auf Google Login (ID-Token-Verifizierung im Backend + JWT-Session; Dev-Login für lokale Entwicklung/Tests).
5. **Co-op Boss-Quests (`is_coop = true`):** Jeder Spieler hakt sie für sich selbst ab (visuell als Gruppen-Mission hervorgehoben).
6. **First-Claim & Offline-Konflikte:** **First-to-Sync wins** (Server-Eingang entscheidet über First-Claim-XP). Zu späte Offline-Abschlüsse behalten Polaroid & Notiz als Erinnerung im Feed (`xp_awarded = 0`, Hinweis im Feed).
7. **Loot-Vergabe beim Level-Up:** Zufällig mit Zurücklegen aus dem `loot_pool` der Kampagne.
8. **Klassen, Perks, Level-Kurve & Japan-Pakete:** Ausgewogenes Starter-Set direkt als Seed-Daten + `quest_packages` / `quest_templates` im Schema für duplikatfreies Nachladen.
9. **Korrekturen & Avatare:** Spieler dürfen Polaroids/Notizen nachträglich ergänzen und eigene Abschlüsse rückgängig machen (inkl. XP-Neuberechnung); Avatare und Level-Gear werden über stilvolle SVG-Icons und Rahmen gerendert.

---

## 3. Kern-Features (Phase 1 – Japan-Ready MVP)

* **Gruppen & Admin-Gatekeeping:** 6-stelliger Invite-Code, `PENDING` → `ACTIVE`/`REJECTED` durch Admin, 1:1 FCM-Push an Admin.
* **RPG-Klassen & Highest-Perk-Wins:** M:N zwischen `player_classes` und `quest_types` (`class_type_perks`), serverseitige Berechnung mit höchstem zutreffendem Multiplikator.
* **Quest-System:** Hierarchie `general` → `country` → `city`, duplikatfrei nachladbare Quest-Pakete (Allgemein, Japan, Tokio, Kyoto, Osaka, Nara, Hakone), First-Claim (`max_claims = 1`) vs. Standard (`max_claims = null`), Co-op-Markierung, Anpinnen, Default-Filter „Nur offene Quests“.
* **Polaroid-Abschluss & Live-Feed:** Optionales Foto (clientseitig komprimiert auf max. 1200 px, JPEG ~75 %, plus lokale Original-URI) + optionale Notiz, nachträglich editierbar & rückgängig machbar, Emoji-Reaktionen (🔥, 😂, 👏, 🍜).
* **Belohnungs-Inventar (Loot):** Anpassbarer Kampagnen-Pool, automatische Zufalls-Vergabe beim Level-Up, Einlösen mit Feed-Event & Push.
* **Offline-First:** Lokaler SQLite-Cache + `SyncQueue` für Abschlüsse (Text & Foto) mit automatischer Synchronisierung.

---

## 4. Phase 2 (Post-MVP)
* OS-Geofencing (max. 15–20 aktive Geofences).
* Mistral KI-Quest-Generator mit Admin-Review-Screen.
* Automatisches Reise-Jahrbuch (PDF-Export) & Highlight-Diashow bei Kampagnen-Status `COMPLETED`.
* Community-Plattform für Quest-Pakete & iOS-Release.
