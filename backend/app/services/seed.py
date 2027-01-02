from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import (
    ClassTypePerk,
    LootPackage,
    LootTemplate,
    PlayerClass,
    QuestPackage,
    QuestTemplate,
    QuestTemplateType,
    QuestType,
)
from app.services.loot_catalog import (
    DEFAULT_LOOT_POOL_SEED,
    LOOT_CATALOG_SEED,
    LOOT_PACKAGES_SEED,
)

QUEST_TYPES_SEED = [
    {"id": "foodie", "name": "Foodie", "icon": "🍽️", "color": "#F97316"},
    {"id": "adventure", "name": "Abenteuer", "icon": "🧭", "color": "#10B981"},
    {"id": "culture", "name": "Kultur", "icon": "🏛️", "color": "#8B5CF6"},
    {"id": "social", "name": "Social", "icon": "🤝", "color": "#EC4899"},
    {"id": "explorer", "name": "Entdecker", "icon": "🗺️", "color": "#0EA5E9"},
    {"id": "relax", "name": "Genuss", "icon": "☕", "color": "#14B8A6"},
]

PLAYER_CLASSES_SEED = [
    {
        "id": "foodie_alchemist",
        "name": "Foodie-Alchemist",
        "description": "Meister der lokalen Küche, Streetfood-Geheimtipps und versteckten Lokale.",
        "icon": "🍽️",
        "accent_color": "#F97316",
        "perks": {"foodie": Decimal("1.20"), "relax": Decimal("1.10")},
    },
    {
        "id": "map_ranger",
        "name": "Karten-Waldläufer",
        "description": "Findet versteckte Pfade, Aussichtspunkte und bezwingt jede Tagesetappe.",
        "icon": "🧭",
        "accent_color": "#10B981",
        "perks": {"adventure": Decimal("1.20"), "explorer": Decimal("1.15")},
    },
    {
        "id": "alley_scout",
        "name": "Gassen-Scout",
        "description": "Stöbert abseits der Touristenpfade in Seitengassen, historischen Orten und kleinen Läden.",
        "icon": "🔍",
        "accent_color": "#0EA5E9",
        "perks": {"explorer": Decimal("1.20"), "culture": Decimal("1.10")},
    },
    {
        "id": "story_bard",
        "name": "Reise-Barde",
        "description": "Knüpft Kontakte, sammelt Legenden und fängt die besten Gruppen-Momente ein.",
        "icon": "🎭",
        "accent_color": "#EC4899",
        "perks": {"social": Decimal("1.20"), "culture": Decimal("1.15")},
    },
]

# Loot Catalog & Packages are defined in app.services.loot_catalog
# (50 generic travel loots + 20 Japan-specific loots across general/country/city/place scopes).

QUEST_PACKAGES_SEED = [
    {
        "id": "general",
        "name": "Allgemein (Reise-Klassiker)",
        "description": "Universelle Reise-Quests, die überall auf der Welt funktionieren.",
        "scope": "general",
        "location_ref": "Allgemein",
        "icon": "🌍",
        "quests": [
            {
                "id": "gen_local_greeting",
                "title": "3× in Landessprache bestellen",
                "description": "Bestelle an drei verschiedenen Orten ein Essen oder Getränk komplett in der Landessprache.",
                "base_xp": 140,
                "max_claims": None,
                "is_coop": False,
                "target_count": 3,
                "progress_unit": "Bestellungen",
                "types": ["social", "culture"],
            },
            {
                "id": "gen_no_maps_walk",
                "title": "15 Minuten ohne Navi treiben lassen",
                "description": "Stecke das Handy weg und biege mindestens dreimal spontan in unbekannte Seitengassen ab.",
                "base_xp": 120,
                "max_claims": None,
                "is_coop": False,
                "types": ["explorer", "adventure"],
            },
            {
                "id": "gen_sunrise_or_sunset",
                "title": "Goldene Stunde gemeinsam genießen",
                "description": "Erlebt als Gruppe bewusst einen Sonnenauf- oder -untergang an einem besonderen Ort.",
                "base_xp": 200,
                "max_claims": None,
                "is_coop": True,
                "types": ["relax", "social"],
            },
            {
                "id": "gen_20k_steps",
                "title": "20.000-Schritte-Marathon",
                "description": "Knacke an einem einzelnen Reisetag die 20.000 Schritte.",
                "base_xp": 180,
                "max_claims": 1,
                "is_coop": False,
                "types": ["adventure"],
            },
            {
                "id": "gen_5_local_dishes",
                "title": "5 lokale Spezialitäten probieren",
                "description": "Koste während der Reise fünf verschiedene regionale Gerichte oder Snacks, die du noch nie gegessen hast.",
                "base_xp": 220,
                "max_claims": None,
                "is_coop": False,
                "target_count": 5,
                "progress_unit": "Gerichte",
                "types": ["foodie", "culture"],
            },
            {
                "id": "gen_3_new_places",
                "title": "3 versteckte Spots entdecken",
                "description": "Finde abseits der Hauptstraßen drei besondere Cafés, Aussichtspunkte oder Gassen.",
                "base_xp": 180,
                "max_claims": None,
                "is_coop": False,
                "target_count": 3,
                "progress_unit": "Spots",
                "types": ["explorer", "adventure"],
            },
        ],
    },
    {
        "id": "japan",
        "name": "Japan (Landesweit)",
        "description": "Unverzichtbare Japan-Erlebnisse von Konbini bis Onsen.",
        "scope": "country",
        "location_ref": "Japan",
        "icon": "🇯🇵",
        "quests": [
            {
                "id": "jp_konbini_mystery",
                "title": "Konbini-Trilogie: 3 unbekannte Snacks testen",
                "description": "Kaufe je einmal bei 7-Eleven, Lawson und FamilyMart einen Snack, bei dem du vorher nicht genau weißt, was drin ist.",
                "base_xp": 150,
                "max_claims": None,
                "is_coop": False,
                "target_count": 3,
                "progress_unit": "Konbinis",
                "types": ["foodie", "adventure"],
            },
            {
                "id": "jp_vending_machine",
                "title": "Heißes Getränk aus dem Automaten",
                "description": "Ziehe ein warmes Getränk (z. B. Boss Coffee oder Corn Soup) aus einem japanischen Getränkeautomaten.",
                "base_xp": 80,
                "max_claims": None,
                "is_coop": False,
                "types": ["foodie", "explorer"],
            },
            {
                "id": "jp_goshuin",
                "title": "Erstes Goshuin-Siegel sammeln",
                "description": "Lass dir in einem Tempel oder Schrein ein handgeschriebenes Goshuin ausstellen.",
                "base_xp": 150,
                "max_claims": 1,
                "is_coop": False,
                "types": ["culture"],
            },
            {
                "id": "jp_izakaya_counter",
                "title": "Am Tresen einer kleinen Izakaya essen",
                "description": "Setzt euch abends als Gruppe an den Tresen einer authentischen kleinen Izakaya.",
                "base_xp": 220,
                "max_claims": None,
                "is_coop": True,
                "types": ["foodie", "social"],
            },
            {
                "id": "jp_shinkansen_ekiben",
                "title": "Ekiben im Shinkansen genießen",
                "description": "Kaufe am Bahnhof eine regionale Bento-Box und genieße sie während der Fahrt im Hochgeschwindigkeitszug.",
                "base_xp": 130,
                "max_claims": None,
                "is_coop": False,
                "types": ["foodie", "relax"],
            },
            {
                "id": "jp_omikuji",
                "title": "Schicksal per Omikuji ziehen",
                "description": "Ziehe ein Orakel-Los an einem Schrein – und binde es fest, falls es Pech verheißt!",
                "base_xp": 90,
                "max_claims": None,
                "is_coop": False,
                "types": ["culture", "adventure"],
            },
            {
                "id": "jp_5_vending_machines",
                "title": "5 verschiedene Automaten-Drinks testen",
                "description": "Probiere im Laufe der Reise fünf unterschiedliche Getränke aus japanischen Automaten.",
                "base_xp": 180,
                "max_claims": None,
                "is_coop": False,
                "target_count": 5,
                "progress_unit": "Drinks",
                "types": ["foodie", "explorer"],
            },
        ],
    },
    {
        "id": "tokyo",
        "name": "Tokio",
        "description": "Neonlichter, versteckte Yokocho-Gassen und Großstadt-Abenteuer.",
        "scope": "city",
        "location_ref": "Tokio",
        "icon": "🗼",
        "quests": [
            {
                "id": "tyo_yokocho",
                "title": "Versteckte Yokocho-Gasse entdecken",
                "description": "Finde eine urige Essensgasse (z. B. Omoide Yokocho oder Harmonica Yokocho) und bestelle Yakitori.",
                "base_xp": 140,
                "max_claims": 1,
                "is_coop": False,
                "types": ["foodie", "explorer"],
                "lat": 35.6930,
                "lng": 139.6995,
                "radius_m": 300,
            },
            {
                "id": "tyo_yanaka",
                "title": "Altes Tokio in Yanaka erleben",
                "description": "Spaziere durch das historische Viertel Yanaka Ginza und probiere einen lokalen Straßen-Snack.",
                "base_xp": 130,
                "max_claims": None,
                "is_coop": False,
                "types": ["culture", "explorer"],
                "lat": 35.7278,
                "lng": 139.7656,
                "radius_m": 400,
            },
            {
                "id": "tyo_arcade_win",
                "title": "Einen Preis am UFO-Catcher gewinnen",
                "description": "Sichere dir in einer Spielhalle (z. B. Akihabara oder Shibuya) einen Gewinn am Greifautomaten.",
                "base_xp": 180,
                "max_claims": 1,
                "is_coop": False,
                "types": ["adventure", "social"],
                "lat": 35.6984,
                "lng": 139.7731,
                "radius_m": 500,
            },
        ],
    },
    {
        "id": "kyoto",
        "name": "Kyoto",
        "description": "Tausende Torii, Teehäuser und stille Tempelgärten.",
        "scope": "city",
        "location_ref": "Kyoto",
        "icon": "⛩️",
        "quests": [
            {
                "id": "kyo_fushimi_summit",
                "title": "Gipfel des Fushimi Inari bezwingen",
                "description": "Wandere durch alle Torii-Tore bis ganz nach oben zum Mount-Inari-Gipfel (nicht auf halber Strecke umdrehen!).",
                "base_xp": 250,
                "max_claims": None,
                "is_coop": True,
                "types": ["adventure", "culture"],
                "lat": 34.9671,
                "lng": 135.7727,
                "radius_m": 400,
            },
            {
                "id": "kyo_matcha_house",
                "title": "Frisch geschlagenen Matcha in Uji/Kyoto trinken",
                "description": "Genieße zeremoniellen Matcha mit einer traditionellen Wagashi-Süßigkeit in einem Teehaus.",
                "base_xp": 130,
                "max_claims": None,
                "is_coop": False,
                "types": ["foodie", "relax"],
                "lat": 35.0037,
                "lng": 135.7785,
                "radius_m": 400,
            },
            {
                "id": "kyo_philosopher_path",
                "title": "Spaziergang am Philosophenweg",
                "description": "Folge dem Kanal entlang des Philosophenwegs und besuche einen kleinen, ruhigen Nebentempel.",
                "base_xp": 120,
                "max_claims": 1,
                "is_coop": False,
                "types": ["explorer", "relax"],
                "lat": 35.0268,
                "lng": 135.7955,
                "radius_m": 500,
            },
        ],
    },
    {
        "id": "osaka",
        "name": "Osaka",
        "description": "Japans Streetfood-Hauptstadt voller Energie und Humor.",
        "scope": "city",
        "location_ref": "Osaka",
        "icon": "🐙",
        "quests": [
            {
                "id": "osa_takoyaki_battle",
                "title": "Frische Takoyaki direkt vom Grill",
                "description": "Iss dampfend heiße Takoyaki in Dotonbori oder Shinsekai – ohne dir den Gaumen zu verbrennen!",
                "base_xp": 120,
                "max_claims": 1,
                "is_coop": False,
                "types": ["foodie"],
                "lat": 34.6687,
                "lng": 135.5013,
                "radius_m": 400,
            },
            {
                "id": "osa_kuromon_tasting",
                "title": "3-Gänge-Streetfood-Tour",
                "description": "Probiert gemeinsam drei verschiedene Streetfood-Spezialitäten (z. B. Okonomiyaki, Kushikatsu, Taiyaki).",
                "base_xp": 210,
                "max_claims": None,
                "is_coop": True,
                "target_count": 3,
                "progress_unit": "Spezialitäten",
                "types": ["foodie", "social"],
                "lat": 34.6655,
                "lng": 135.5065,
                "radius_m": 350,
            },
        ],
    },
    {
        "id": "nara",
        "name": "Nara",
        "description": "Verbeugende Hirsche und monumentale Tempel.",
        "scope": "city",
        "location_ref": "Nara",
        "icon": "🦌",
        "quests": [
            {
                "id": "nar_bowing_deer",
                "title": "Höfliche Verbeugung mit einem Hirsch",
                "description": "Füttere einen Hirsch im Nara-Park mit Shika-Senbei – nachdem er sich artig verbeugt hat.",
                "base_xp": 120,
                "max_claims": 1,
                "is_coop": False,
                "types": ["adventure", "social"],
                "lat": 34.6851,
                "lng": 135.8430,
                "radius_m": 500,
            },
            {
                "id": "nar_todaiji_pillar",
                "title": "Den Großen Buddha im Todai-ji bestaunen",
                "description": "Besuche die riesige Daibutsuden-Halle und finde die berühmte Säule mit dem Durchschlupf-Loch.",
                "base_xp": 140,
                "max_claims": None,
                "is_coop": False,
                "types": ["culture", "explorer"],
                "lat": 34.6890,
                "lng": 135.8398,
                "radius_m": 300,
            },
        ],
    },
    {
        "id": "hakone",
        "name": "Hakone",
        "description": "Onsen, Vulkanquellen und Blick auf den Mount Fuji.",
        "scope": "city",
        "location_ref": "Hakone",
        "icon": "🌋",
        "quests": [
            {
                "id": "hak_black_egg",
                "title": "Schwarzes Onsen-Ei in Owakudani probieren",
                "description": "Probiere eines der berühmten schwarzen Schwefel-Eier (+7 Lebensjahre laut Legende!).",
                "base_xp": 150,
                "max_claims": 1,
                "is_coop": False,
                "types": ["foodie", "adventure"],
                "lat": 35.2442,
                "lng": 139.0195,
                "radius_m": 300,
            },
            {
                "id": "hak_onsen_relax",
                "title": "Traditionelles Onsen-Bad genießen",
                "description": "Entspanne in einer heißen Quelle (oder einem Fuß-Onsen) nach einem langen Wandertag.",
                "base_xp": 160,
                "max_claims": None,
                "is_coop": False,
                "types": ["relax", "culture"],
                "lat": 35.2324,
                "lng": 139.1069,
                "radius_m": 600,
            },
        ],
    },
]


async def seed_initial_data(db: AsyncSession) -> None:
    """Idempotently seeds QuestTypes, PlayerClasses, Perks, and QuestPackages."""
    # 1. Quest Types
    for qt in QUEST_TYPES_SEED:
        existing = await db.get(QuestType, qt["id"])
        if not existing:
            db.add(QuestType(**qt))
        else:
            existing.name = qt["name"]
            existing.icon = qt["icon"]
            existing.color = qt["color"]

    await db.flush()

    # 2. Player Classes & M:N Perks
    for pc in PLAYER_CLASSES_SEED:
        existing = await db.get(PlayerClass, pc["id"])
        if not existing:
            db.add(
                PlayerClass(
                    id=pc["id"],
                    name=pc["name"],
                    description=pc["description"],
                    icon=pc["icon"],
                    accent_color=pc["accent_color"],
                )
            )
            await db.flush()
        else:
            existing.name = pc["name"]
            existing.description = pc["description"]
            existing.icon = pc["icon"]
            existing.accent_color = pc["accent_color"]
        for qt_id, mult in pc["perks"].items():
            perk_existing = await db.execute(
                select(ClassTypePerk).where(
                    ClassTypePerk.class_id == pc["id"],
                    ClassTypePerk.quest_type_id == qt_id,
                )
            )
            if not perk_existing.scalar_one_or_none():
                db.add(
                    ClassTypePerk(
                        class_id=pc["id"],
                        quest_type_id=qt_id,
                        xp_multiplier=mult,
                    )
                )

    await db.flush()

    # 3. Quest Packages & Templates
    for pkg in QUEST_PACKAGES_SEED:
        existing_pkg = await db.get(QuestPackage, pkg["id"])
        if not existing_pkg:
            db.add(
                QuestPackage(
                    id=pkg["id"],
                    name=pkg["name"],
                    description=pkg["description"],
                    scope=pkg["scope"],
                    location_ref=pkg["location_ref"],
                    icon=pkg["icon"],
                )
            )
            await db.flush()

        for q in pkg["quests"]:
            existing_tpl = await db.get(QuestTemplate, q["id"])
            if not existing_tpl:
                db.add(
                    QuestTemplate(
                        id=q["id"],
                        package_id=pkg["id"],
                        title=q["title"],
                        description=q["description"],
                        scope=pkg["scope"],
                        location_ref=pkg["location_ref"],
                        base_xp=q["base_xp"],
                        max_claims=q.get("max_claims"),
                        is_coop=q.get("is_coop", False),
                        target_count=q.get("target_count", 1),
                        progress_unit=q.get("progress_unit"),
                        lat=q.get("lat"),
                        lng=q.get("lng"),
                        radius_m=q.get("radius_m", 250),
                    )
                )
                await db.flush()
                for t_id in q.get("types", []):
                    db.add(QuestTemplateType(template_id=q["id"], quest_type_id=t_id))
            else:
                existing_tpl.title = q["title"]
                existing_tpl.description = q["description"]
                existing_tpl.base_xp = q["base_xp"]
                existing_tpl.target_count = q.get("target_count", 1)
                existing_tpl.progress_unit = q.get("progress_unit")

    # 4. Loot Packages & Catalog Templates
    for pkg in LOOT_PACKAGES_SEED:
        existing_pkg = await db.get(LootPackage, pkg["id"])
        if not existing_pkg:
            db.add(
                LootPackage(
                    id=pkg["id"],
                    name=pkg["name"],
                    description=pkg["description"],
                    scope=pkg["scope"],
                    location_ref=pkg["location_ref"],
                    icon=pkg["icon"],
                )
            )
            await db.flush()
        else:
            existing_pkg.name = pkg["name"]
            existing_pkg.description = pkg["description"]
            existing_pkg.scope = pkg["scope"]
            existing_pkg.location_ref = pkg["location_ref"]
            existing_pkg.icon = pkg["icon"]

    for lt in LOOT_CATALOG_SEED:
        existing_lt = await db.get(LootTemplate, lt["id"])
        if not existing_lt:
            db.add(
                LootTemplate(
                    id=lt["id"],
                    package_id=lt["package_id"],
                    title=lt["title"],
                    description=lt["description"],
                    icon=lt["icon"],
                    category=lt["category"],
                    xp_cost=lt["xp_cost"],
                    scope=lt["scope"],
                    location_ref=lt["location_ref"],
                )
            )
        else:
            existing_lt.package_id = lt["package_id"]
            existing_lt.title = lt["title"]
            existing_lt.description = lt["description"]
            existing_lt.icon = lt["icon"]
            existing_lt.category = lt["category"]
            existing_lt.xp_cost = lt["xp_cost"]
            existing_lt.scope = lt["scope"]
            existing_lt.location_ref = lt["location_ref"]

    await db.commit()
