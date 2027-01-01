from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import (
    ClassTypePerk,
    PlayerClass,
    QuestPackage,
    QuestTemplate,
    QuestTemplateType,
    QuestType,
)

QUEST_TYPES_SEED = [
    {"id": "foodie", "name": "Foodie", "icon": "🍜", "color": "#F97316"},
    {"id": "adventure", "name": "Abenteuer", "icon": "🧭", "color": "#10B981"},
    {"id": "culture", "name": "Kultur", "icon": "⛩️", "color": "#8B5CF6"},
    {"id": "social", "name": "Social", "icon": "🤝", "color": "#EC4899"},
    {"id": "explorer", "name": "Entdecker", "icon": "🗺️", "color": "#0EA5E9"},
    {"id": "relax", "name": "Genuss", "icon": "♨️", "color": "#14B8A6"},
]

PLAYER_CLASSES_SEED = [
    {
        "id": "foodie_alchemist",
        "name": "Foodie-Alchemist",
        "description": "Meister der lokalen Küche, Konbini-Geheimtipps und versteckten Izakayas.",
        "icon": "🍜",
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
        "description": "Stöbert abseits der Touristenpfade in Seitengassen, Schreinen und kleinen Läden.",
        "icon": "🏮",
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

DEFAULT_LOOT_POOL_SEED = [
    {"title": "Gachapon-Budget (500 ¥)", "description": "Einmal frei drehen am Automaten deiner Wahl – auf Gruppenkasse!", "icon": "🎰"},
    {"title": "Streetfood-Freifahrtschein", "description": "Ein Snack oder Getränk am Stand deiner Wahl geht auf die Gruppe.", "icon": "🍡"},
    {"title": "Restaurant-Hoheit", "description": "Du bestimmst das nächste Abendessen – ohne Diskussion.", "icon": "🍣"},
    {"title": "1× Tagesplan-Veto", "description": "Schiebe einen Programmpunkt oder wähle spontan eine Alternative.", "icon": "🛡️"},
    {"title": "Konbini-Raubzug", "description": "Freie Auswahl für 1 Dessert + 1 Getränk im nächsten 7-Eleven/Lawson/FamilyMart.", "icon": "🏪"},
    {"title": "Don-Quijote-Joker", "description": "Ein kleines skurriles Souvenir (bis 1.000 ¥) auf Kosten der Mitreisenden.", "icon": "🐧"},
]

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
                "title": "In Landessprache bestellen",
                "description": "Bestelle ein komplettes Essen oder Getränk ausschließlich in der Landessprache.",
                "base_xp": 100,
                "max_claims": None,
                "is_coop": False,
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
                "title": "Unbekanntes Konbini-Essen testen",
                "description": "Kaufe im 7-Eleven, Lawson oder FamilyMart einen Snack, bei dem du vorher nicht genau weißt, was drin ist.",
                "base_xp": 110,
                "max_claims": None,
                "is_coop": False,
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
    """Idempotently seeds QuestTypes, PlayerClasses, Perks, and Japan QuestPackages."""
    # 1. Quest Types
    for qt in QUEST_TYPES_SEED:
        existing = await db.get(QuestType, qt["id"])
        if not existing:
            db.add(QuestType(**qt))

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
                        lat=q.get("lat"),
                        lng=q.get("lng"),
                        radius_m=q.get("radius_m", 250),
                    )
                )
                await db.flush()
                for t_id in q.get("types", []):
                    db.add(QuestTemplateType(template_id=q["id"], quest_type_id=t_id))

    await db.commit()
