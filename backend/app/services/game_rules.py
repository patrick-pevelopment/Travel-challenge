from dataclasses import dataclass
from decimal import Decimal
import random
from typing import Iterable, Optional


@dataclass(frozen=True)
class LevelTier:
    level: int
    min_xp: int
    title: str
    gear_badge: str
    frame_color: str


DEFAULT_PLAYER_CLASS_ID = "map_ranger"
CLASS_CHANGE_XP_COST = 200


# Ausgewogene Level-Kurve für eine 2-3 wöchige Reise (ca. 2.500–6.000 XP gesamt)
LEVEL_TIERS: list[LevelTier] = [
    LevelTier(1, 0, "Rucksack-Neuling", "backpack", "#94A3B8"),
    LevelTier(2, 350, "Pfadfinder", "compass", "#38BDF8"),
    LevelTier(3, 800, "Gassen-Entdecker", "map", "#34D399"),
    LevelTier(4, 1350, "Kultur-Chronist", "scroll", "#A78BFA"),
    LevelTier(5, 2000, "Weltenbummler", "globe", "#FBBF24"),
    LevelTier(6, 2800, "Abenteuer-Veteran", "shield", "#FB923C"),
    LevelTier(7, 3700, "Expeditions-Meister", "laurel", "#F472B6"),
    LevelTier(8, 4700, "Legende der Reise", "crown", "#F59E0B"),
]


def get_level_info(total_xp: int) -> tuple[LevelTier, Optional[int]]:
    """Returns (current LevelTier, min_xp for next level or None if max)."""
    xp = max(0, total_xp)
    current = LEVEL_TIERS[0]
    next_xp: Optional[int] = LEVEL_TIERS[1].min_xp
    for idx, tier in enumerate(LEVEL_TIERS):
        if xp >= tier.min_xp:
            current = tier
            next_xp = LEVEL_TIERS[idx + 1].min_xp if idx + 1 < len(LEVEL_TIERS) else None
        else:
            break
    return current, next_xp


def calculate_highest_perk_xp(
    base_xp: int,
    quest_type_ids: Iterable[str],
    class_perks: dict[str, Decimal],
) -> tuple[int, Optional[str], Decimal]:
    """
    'Highest Perk Wins':
    If multiple perks match a multi-type quest, ONLY the highest multiplier applies.
    Returns (awarded_xp, winning_quest_type_id or None, applied_multiplier).
    """
    best_type: Optional[str] = None
    best_mult = Decimal("1.00")

    for qtype_id in quest_type_ids:
        mult = class_perks.get(qtype_id)
        if mult is not None and mult > best_mult:
            best_mult = mult
            best_type = qtype_id

    awarded = int(round(Decimal(base_xp) * best_mult))
    return awarded, best_type, best_mult


def draw_random_loot(pool_items: list) -> Optional[object]:
    """Draw a random loot item with replacement (returns None if pool is empty)."""
    if not pool_items:
        return None
    return random.choice(pool_items)
