# Repository Guidelines

## Git Branching Workflow (wie in Talumi)

- **Standard-Arbeitsbranch für KI-Änderungen:** Immer auf `ai-draft` arbeiten und dort nach Abschluss von Änderungen **immer direkt ohne Rückfrage** sauber committen und pushen.
- **Vor jedem Commit prüfen:** Sicherstellen, dass `ai-draft` ausgecheckt ist. Falls ein anderer Branch (z. B. `main` oder `develop`) aktiv ist, vor Änderungen/Commits auf `ai-draft` wechseln (oder nachfragen, falls uncommittete Änderungen vorliegen).
- **Kein automatischer Merge in `develop` oder `main`:** Niemals eigenständig direkt auf `main` committen oder in `main` (bzw. `develop`) mergen. Merges in `develop` oder `main` erfolgen **ausschließlich** nach expliziter Aufforderung durch den Nutzer.

## Dokumentationspflicht (Feature Log & Change Log)

- **`FEATURE_LOG.md` aktuell halten:** Bei jeder Code-Änderung, die Features, API-Endpunkte, Datenmodelle, UI-Flows, Infrastruktur oder Verhalten hinzufügt, ändert oder entfernt, müssen die relevanten Abschnitte in `FEATURE_LOG.md` direkt mitaktualisiert werden.
- **`CHANGELOG.md` aktuell halten:** Bei jeder Code-Änderung muss ein entsprechender Eintrag in `CHANGELOG.md` (unter `## [Unreleased]` bzw. im passenden Datums-/Release-Abschnitt nach *Keep a Changelog*: `Added`, `Changed`, `Fixed`, `Removed`) ergänzt oder aktualisiert werden.
- **Kein Vergessen vor Abschluss/Commit:** Vor Abschluss einer Aufgabe bzw. vor jedem Commit prüfen, ob `FEATURE_LOG.md` und `CHANGELOG.md` den aktuellen Stand des Codes vollständig widerspiegeln.
