import io
from datetime import datetime, timezone

import pytest
from PIL import Image


async def _dev_login(client, email: str, name: str) -> dict:
    resp = await client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": name})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    return {
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
        "user": data["user"],
    }


@pytest.mark.asyncio
async def test_health_and_rpg_seeds(client):
    h = await client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    classes = (await client.get("/api/v1/rpg/classes")).json()
    assert len(classes) == 4
    foodie = next(c for c in classes if c["id"] == "foodie_alchemist")
    assert any(p["quest_type_id"] == "foodie" and p["xp_multiplier"] == 1.2 for p in foodie["perks"])

    packages = (await client.get("/api/v1/rpg/packages")).json()
    pkg_ids = {p["id"] for p in packages}
    assert {"general", "japan", "tokyo", "kyoto", "osaka", "nara", "hakone"}.issubset(pkg_ids)


@pytest.mark.asyncio
async def test_campaign_gatekeeping_and_duplicate_free_packages(client):
    admin = await _dev_login(client, "admin@example.com", "Admin Patrick")
    player = await _dev_login(client, "player@example.com", "Spieler Lisa")

    # 1. Admin creates campaign with Japan + Tokyo packages
    create_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={
            "title": "Japan 2026",
            "character_name": "Patrick",
            "class_id": "foodie_alchemist",
            "import_package_ids": ["general", "japan", "tokyo"],
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    campaign = create_resp.json()
    cid = campaign["id"]
    invite_code = campaign["invite_code"]
    assert len(invite_code) == 6

    # 2. Duplicate-free re-import of tokyo + new kyoto
    imp_resp = await client.post(
        f"/api/v1/campaigns/{cid}/packages/import",
        headers=admin["headers"],
        json={"package_ids": ["tokyo", "kyoto"]},
    )
    assert imp_resp.status_code == 200
    assert imp_resp.json()["imported_count"] == 3  # kyoto has 3 quests
    assert imp_resp.json()["skipped_duplicates"] == 3  # tokyo has 3 already imported

    # 3. Player joins with invite code -> PENDING, cannot view quests yet
    join_resp = await client.post(
        "/api/v1/campaigns/join",
        headers=player["headers"],
        json={"invite_code": invite_code, "character_name": "Lisa", "class_id": "map_ranger"},
    )
    assert join_resp.status_code == 200
    assert join_resp.json()["my_status"] == "PENDING"

    blocked = await client.get(f"/api/v1/campaigns/{cid}/quests", headers=player["headers"])
    assert blocked.status_code == 403

    # 4. Admin approves player -> ACTIVE
    approve = await client.post(
        f"/api/v1/campaigns/{cid}/members/{player['user']['id']}/decision",
        headers=admin["headers"],
        json={"status": "ACTIVE"},
    )
    assert approve.status_code == 200
    assert approve.json()["status"] == "ACTIVE"

    allowed = await client.get(f"/api/v1/campaigns/{cid}/quests", headers=player["headers"])
    assert allowed.status_code == 200
    assert len(allowed.json()) > 10


@pytest.mark.asyncio
async def test_highest_perk_wins_first_claim_offline_and_levelup_loot(client):
    admin = await _dev_login(client, "admin2@example.com", "Admin")
    player = await _dev_login(client, "player2@example.com", "Lisa")

    c = (
        await client.post(
            "/api/v1/campaigns",
            headers=admin["headers"],
            json={
                "title": "Japan XP Test",
                "class_id": "map_ranger",  # adventure: 1.20, explorer: 1.15
                "import_package_ids": [],
                "seed_default_loot": True,
            },
        )
    ).json()
    cid = c["id"]

    await client.post(
        "/api/v1/campaigns/join",
        headers=player["headers"],
        json={"invite_code": c["invite_code"], "class_id": "foodie_alchemist"},
    )
    await client.post(
        f"/api/v1/campaigns/{cid}/members/{player['user']['id']}/decision",
        headers=admin["headers"],
        json={"status": "ACTIVE"},
    )

    # Create a multi-type First-Claim quest (adventure + explorer, base_xp 350 -> 350 * 1.20 = 420 XP => Level 2!)
    q = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={
                "title": "Mount Fuji Gipfelblick",
                "scope": "city",
                "location_ref": "Hakone",
                "base_xp": 350,
                "max_claims": 1,
                "type_ids": ["adventure", "explorer"],
            },
        )
    ).json()
    qid = q["id"]

    # Highest Perk Wins preview for map_ranger: 1.20 (adventure) beats 1.15 (explorer)
    assert q["potential_perk_type_id"] == "adventure"
    assert q["potential_perk_multiplier"] == 1.2
    assert q["potential_xp_for_me"] == 420

    # Start campaign so quests can be completed
    start_resp = await client.post(
        f"/api/v1/campaigns/{cid}/start",
        headers=admin["headers"],
    )
    assert start_resp.status_code == 200
    assert start_resp.json()["status"] == "ACTIVE"

    # Admin completes first -> wins First-Claim, reaches Level 2, gets 1 random loot!
    comp1 = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/complete",
        headers=admin["headers"],
        json={"note": "Unglaubliche Aussicht!"},
    )
    assert comp1.status_code == 200, comp1.text
    res1 = comp1.json()
    assert res1["event"]["xp_awarded"] == 420
    assert res1["event"]["is_first_claim_winner"] is True
    assert res1["leveled_up"] is True
    assert res1["new_level"] == 2
    assert len(res1["awarded_loot"]) == 1

    # Online player tries to claim same First-Claim quest -> 409 Conflict
    comp2_online = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/complete",
        headers=player["headers"],
        json={"note": "Ich auch!"},
    )
    assert comp2_online.status_code == 409

    # Offline player syncs late (with client_completed_at) -> preserved as memory with 0 XP!
    comp2_offline = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/complete",
        headers=player["headers"],
        json={
            "note": "Offline-Foto vom Berg",
            "client_completed_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    assert comp2_offline.status_code == 200
    res2 = comp2_offline.json()
    assert res2["was_late_first_claim"] is True
    assert res2["event"]["xp_awarded"] == 0

    # Default quest list hides completed quests; include_completed=true shows them
    open_list = (await client.get(f"/api/v1/campaigns/{cid}/quests", headers=admin["headers"])).json()
    assert len(open_list) == 0
    all_list = (
        await client.get(
            f"/api/v1/campaigns/{cid}/quests",
            params={"include_completed": True},
            headers=admin["headers"],
        )
    ).json()
    assert len(all_list) == 1

    # Redeem loot -> creates loot_redeemed event in feed
    loot_id = res1["awarded_loot"][0]["id"]
    redeem = await client.post(
        f"/api/v1/campaigns/{cid}/loot/inventory/{loot_id}/redeem",
        headers=admin["headers"],
    )
    assert redeem.status_code == 200
    assert redeem.json()["is_redeemed"] is True

    # Feed contains quest completions, level_up, member_joined, loot_redeemed + reaction toggle works
    feed_items = (await client.get(f"/api/v1/campaigns/{cid}/feed", headers=admin["headers"])).json()
    types_in_feed = {e["event_type"] for e in feed_items}
    assert {"quest_completed", "level_up", "loot_redeemed", "member_joined"}.issubset(types_in_feed)

    ev_id = res1["event"]["id"]
    react = await client.post(
        f"/api/v1/campaigns/{cid}/feed/{ev_id}/reactions",
        headers=player["headers"],
        json={"emoji": "🔥"},
    )
    assert react.status_code == 200
    assert react.json() == [{"emoji": "🔥", "count": 1, "reacted_by_me": True}]

    # Player edits note on their completion and then undoes it -> XP recalculated
    edit_resp = await client.patch(
        f"/api/v1/campaigns/{cid}/quests/{qid}/completion",
        headers=admin["headers"],
        json={"note": "Aktualisierte Notiz"},
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["event"]["note"] == "Aktualisierte Notiz"

    undo_resp = await client.delete(
        f"/api/v1/campaigns/{cid}/quests/{qid}/completion",
        headers=admin["headers"],
    )
    assert undo_resp.status_code == 200
    assert undo_resp.json()["new_total_xp"] == 0
    assert undo_resp.json()["new_level"] == 1


@pytest.mark.asyncio
async def test_polaroid_upload_and_compression(client):
    admin = await _dev_login(client, "photo@example.com", "Photo Admin")
    c = (
        await client.post(
            "/api/v1/campaigns",
            headers=admin["headers"],
            json={"title": "Photo Test", "import_package_ids": []},
        )
    ).json()
    cid = c["id"]

    # Create a large 2400x1600 image in memory -> backend compresses to max 1200px JPEG
    img = Image.new("RGB", (2400, 1600), color=(220, 120, 60))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)

    up = await client.post(
        f"/api/v1/campaigns/{cid}/media/polaroid",
        headers=admin["headers"],
        files={"file": ("tokyo.png", buf.getvalue(), "image/png")},
    )
    assert up.status_code == 201, up.text
    data = up.json()
    assert data["width"] == 1200
    assert data["height"] == 800
    assert data["polaroid_url"].endswith(".jpg")


@pytest.mark.asyncio
async def test_profile_default_class_campaign_planning_and_xp_class_change(client):
    admin = await _dev_login(client, "class-admin@example.com", "Admin")
    player = await _dev_login(client, "class-player@example.com", "Spieler")

    # 1. Set default class in user profile
    prof_admin = await client.patch(
        "/api/v1/auth/me",
        headers=admin["headers"],
        json={"default_class_id": "story_bard"},
    )
    assert prof_admin.status_code == 200, prof_admin.text
    assert prof_admin.json()["default_class_id"] == "story_bard"
    assert prof_admin.json()["default_class_name"] == "Reise-Barde"

    prof_player = await client.patch(
        "/api/v1/auth/me",
        headers=player["headers"],
        json={"default_class_id": "foodie_alchemist"},
    )
    assert prof_player.status_code == 200
    assert prof_player.json()["default_class_id"] == "foodie_alchemist"

    # 2. Admin creates campaign without specifying class_id -> defaults to profile class (story_bard)
    c_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={"title": "Klassen-Test", "import_package_ids": [], "seed_default_loot": True},
    )
    assert c_resp.status_code == 201, c_resp.text
    campaign = c_resp.json()
    cid = campaign["id"]
    assert campaign["status"] == "PLANNED"
    assert campaign["my_membership"]["class_id"] == "story_bard"
    assert campaign["my_membership"]["can_change_class_free"] is True

    # 3. Player joins WITH explicit class override -> overrides profile default for this trip
    j_resp = await client.post(
        "/api/v1/campaigns/join",
        headers=player["headers"],
        json={"invite_code": campaign["invite_code"], "class_id": "alley_scout"},
    )
    assert j_resp.status_code == 200
    await client.post(
        f"/api/v1/campaigns/{cid}/members/{player['user']['id']}/decision",
        headers=admin["headers"],
        json={"status": "ACTIVE"},
    )

    detail_player = (await client.get(f"/api/v1/campaigns/{cid}", headers=player["headers"])).json()
    assert detail_player["my_membership"]["class_id"] == "alley_scout"
    assert detail_player["my_membership"]["can_change_class_free"] is True

    # 4. Create two quests; completing while PLANNED is blocked
    q_small = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={"title": "Kleine Quest", "scope": "general", "base_xp": 100, "type_ids": ["culture"]},
        )
    ).json()
    q_big = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={"title": "Große Quest", "scope": "general", "base_xp": 350, "type_ids": ["adventure"]},
        )
    ).json()

    blocked_complete = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_small['id']}/complete",
        headers=player["headers"],
        json={},
    )
    assert blocked_complete.status_code == 400

    # 5. Free class change while PLANNED
    free_planned = await client.patch(
        f"/api/v1/campaigns/{cid}/me",
        headers=player["headers"],
        json={"class_id": "foodie_alchemist"},
    )
    assert free_planned.status_code == 200
    assert free_planned.json()["class_id"] == "foodie_alchemist"
    assert free_planned.json()["total_xp"] == 0

    # 6. Admin starts the campaign -> ACTIVE
    start_resp = await client.post(f"/api/v1/campaigns/{cid}/start", headers=admin["headers"])
    assert start_resp.status_code == 200
    assert start_resp.json()["status"] == "ACTIVE"
    assert start_resp.json()["started_at"] is not None

    # 7. Free class change AFTER start, BEFORE first completed quest
    free_before_quest = await client.patch(
        f"/api/v1/campaigns/{cid}/me",
        headers=player["headers"],
        json={"class_id": "map_ranger"},
    )
    assert free_before_quest.status_code == 200
    assert free_before_quest.json()["class_id"] == "map_ranger"
    assert free_before_quest.json()["can_change_class_free"] is True

    # 8. Player completes small quest (100 XP) -> free class change is now locked; < 200 XP fails
    c1 = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_small['id']}/complete",
        headers=player["headers"],
        json={},
    )
    assert c1.status_code == 200
    assert c1.json()["new_total_xp"] == 100

    too_poor = await client.patch(
        f"/api/v1/campaigns/{cid}/me",
        headers=player["headers"],
        json={"class_id": "story_bard"},
    )
    assert too_poor.status_code == 400
    assert "200 XP" in too_poor.json()["detail"]

    # 9. Player completes big quest (+420 XP as map_ranger -> 520 XP total, Level 2, 1 loot)
    c2 = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_big['id']}/complete",
        headers=player["headers"],
        json={},
    )
    assert c2.status_code == 200
    assert c2.json()["new_total_xp"] == 520
    assert c2.json()["new_level"] == 2
    assert len(c2.json()["awarded_loot"]) == 1

    # 10. Player pays 200 XP to switch to story_bard -> 320 XP (Level 1), loot preserved!
    paid_switch = await client.patch(
        f"/api/v1/campaigns/{cid}/me",
        headers=player["headers"],
        json={"class_id": "story_bard"},
    )
    assert paid_switch.status_code == 200, paid_switch.text
    assert paid_switch.json()["class_id"] == "story_bard"
    assert paid_switch.json()["total_xp"] == 320
    assert paid_switch.json()["current_level"] == 1
    assert paid_switch.json()["can_change_class_free"] is False

    inv = (await client.get(f"/api/v1/campaigns/{cid}/loot/inventory", headers=player["headers"])).json()
    assert len(inv) == 1

    # 11. Undoing small quest keeps the 200 XP spent deducted (420 - 200 = 220 XP)
    undo = await client.delete(
        f"/api/v1/campaigns/{cid}/quests/{q_small['id']}/completion",
        headers=player["headers"],
    )
    assert undo.status_code == 200
    assert undo.json()["new_total_xp"] == 220


@pytest.mark.asyncio
async def test_campaign_wizard_store_templates_and_deeplink(client):
    admin = await _dev_login(client, "wizard@example.com", "Wizard Admin")

    # 1. Quest Store packages include nested templates and quest types
    pkg_resp = await client.get("/api/v1/rpg/packages")
    assert pkg_resp.status_code == 200
    pkgs = pkg_resp.json()
    assert len(pkgs) > 0
    templates = [t for p in pkgs for t in p.get("templates", [])]
    assert len(templates) >= 2
    selected_ids = [templates[0]["id"], templates[1]["id"]]

    # 2. Create campaign with location and specific template IDs (no class_id -> default)
    create_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={
            "title": "Kyoto Sommer",
            "location": "Kyoto",
            "import_template_ids": selected_ids,
            "seed_default_loot": True,
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    camp = create_resp.json()
    assert camp["location"] == "Kyoto"
    assert camp["my_membership"]["class_id"] == "map_ranger"
    code = camp["invite_code"]

    # 3. Only the 2 selected templates were imported
    quests_resp = await client.get(
        f"/api/v1/campaigns/{camp['id']}/quests",
        headers=admin["headers"],
    )
    assert quests_resp.status_code == 200
    quests = quests_resp.json()
    assert len(quests) == 2
    assert {q["template_key"] for q in quests} == set(selected_ids)

    # 4. Shareable web deep link landing page redirects to app scheme and displays code
    join_page = await client.get(f"/join/{code}")
    assert join_page.status_code == 200
    assert "Kyoto Sommer" in join_page.text
    assert "Kyoto" in join_page.text
    assert f"travelquest://join/{code}" in join_page.text
    assert code in join_page.text


@pytest.mark.asyncio
async def test_loot_catalog_personal_profile_loot_and_repeatable_xp_purchase(client):
    admin = await _dev_login(client, "loot-admin@example.com", "Loot Admin")

    # 1. Fetch global Loot Catalog
    cat_resp = await client.get("/api/v1/rpg/loot-catalog")
    assert cat_resp.status_code == 200, cat_resp.text
    catalog = cat_resp.json()
    assert len(catalog) >= 10
    coffee = next(i for i in catalog if i["id"] == "loot_coffee_dessert")
    taxi = next(i for i in catalog if i["id"] == "loot_taxi_upgrade")
    snack = next(i for i in catalog if i["id"] == "loot_snack_free")
    assert coffee["xp_cost"] == 150
    assert taxi["xp_cost"] == 400

    # 2. Player picks 1 personal loot in their profile from the same catalog
    prof_resp = await client.patch(
        "/api/v1/auth/me",
        headers=admin["headers"],
        json={"personal_loot_template_id": "loot_coffee_dessert"},
    )
    assert prof_resp.status_code == 200, prof_resp.text
    assert prof_resp.json()["personal_loot_template_id"] == "loot_coffee_dessert"
    assert prof_resp.json()["personal_loot"]["title"] == coffee["title"]

    # 3. Create campaign with explicit catalog loot selection (taxi + snack)
    c_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={
            "title": "Loot Test Reise",
            "import_package_ids": [],
            "import_loot_template_ids": ["loot_snack_free", "loot_taxi_upgrade"],
            "seed_default_loot": False,
        },
    )
    assert c_resp.status_code == 201, c_resp.text
    cid = c_resp.json()["id"]

    pool = (await client.get(f"/api/v1/campaigns/{cid}/loot/pool", headers=admin["headers"])).json()
    assert {p["template_key"] for p in pool} == {"loot_snack_free", "loot_taxi_upgrade"}
    snack_pool = next(p for p in pool if p["template_key"] == "loot_snack_free")
    taxi_pool = next(p for p in pool if p["template_key"] == "loot_taxi_upgrade")

    # 4. Duplicate-free import of additional catalog loots into campaign pool
    imp = await client.post(
        f"/api/v1/campaigns/{cid}/loot/pool/import",
        headers=admin["headers"],
        json={"template_ids": ["loot_snack_free", "loot_window_seat"]},
    )
    assert imp.status_code == 200
    imp_body = imp.json()
    assert imp_body["imported_count"] == 1
    assert imp_body["skipped_duplicates"] == 1
    assert [i["template_key"] for i in imp_body["imported_items"]] == ["loot_window_seat"]

    # 5. Start campaign and earn 550 XP via a quest
    await client.post(f"/api/v1/campaigns/{cid}/start", headers=admin["headers"])
    q = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={"title": "Große Etappe", "scope": "general", "base_xp": 550, "type_ids": []},
        )
    ).json()
    comp = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q['id']}/complete",
        headers=admin["headers"],
        json={},
    )
    assert comp.status_code == 200
    assert comp.json()["new_total_xp"] == 550

    # 6. Check overview: personal loot + campaign pool loots, affordability accurate
    ov1 = (await client.get(f"/api/v1/campaigns/{cid}/loot/overview", headers=admin["headers"])).json()
    assert ov1["available_xp"] == 550
    personal_entry = next(x for x in ov1["available_loots"] if x["source"] == "personal_profile")
    assert personal_entry["template_key"] == "loot_coffee_dessert"
    assert personal_entry["can_afford"] is True
    assert personal_entry["missing_xp"] == 0

    # 7. Buy personal profile loot TWICE (2 * 150 = 300 XP -> 250 XP left)
    p1 = await client.post(
        f"/api/v1/campaigns/{cid}/loot/purchase",
        headers=admin["headers"],
        json={"source": "personal_profile"},
    )
    assert p1.status_code == 201, p1.text
    assert p1.json()["new_total_xp"] == 400
    assert p1.json()["item"]["source_type"] == "personal_profile"
    assert p1.json()["item"]["xp_cost_snapshot"] == 150

    p2 = await client.post(
        f"/api/v1/campaigns/{cid}/loot/purchase",
        headers=admin["headers"],
        json={"source": "personal_profile"},
    )
    assert p2.status_code == 201, p2.text
    assert p2.json()["new_total_xp"] == 250

    # 8. Now taxi (400 XP) is unaffordable (grayed out in UI, blocked in API), while snack (200 XP) is affordable
    ov2 = (await client.get(f"/api/v1/campaigns/{cid}/loot/overview", headers=admin["headers"])).json()
    taxi_entry = next(x for x in ov2["available_loots"] if x["loot_pool_id"] == taxi_pool["id"])
    assert taxi_entry["can_afford"] is False
    assert taxi_entry["missing_xp"] == 150

    too_expensive = await client.post(
        f"/api/v1/campaigns/{cid}/loot/purchase",
        headers=admin["headers"],
        json={"source": "campaign_pool", "loot_pool_id": taxi_pool["id"]},
    )
    assert too_expensive.status_code == 400

    # Buy snack from campaign pool (200 XP -> 50 XP left)
    p3 = await client.post(
        f"/api/v1/campaigns/{cid}/loot/purchase",
        headers=admin["headers"],
        json={"source": "campaign_pool", "loot_pool_id": snack_pool["id"]},
    )
    assert p3.status_code == 201
    assert p3.json()["new_total_xp"] == 50

    # 9. Redeem one personal loot and verify overview counts (acquired_count=2, redeemed_count=1)
    red = await client.post(
        f"/api/v1/campaigns/{cid}/loot/inventory/{p1.json()['item']['id']}/redeem",
        headers=admin["headers"],
    )
    assert red.status_code == 200
    assert red.json()["is_redeemed"] is True

    ov3 = (await client.get(f"/api/v1/campaigns/{cid}/loot/overview", headers=admin["headers"])).json()
    personal_after = next(x for x in ov3["available_loots"] if x["source"] == "personal_profile")
    assert personal_after["acquired_count"] == 2
    assert personal_after["redeemed_count"] == 1
    assert personal_after["can_afford"] is False
    assert personal_after["missing_xp"] == 100
    assert any(i["is_redeemed"] for i in ov3["inventory"])

    # 10. Clear personal loot from profile
    clear_resp = await client.patch(
        "/api/v1/auth/me",
        headers=admin["headers"],
        json={"clear_personal_loot": True},
    )
    assert clear_resp.status_code == 200
    assert clear_resp.json()["personal_loot_template_id"] is None
    assert clear_resp.json()["personal_loot"] is None


@pytest.mark.asyncio
async def test_loot_catalog_50_generic_20_japan_and_location_scopes(client):
    admin = await _dev_login(client, "loot-scope-admin@example.com", "Scope Admin")

    # 1. Global catalog contains 50 generic + 20 Japan-specific loots = 70 total
    all_cat = (await client.get("/api/v1/rpg/loot-catalog")).json()
    assert len(all_cat) == 70

    general_loots = (await client.get("/api/v1/rpg/loot-catalog", params={"scope": "general"})).json()
    assert len(general_loots) == 50

    japan_pkg_ids = {"japan", "tokyo", "kyoto", "osaka", "nara", "hakone"}
    japan_loots = [item for item in all_cat if item["package_id"] in japan_pkg_ids]
    assert len(japan_loots) == 20

    # All 4 scopes (general, country, city, place) are represented
    scopes_present = {item["scope"] for item in all_cat}
    assert scopes_present == {"general", "country", "city", "place"}

    # Location & search filters work
    akihabara = (
        await client.get(
            "/api/v1/rpg/loot-catalog",
            params={"scope": "place", "location_ref": "Akihabara"},
        )
    ).json()
    assert len(akihabara) == 1
    assert akihabara[0]["id"] == "loot_tyo_akihabara_arcade"

    # 2. Loot packages endpoint mirrors quest packages
    pkgs = (await client.get("/api/v1/rpg/loot-packages")).json()
    pkg_counts = {p["id"]: p["loot_count"] for p in pkgs}
    assert pkg_counts == {
        "general": 50,
        "japan": 10,
        "tokyo": 3,
        "kyoto": 3,
        "osaka": 2,
        "nara": 1,
        "hakone": 1,
    }

    # 3. Create campaign importing Japan + Tokyo loot packages
    c_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={
            "title": "Japan Loot Scope Test",
            "location": "Japan",
            "import_package_ids": [],
            "import_loot_package_ids": ["japan", "tokyo"],
            "seed_default_loot": False,
        },
    )
    assert c_resp.status_code == 201, c_resp.text
    cid = c_resp.json()["id"]

    pool_initial = (
        await client.get(f"/api/v1/campaigns/{cid}/loot/pool", headers=admin["headers"])
    ).json()
    assert len(pool_initial) == 13  # 10 japan + 3 tokyo

    # 4. Duplicate-free package import: tokyo (3 dupes) + kyoto (3 new)
    imp = await client.post(
        f"/api/v1/campaigns/{cid}/loot/packages/import",
        headers=admin["headers"],
        json={"package_ids": ["tokyo", "kyoto"]},
    )
    assert imp.status_code == 200, imp.text
    imp_body = imp.json()
    assert imp_body["imported_count"] == 3
    assert imp_body["skipped_duplicates"] == 3
    assert len(imp_body["imported_items"]) == 3

    # Campaign loot packages reflect already_imported_count
    camp_pkgs = (
        await client.get(f"/api/v1/campaigns/{cid}/loot/packages", headers=admin["headers"])
    ).json()
    by_id = {p["id"]: p for p in camp_pkgs}
    assert by_id["japan"]["already_imported_count"] == 10
    assert by_id["tokyo"]["already_imported_count"] == 3
    assert by_id["kyoto"]["already_imported_count"] == 3
    assert by_id["osaka"]["already_imported_count"] == 0

    # 5. Admin creates a custom place-scoped loot item and filters pool by scope
    custom = await client.post(
        f"/api/v1/campaigns/{cid}/loot/pool",
        headers=admin["headers"],
        json={
            "title": "Shibuya-Sky-Drink",
            "description": "Ein Drink hoch über der berühmtesten Kreuzung der Welt.",
            "icon": "🌆",
            "xp_cost": 280,
            "scope": "place",
            "location_ref": "Shibuya Crossing",
        },
    )
    assert custom.status_code == 201, custom.text
    assert custom.json()["scope"] == "place"
    assert custom.json()["location_ref"] == "Shibuya Crossing"

    place_pool = (
        await client.get(
            f"/api/v1/campaigns/{cid}/loot/pool",
            params={"scope": "place"},
            headers=admin["headers"],
        )
    ).json()
    assert any(i["location_ref"] == "Shibuya Crossing" for i in place_pool)
    assert all(i["scope"] == "place" for i in place_pool)


@pytest.mark.asyncio
async def test_progress_bar_quests_lifecycle(client):
    admin = await _dev_login(client, "progress-admin@example.com", "Progress Admin")

    # 1. Seeded packages expose target_count & progress_unit
    pkgs = (await client.get("/api/v1/rpg/packages")).json()
    general_pkg = next(p for p in pkgs if p["id"] == "general")
    dishes_tpl = next(t for t in general_pkg["templates"] if t["id"] == "gen_5_local_dishes")
    assert dishes_tpl["target_count"] == 5
    assert dishes_tpl["progress_unit"] == "Gerichte"

    # 2. Create PLANNED campaign importing general package
    camp = (
        await client.post(
            "/api/v1/campaigns",
            headers=admin["headers"],
            json={
                "title": "Fortschritts-Trip",
                "import_package_ids": ["general"],
            },
        )
    ).json()
    cid = camp["id"]

    # Create custom progress-bar quest (3x Ramen)
    q_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests",
        headers=admin["headers"],
        json={
            "title": "3 Ramen-Läden testen",
            "scope": "general",
            "base_xp": 150,
            "target_count": 3,
            "progress_unit": "Ramen",
            "type_ids": ["foodie"],
        },
    )
    assert q_resp.status_code == 201, q_resp.text
    quest = q_resp.json()
    qid = quest["id"]
    assert quest["target_count"] == 3
    assert quest["progress_unit"] == "Ramen"
    assert quest["my_progress"] == 0

    # 3. Updating progress while PLANNED is rejected
    blocked = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/progress",
        headers=admin["headers"],
        json={"delta": 1},
    )
    assert blocked.status_code == 400

    # Start campaign
    start_resp = await client.post(f"/api/v1/campaigns/{cid}/start", headers=admin["headers"])
    assert start_resp.status_code == 200

    # 4. Increment +1 twice, decrement -1, increment +1 -> 2/3
    p1 = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/progress",
        headers=admin["headers"],
        json={"delta": 1},
    )
    assert p1.status_code == 200
    assert p1.json()["current_count"] == 1
    assert p1.json()["is_ready_to_complete"] is False

    p2 = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/progress",
        headers=admin["headers"],
        json={"delta": 1},
    )
    assert p2.json()["current_count"] == 2

    p_dec = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/progress",
        headers=admin["headers"],
        json={"delta": -1},
    )
    assert p_dec.json()["current_count"] == 1

    # Clamping at 0 and target_count
    p_zero = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/progress",
        headers=admin["headers"],
        json={"delta": -5},
    )
    assert p_zero.json()["current_count"] == 0

    p_set = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/progress",
        headers=admin["headers"],
        json={"current_count": 2},
    )
    assert p_set.json()["current_count"] == 2

    # List quests reflects my_progress == 2
    quests_list = (
        await client.get(f"/api/v1/campaigns/{cid}/quests", headers=admin["headers"])
    ).json()
    found = next(q for q in quests_list if q["id"] == qid)
    assert found["my_progress"] == 2
    assert found["completed_by_me"] is False

    # 5. Complete quest -> my_progress synced to target_count (3/3), further progress blocked (409)
    comp = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/complete",
        headers=admin["headers"],
        json={"note": "Alle 3 Ramen waren mega!"},
    )
    assert comp.status_code == 200, comp.text

    quests_after = (
        await client.get(
            f"/api/v1/campaigns/{cid}/quests",
            params={"include_completed": True},
            headers=admin["headers"],
        )
    ).json()
    done_q = next(q for q in quests_after if q["id"] == qid)
    assert done_q["completed_by_me"] is True
    assert done_q["my_progress"] == 3

    prog_after = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/progress",
        headers=admin["headers"],
        json={"delta": 1},
    )
    assert prog_after.status_code == 409

    # 6. Undo completion steps progress back to target_count - 1 (2/3)
    undo = await client.delete(
        f"/api/v1/campaigns/{cid}/quests/{qid}/completion",
        headers=admin["headers"],
    )
    assert undo.status_code == 200

    quests_undone = (
        await client.get(f"/api/v1/campaigns/{cid}/quests", headers=admin["headers"])
    ).json()
    undone_q = next(q for q in quests_undone if q["id"] == qid)
    assert undone_q["completed_by_me"] is False
    assert undone_q["my_progress"] == 2


@pytest.mark.asyncio
async def test_step_quests_and_step_sync_lifecycle(client):
    admin = await _dev_login(client, "steps-admin@example.com", "Steps Admin")

    # 1. Create PLANNED campaign
    camp = (
        await client.post(
            "/api/v1/campaigns",
            headers=admin["headers"],
            json={"title": "Schritt-Challenge", "import_package_ids": []},
        )
    ).json()
    cid = camp["id"]

    # Create a daily step quest (10,000 steps) and a campaign_total step quest (25,000 steps)
    daily_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests",
        headers=admin["headers"],
        json={
            "title": "10.000 Schritte an einem Tag",
            "scope": "general",
            "base_xp": 180,
            "target_count": 10000,
            "step_goal_mode": "daily",
            "type_ids": ["explorer"],
        },
    )
    assert daily_resp.status_code == 201, daily_resp.text
    daily_q = daily_resp.json()
    assert daily_q["step_goal_mode"] == "daily"
    assert daily_q["progress_unit"] == "Schritte"
    assert daily_q["target_count"] == 10000
    assert daily_q["my_progress"] == 0

    total_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests",
        headers=admin["headers"],
        json={
            "title": "25.000 Schritte auf der Reise",
            "scope": "general",
            "base_xp": 300,
            "target_count": 25000,
            "step_goal_mode": "campaign_total",
            "type_ids": ["adventure"],
        },
    )
    assert total_resp.status_code == 201, total_resp.text
    total_q = total_resp.json()
    assert total_q["step_goal_mode"] == "campaign_total"
    assert total_q["progress_unit"] == "Schritte"

    # 2. Syncing steps while PLANNED is rejected
    blocked_sync = await client.post(
        f"/api/v1/campaigns/{cid}/steps/sync",
        headers=admin["headers"],
        json={
            "today_date": "2027-01-02",
            "entries": [{"step_date": "2027-01-02", "steps": 5000, "source": "health_connect"}],
        },
    )
    assert blocked_sync.status_code == 400

    # Start campaign
    start_resp = await client.post(f"/api/v1/campaigns/{cid}/start", headers=admin["headers"])
    assert start_resp.status_code == 200

    # 3. Direct /progress endpoint is rejected for step quests
    blocked_prog = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{daily_q['id']}/progress",
        headers=admin["headers"],
        json={"delta": 1000},
    )
    assert blocked_prog.status_code == 400

    # 4. Completing before step target is reached is rejected
    early_complete = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{daily_q['id']}/complete",
        headers=admin["headers"],
        json={"note": "Zu früh"},
    )
    assert early_complete.status_code == 400

    # 5. Sync Day 1 (7,500 steps)
    sync1 = await client.post(
        f"/api/v1/campaigns/{cid}/steps/sync",
        headers=admin["headers"],
        json={
            "today_date": "2027-01-02",
            "entries": [{"step_date": "2027-01-02", "steps": 7500, "source": "health_connect"}],
        },
    )
    assert sync1.status_code == 200, sync1.text
    s1 = sync1.json()
    assert s1["summary"]["today_steps"] == 7500
    assert s1["summary"]["best_day_steps"] == 7500
    assert s1["summary"]["total_steps"] == 7500
    assert s1["summary"]["step_quests_total"] == 2
    assert s1["summary"]["step_quests_ready_count"] == 0

    # 6. Idempotent update of Day 1 (11,200) + Day 2 (14,500) -> total 25,700, best 14,500
    sync2 = await client.post(
        f"/api/v1/campaigns/{cid}/steps/sync",
        headers=admin["headers"],
        json={
            "today_date": "2027-01-03",
            "entries": [
                {"step_date": "2027-01-02", "steps": 11200, "source": "health_connect"},
                {"step_date": "2027-01-03", "steps": 14500, "source": "apple_health"},
            ],
        },
    )
    assert sync2.status_code == 200, sync2.text
    s2 = sync2.json()
    assert s2["summary"]["today_steps"] == 14500
    assert s2["summary"]["best_day_steps"] == 14500
    assert s2["summary"]["total_steps"] == 25700
    assert s2["summary"]["step_quests_ready_count"] == 2

    # Check GET /steps/summary
    summary_get = (
        await client.get(
            f"/api/v1/campaigns/{cid}/steps/summary",
            params={"today_date": "2027-01-03"},
            headers=admin["headers"],
        )
    ).json()
    assert summary_get["total_steps"] == 25700
    assert len(summary_get["daily_logs"]) == 2

    # 7. Complete both step quests now that targets are reached
    c_daily = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{daily_q['id']}/complete",
        headers=admin["headers"],
        json={"note": "14.500 Schritte heute geschafft!"},
    )
    assert c_daily.status_code == 200, c_daily.text

    c_total = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{total_q['id']}/complete",
        headers=admin["headers"],
        json={"note": "25k geknackt!"},
    )
    assert c_total.status_code == 200, c_total.text

    # 8. Newly created step quest immediately reflects already-synced steps
    late_q_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests",
        headers=admin["headers"],
        json={
            "title": "12.000 Schritte Power-Tag",
            "scope": "general",
            "base_xp": 200,
            "target_count": 12000,
            "step_goal_mode": "daily",
            "type_ids": ["explorer"],
        },
    )
    assert late_q_resp.status_code == 201, late_q_resp.text
    late_q = late_q_resp.json()
    assert late_q["my_progress"] == 12000


@pytest.mark.asyncio
async def test_story_chapters_lifecycle_locking_and_recap_leaderboard(client):
    admin = await _dev_login(client, "chapter-admin@example.com", "Admin")
    player = await _dev_login(client, "chapter-player@example.com", "Mina")

    # 1. Create campaign with 2 chapters + global quest
    create_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={
            "title": "Japan Rundreise Chapters",
            "location": "Japan",
            "class_id": "map_ranger",
            "import_package_ids": [],
            "seed_default_loot": True,
            "chapters": [
                {"title": "Tokio", "location_ref": "Tokio", "import_package_ids": []},
                {"title": "Kyoto", "location_ref": "Kyoto", "import_package_ids": []},
            ],
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    campaign = create_resp.json()
    cid = campaign["id"]
    assert len(campaign["chapters"]) == 2
    ch1, ch2 = campaign["chapters"][0], campaign["chapters"][1]
    assert ch1["title"] == "Tokio"
    assert ch1["status"] == "LOCKED"
    assert ch2["title"] == "Kyoto"
    assert ch2["status"] == "LOCKED"

    # Player joins & is approved
    await client.post(
        "/api/v1/campaigns/join",
        headers=player["headers"],
        json={"invite_code": campaign["invite_code"], "class_id": "foodie_alchemist"},
    )
    await client.post(
        f"/api/v1/campaigns/{cid}/members/{player['user']['id']}/decision",
        headers=admin["headers"],
        json={"status": "ACTIVE"},
    )

    # Create chapter-specific and global quests
    q_ch1_a = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={
                "title": "Shibuya Crossing Foto",
                "scope": "city",
                "location_ref": "Tokio",
                "chapter_id": ch1["id"],
                "base_xp": 200,
                "type_ids": ["explorer"],
            },
        )
    ).json()
    q_ch1_b = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={
                "title": "Ramen in Shinjuku",
                "scope": "city",
                "location_ref": "Tokio",
                "chapter_id": ch1["id"],
                "base_xp": 300,
                "type_ids": ["foodie"],
            },
        )
    ).json()
    q_ch2 = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={
                "title": "Fushimi Inari Tore",
                "scope": "city",
                "location_ref": "Kyoto",
                "chapter_id": ch2["id"],
                "base_xp": 150,
                "type_ids": ["culture"],
            },
        )
    ).json()
    q_global = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={
                "title": "Reise-Tagebuch Eintrag",
                "scope": "general",
                "base_xp": 100,
                "type_ids": ["social"],
            },
        )
    ).json()

    # 2. Start campaign -> Chapter 1 becomes ACTIVE, Chapter 2 stays LOCKED
    started = (
        await client.post(f"/api/v1/campaigns/{cid}/start", headers=admin["headers"])
    ).json()
    assert started["status"] == "ACTIVE"
    assert started["chapters"][0]["status"] == "ACTIVE"
    assert started["chapters"][1]["status"] == "LOCKED"

    # 3. Attempting to complete a LOCKED chapter quest fails with 400
    locked_try = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_ch2['id']}/complete",
        headers=admin["headers"],
        json={"note": "Zu früh!"},
    )
    assert locked_try.status_code == 400

    # 4. Complete Chapter 1 quests + global quest
    # Admin finishes q_ch1_a (200 * 1.15 = 230 XP)
    r_adm = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_ch1_a['id']}/complete",
        headers=admin["headers"],
        json={"note": "Mega Aussicht!"},
    )
    assert r_adm.status_code == 200, r_adm.text

    # Player finishes q_ch1_b (300 * 1.20 = 360 XP) -> Player leads Chapter 1!
    r_plr = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_ch1_b['id']}/complete",
        headers=player["headers"],
        json={"note": "Beste Ramen!"},
    )
    assert r_plr.status_code == 200, r_plr.text

    # Global quest works anytime
    r_glob = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_global['id']}/complete",
        headers=admin["headers"],
        json={"note": "Tag 1"},
    )
    assert r_glob.status_code == 200, r_glob.text

    # 5. Non-admin cannot complete chapter
    forbid = await client.post(
        f"/api/v1/campaigns/{cid}/chapters/{ch1['id']}/complete",
        headers=player["headers"],
    )
    assert forbid.status_code == 403

    # 6. Admin completes Chapter 1 -> Recap & Group Leaderboard + Chapter 2 unlocks
    recap_resp = await client.post(
        f"/api/v1/campaigns/{cid}/chapters/{ch1['id']}/complete",
        headers=admin["headers"],
    )
    assert recap_resp.status_code == 200, recap_resp.text
    recap = recap_resp.json()
    assert recap["chapter"]["status"] == "COMPLETED"
    assert recap["total_quests"] == 2
    assert recap["unique_quests_completed"] == 2
    assert recap["total_completions"] == 2
    assert recap["total_xp_earned"] == 360 + 230
    assert recap["next_chapter"]["id"] == ch2["id"]
    assert recap["next_chapter"]["status"] == "ACTIVE"
    assert len(recap["leaderboard"]) == 2
    assert recap["leaderboard"][0]["user_id"] == player["user"]["id"]
    assert recap["leaderboard"][0]["rank"] == 1
    assert recap["leaderboard"][0]["chapter_xp"] == 360
    assert recap["leaderboard"][1]["user_id"] == admin["user"]["id"]
    assert recap["leaderboard"][1]["rank"] == 2
    assert recap["leaderboard"][1]["chapter_xp"] == 230

    # 7. Feed contains chapter_completed milestone event
    feed = (
        await client.get(f"/api/v1/campaigns/{cid}/feed", headers=player["headers"])
    ).json()
    ch_events = [e for e in feed if e["event_type"] == "chapter_completed"]
    assert len(ch_events) == 1
    assert ch_events[0]["chapter_id"] == ch1["id"]
    assert ch_events[0]["chapter_title"] == "Tokio"

    # 8. Chapter 1 quests are now deactivated (cannot complete or undo!)
    late_complete = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_ch1_b['id']}/complete",
        headers=admin["headers"],
        json={"note": "Nachzügler"},
    )
    assert late_complete.status_code == 400

    late_undo = await client.delete(
        f"/api/v1/campaigns/{cid}/quests/{q_ch1_a['id']}/completion",
        headers=admin["headers"],
    )
    assert late_undo.status_code == 400

    # 9. Chapter 2 quest is now playable!
    ch2_complete = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q_ch2['id']}/complete",
        headers=admin["headers"],
        json={"note": "Kyoto angekommen!"},
    )
    assert ch2_complete.status_code == 200, ch2_complete.text

    # 10. Recap endpoint works for any active member
    recap_get = await client.get(
        f"/api/v1/campaigns/{cid}/chapters/{ch1['id']}/recap",
        headers=player["headers"],
    )
    assert recap_get.status_code == 200
    assert recap_get.json()["leaderboard"][0]["chapter_xp"] == 360

    # 11. Add Chapter 3 and delete it -> its quest becomes travel-wide (chapter_id = None)
    ch3 = (
        await client.post(
            f"/api/v1/campaigns/{cid}/chapters",
            headers=admin["headers"],
            json={"title": "Osaka", "location_ref": "Osaka"},
        )
    ).json()
    assert ch3["status"] == "LOCKED"
    q_ch3 = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={
                "title": "Takoyaki in Dotonbori",
                "scope": "city",
                "location_ref": "Osaka",
                "chapter_id": ch3["id"],
                "base_xp": 120,
                "type_ids": ["foodie"],
            },
        )
    ).json()
    del_resp = await client.delete(
        f"/api/v1/campaigns/{cid}/chapters/{ch3['id']}",
        headers=admin["headers"],
    )
    assert del_resp.status_code == 204
    quests_after = (
        await client.get(
            f"/api/v1/campaigns/{cid}/quests",
            params={"include_completed": True},
            headers=admin["headers"],
        )
    ).json()
    detached = next(q for q in quests_after if q["id"] == q_ch3["id"])
    assert detached["chapter_id"] is None
    assert detached["is_disabled_by_chapter"] is False


@pytest.mark.asyncio
async def test_chapter_reordering_planned_and_active(client):
    admin = await _dev_login(client, "reorder-admin@example.com", "Reorder Admin")

    camp = (
        await client.post(
            "/api/v1/campaigns",
            headers=admin["headers"],
            json={
                "title": "Japan Rundreise",
                "import_package_ids": [],
                "chapters": [
                    {"title": "Tokio", "location_ref": "Tokio"},
                    {"title": "Kyoto", "location_ref": "Kyoto"},
                    {"title": "Osaka", "location_ref": "Osaka"},
                ],
            },
        )
    ).json()
    cid = camp["id"]
    ch_tokyo, ch_kyoto, ch_osaka = camp["chapters"]

    # 1. While PLANNED, all chapters can be freely reordered
    r1 = await client.post(
        f"/api/v1/campaigns/{cid}/chapters/reorder",
        headers=admin["headers"],
        json={"chapter_ids": [ch_osaka["id"], ch_tokyo["id"], ch_kyoto["id"]]},
    )
    assert r1.status_code == 200, r1.text
    reordered = r1.json()
    assert [c["title"] for c in reordered] == ["Osaka", "Tokio", "Kyoto"]
    assert [c["order_index"] for c in reordered] == [0, 1, 2]

    # 2. Start campaign -> first chapter ("Osaka") becomes ACTIVE
    start_resp = await client.post(f"/api/v1/campaigns/{cid}/start", headers=admin["headers"])
    assert start_resp.status_code == 200
    started_chapters = start_resp.json()["chapters"]
    assert started_chapters[0]["title"] == "Osaka"
    assert started_chapters[0]["status"] == "ACTIVE"

    # 3. While ACTIVE, moving the ACTIVE chapter is rejected
    bad_move = await client.post(
        f"/api/v1/campaigns/{cid}/chapters/reorder",
        headers=admin["headers"],
        json={"chapter_ids": [ch_tokyo["id"], ch_osaka["id"], ch_kyoto["id"]]},
    )
    assert bad_move.status_code == 400

    # 4. Reordering the upcoming LOCKED chapters succeeds
    r2 = await client.post(
        f"/api/v1/campaigns/{cid}/chapters/reorder",
        headers=admin["headers"],
        json={"chapter_ids": [ch_osaka["id"], ch_kyoto["id"], ch_tokyo["id"]]},
    )
    assert r2.status_code == 200, r2.text
    assert [c["title"] for c in r2.json()] == ["Osaka", "Kyoto", "Tokio"]


@pytest.mark.asyncio
async def test_character_avatar_customization_and_propagation(client):
    user = await _dev_login(client, "avatar-hero@example.com", "Avatar Hero")

    # 1. Initially avatar_config is None
    me_initial = (await client.get("/api/v1/auth/me", headers=user["headers"])).json()
    assert me_initial["avatar_config"] is None

    # 2. Invalid hex color or unknown style is rejected with 422
    bad_resp = await client.patch(
        "/api/v1/auth/me",
        headers=user["headers"],
        json={"avatar_config": {"eye_color": "not-a-hex", "headwear": "viking_helmet"}},
    )
    assert bad_resp.status_code == 422

    # 3. Save a complete custom character configuration covering gender, body type & all 9 categories
    custom_avatar = {
        "gender": "feminine",
        "body_type": "athletic",
        "head_shape": "heart",
        "skin_tone": "#E0AC80",
        "eye_color": "#16A34A",
        "hair_style": "spiky",
        "hair_color": "#B84325",
        "headwear": "explorer_hat",
        "headwear_color": "#785A3D",
        "sunglasses": "aviator",
        "sunglasses_color": "#1E293B",
        "top_style": "jacket",
        "top_color": "#1F6F5B",
        "pants_style": "cargo",
        "pants_color": "#334155",
        "shoes_style": "hiking_boots",
        "shoes_color": "#B45309",
        "bag_style": "backpack",
        "bag_color": "#C84B31",
    }
    patch_resp = await client.patch(
        "/api/v1/auth/me",
        headers=user["headers"],
        json={"avatar_config": custom_avatar},
    )
    assert patch_resp.status_code == 200, patch_resp.text
    assert patch_resp.json()["avatar_config"] == custom_avatar

    # 4. Create campaign with a chapter, start it, complete a quest -> verify avatar_config in
    #    campaign detail, feed events, and chapter recap leaderboard
    camp_resp = await client.post(
        "/api/v1/campaigns",
        headers=user["headers"],
        json={
            "title": "Avatar Reise",
            "import_package_ids": [],
            "chapters": [{"title": "Start-Etappe"}],
        },
    )
    assert camp_resp.status_code == 201, camp_resp.text
    camp = camp_resp.json()
    cid = camp["id"]
    ch_id = camp["chapters"][0]["id"]
    assert camp["my_membership"]["avatar_config"] == custom_avatar
    assert camp["members"][0]["avatar_config"] == custom_avatar

    await client.post(f"/api/v1/campaigns/{cid}/start", headers=user["headers"])

    q_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests",
        headers=user["headers"],
        json={
            "title": "Selfie mit Entdecker-Hut",
            "scope": "general",
            "chapter_id": ch_id,
            "base_xp": 120,
            "type_ids": ["explorer"],
        },
    )
    assert q_resp.status_code == 201
    qid = q_resp.json()["id"]

    comp_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/complete",
        headers=user["headers"],
        json={"note": "Neuer Look!"},
    )
    assert comp_resp.status_code == 200
    assert comp_resp.json()["event"]["avatar_config"] == custom_avatar

    feed = (await client.get(f"/api/v1/campaigns/{cid}/feed", headers=user["headers"])).json()
    assert feed[0]["avatar_config"] == custom_avatar

    recap = (
        await client.get(
            f"/api/v1/campaigns/{cid}/chapters/{ch_id}/recap",
            headers=user["headers"],
        )
    ).json()
    assert recap["leaderboard"][0]["avatar_config"] == custom_avatar


@pytest.mark.asyncio
async def test_profile_wizard_onboarding_and_three_personal_loots(client):
    user = await _dev_login(client, "wizard-hero@example.com", "Initial Name")
    assert user["user"]["onboarding_completed"] is False
    assert user["user"]["personal_loot_template_ids"] == []
    assert user["user"]["personal_loots"] == []

    # Fetch catalog templates
    catalog = (await client.get("/api/v1/rpg/loot-catalog", headers=user["headers"])).json()
    assert len(catalog) >= 4
    # Pick 4 low-cost templates for testing
    sorted_cat = sorted(catalog, key=lambda x: x["xp_cost"])
    pick3 = [item["id"] for item in sorted_cat[:3]]
    pick4 = [item["id"] for item in sorted_cat[:4]]

    # 1. Selecting 4 personal loots is rejected (max 3)
    too_many = await client.patch(
        "/api/v1/auth/me",
        headers=user["headers"],
        json={"personal_loot_template_ids": pick4},
    )
    assert too_many.status_code == 400

    # 2. Complete profile wizard in one PATCH: nickname, avatar, default class, 3 personal loots, onboarding_completed
    wizard_resp = await client.patch(
        "/api/v1/auth/me",
        headers=user["headers"],
        json={
            "display_name": "Wanderfuchs",
            "default_class_id": "foodie_alchemist",
            "personal_loot_template_ids": pick3,
            "onboarding_completed": True,
            "avatar_config": {
                "gender": "neutral",
                "body_type": "average",
                "head_shape": "oval",
                "skin_tone": "#F1C27D",
                "eye_color": "#2563EB",
                "hair_style": "short",
                "hair_color": "#2C1E1A",
                "headwear": "cap",
                "headwear_color": "#C84B31",
                "sunglasses": "none",
                "sunglasses_color": "#1E293B",
                "top_style": "hoodie",
                "top_color": "#1F6F5B",
                "pants_style": "jeans",
                "pants_color": "#334155",
                "shoes_style": "sneakers",
                "shoes_color": "#1E293B",
                "bag_style": "daypack",
                "bag_color": "#C84B31",
            },
        },
    )
    assert wizard_resp.status_code == 200, wizard_resp.text
    updated = wizard_resp.json()
    assert updated["display_name"] == "Wanderfuchs"
    assert updated["default_class_id"] == "foodie_alchemist"
    assert updated["onboarding_completed"] is True
    assert updated["personal_loot_template_ids"] == pick3
    assert [item["id"] for item in updated["personal_loots"]] == pick3
    assert updated["personal_loot_template_id"] == pick3[0]

    # 3. Create & start campaign, earn XP, verify all 3 personal loots appear in overview and #2 can be purchased
    camp = (
        await client.post(
            "/api/v1/campaigns",
            headers=user["headers"],
            json={"title": "3-Loot-Reise", "import_package_ids": []},
        )
    ).json()
    cid = camp["id"]
    await client.post(f"/api/v1/campaigns/{cid}/start", headers=user["headers"])

    q = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=user["headers"],
            json={
                "title": "Große XP-Quest",
                "scope": "general",
                "base_xp": 600,
                "type_ids": ["foodie"],
            },
        )
    ).json()
    await client.post(
        f"/api/v1/campaigns/{cid}/quests/{q['id']}/complete",
        headers=user["headers"],
        json={"note": "Geschafft!"},
    )

    overview = (
        await client.get(f"/api/v1/campaigns/{cid}/loot/overview", headers=user["headers"])
    ).json()
    personal_in_shop = [l for l in overview["available_loots"] if l["source"] == "personal_profile"]
    assert [l["template_key"] for l in personal_in_shop] == pick3

    # Purchase the 2nd personal loot specifically
    purchase_resp = await client.post(
        f"/api/v1/campaigns/{cid}/loot/purchase",
        headers=user["headers"],
        json={"source": "personal_profile", "template_key": pick3[1]},
    )
    assert purchase_resp.status_code == 201, purchase_resp.text
    assert purchase_resp.json()["item"]["template_key_snapshot"] == pick3[1]

    # Purchasing a template_key that is NOT in the user's personal loots is rejected
    bad_purchase = await client.post(
        f"/api/v1/campaigns/{cid}/loot/purchase",
        headers=user["headers"],
        json={"source": "personal_profile", "template_key": pick4[3]},
    )
    assert bad_purchase.status_code == 400


@pytest.mark.asyncio
async def test_loot_package_import_returns_imported_items_and_single_import(client):
    admin = await _dev_login(client, "loot_pkg_admin@example.com", "Loot Admin")

    camp_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={
            "title": "Kyoto Loot Test",
            "import_package_ids": [],
            "seed_default_loot": False,
        },
    )
    assert camp_resp.status_code == 201, camp_resp.text
    cid = camp_resp.json()["id"]

    # 1. Fetch campaign loot packages and verify Kyoto templates are listed
    pkgs_resp = await client.get(
        f"/api/v1/campaigns/{cid}/loot/packages",
        headers=admin["headers"],
    )
    assert pkgs_resp.status_code == 200, pkgs_resp.text
    pkgs = pkgs_resp.json()
    kyoto_pkg = next(p for p in pkgs if p["id"] == "kyoto")
    assert kyoto_pkg["loot_count"] == 3
    assert kyoto_pkg["already_imported_count"] == 0
    assert len(kyoto_pkg["templates"]) == 3

    first_tpl = kyoto_pkg["templates"][0]

    # 2. Import a single loot template from the package
    single_resp = await client.post(
        f"/api/v1/campaigns/{cid}/loot/pool/import",
        headers=admin["headers"],
        json={"template_ids": [first_tpl["id"]]},
    )
    assert single_resp.status_code == 200, single_resp.text
    single_data = single_resp.json()
    assert single_data["imported_count"] == 1
    assert single_data["skipped_duplicates"] == 0
    assert len(single_data["imported_items"]) == 1
    assert single_data["imported_items"][0]["template_key"] == first_tpl["id"]
    assert single_data["imported_items"][0]["title"] == first_tpl["title"]

    # 3. Import the whole Kyoto package -> 2 new loots returned, 1 duplicate skipped
    pkg_imp_resp = await client.post(
        f"/api/v1/campaigns/{cid}/loot/packages/import",
        headers=admin["headers"],
        json={"package_ids": ["kyoto"]},
    )
    assert pkg_imp_resp.status_code == 200, pkg_imp_resp.text
    pkg_imp_data = pkg_imp_resp.json()
    assert pkg_imp_data["imported_count"] == 2
    assert pkg_imp_data["skipped_duplicates"] == 1
    assert len(pkg_imp_data["imported_items"]) == 2
    returned_keys = {item["template_key"] for item in pkg_imp_data["imported_items"]}
    expected_remaining = {t["id"] for t in kyoto_pkg["templates"][1:]}
    assert returned_keys == expected_remaining

    # 4. Package now reports 3/3 imported
    pkgs_after = (
        await client.get(
            f"/api/v1/campaigns/{cid}/loot/packages",
            headers=admin["headers"],
        )
    ).json()
    kyoto_after = next(p for p in pkgs_after if p["id"] == "kyoto")
    assert kyoto_after["already_imported_count"] == 3


@pytest.mark.asyncio
async def test_quest_package_import_returns_imported_items_and_single_import(client):
    admin = await _dev_login(client, "quest_pkg_admin@example.com", "Quest Admin")

    camp_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={
            "title": "Kyoto Quest Test",
            "import_package_ids": [],
            "seed_default_loot": False,
        },
    )
    assert camp_resp.status_code == 201, camp_resp.text
    cid = camp_resp.json()["id"]

    # 1. Fetch campaign quest packages and verify Kyoto templates + already_imported flags
    pkgs_resp = await client.get(
        f"/api/v1/campaigns/{cid}/packages",
        headers=admin["headers"],
    )
    assert pkgs_resp.status_code == 200, pkgs_resp.text
    pkgs = pkgs_resp.json()
    kyoto_pkg = next(p for p in pkgs if p["id"] == "kyoto")
    assert kyoto_pkg["quest_count"] == 3
    assert kyoto_pkg["already_imported_count"] == 0
    assert len(kyoto_pkg["templates"]) == 3
    assert all(t["already_imported"] is False for t in kyoto_pkg["templates"])

    first_tpl = kyoto_pkg["templates"][0]

    # 2. Import a single quest template from the package
    single_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests/import",
        headers=admin["headers"],
        json={"template_ids": [first_tpl["id"]]},
    )
    assert single_resp.status_code == 200, single_resp.text
    single_data = single_resp.json()
    assert single_data["imported_count"] == 1
    assert single_data["skipped_duplicates"] == 0
    assert len(single_data["imported_items"]) == 1
    assert single_data["imported_items"][0]["template_key"] == first_tpl["id"]
    assert single_data["imported_items"][0]["title"] == first_tpl["title"]

    # 3. Verify package reports 1/3 imported and marks first_tpl as already_imported
    pkgs_mid = (
        await client.get(
            f"/api/v1/campaigns/{cid}/packages",
            headers=admin["headers"],
        )
    ).json()
    kyoto_mid = next(p for p in pkgs_mid if p["id"] == "kyoto")
    assert kyoto_mid["already_imported_count"] == 1
    by_tpl = {t["id"]: t for t in kyoto_mid["templates"]}
    assert by_tpl[first_tpl["id"]]["already_imported"] is True

    # 4. Import the whole Kyoto quest package -> 2 new quests returned, 1 duplicate skipped
    pkg_imp_resp = await client.post(
        f"/api/v1/campaigns/{cid}/packages/import",
        headers=admin["headers"],
        json={"package_ids": ["kyoto"]},
    )
    assert pkg_imp_resp.status_code == 200, pkg_imp_resp.text
    pkg_imp_data = pkg_imp_resp.json()
    assert pkg_imp_data["imported_count"] == 2
    assert pkg_imp_data["skipped_duplicates"] == 1
    assert len(pkg_imp_data["imported_items"]) == 2
    returned_keys = {item["template_key"] for item in pkg_imp_data["imported_items"]}
    expected_remaining = {t["id"] for t in kyoto_pkg["templates"][1:]}
    assert returned_keys == expected_remaining

    # 5. Package now reports 3/3 imported
    pkgs_after = (
        await client.get(
            f"/api/v1/campaigns/{cid}/packages",
            headers=admin["headers"],
        )
    ).json()
    kyoto_after = next(p for p in pkgs_after if p["id"] == "kyoto")
    assert kyoto_after["already_imported_count"] == 3
    assert all(t["already_imported"] is True for t in kyoto_after["templates"])


@pytest.mark.asyncio
async def test_join_deeplink_and_app_download_dev_and_store_modes(client, monkeypatch):
    from app.core.config import Settings
    from app.services import app_download

    app_download.clear_download_cache()

    # 1. Dev-Modus mit gemockter EAS API (ai-draft APK)
    dev_settings = Settings(
        APP_DOWNLOAD_MODE="dev",
        EXPO_TOKEN="fake-expo-token",
        EXPO_PROJECT_ID="21e65d03-91bd-427e-825f-7e73357155b4",
        EXPO_ANDROID_BUILD_PROFILE="development",
        EXPO_ANDROID_BUILD_CHANNEL="ai-draft",
        EXPO_BUILD_CACHE_TTL_SECONDS=600,
    )
    monkeypatch.setattr("app.main.get_settings", lambda: dev_settings)

    eas_calls = []

    async def fake_query_eas_builds(*, expo_token, project_id, build_profile, channel):
        eas_calls.append((project_id, build_profile, channel))
        return [
            {
                "id": "build-123",
                "status": "FINISHED",
                "platform": "ANDROID",
                "buildProfile": "development",
                "channel": "ai-draft",
                "appVersion": "1.0.0",
                "completedAt": "2027-01-02T17:00:00Z",
                "artifacts": {
                    "applicationArchiveUrl": "https://expo.dev/artifacts/eas/latest-ai-draft.apk",
                },
            }
        ]

    monkeypatch.setattr(app_download, "_query_eas_builds", fake_query_eas_builds)

    # /download/android leitet direkt auf die neueste EAS-APK weiter
    dl_resp = await client.get("/download/android", follow_redirects=False)
    assert dl_resp.status_code == 302
    assert dl_resp.headers["location"] == "https://expo.dev/artifacts/eas/latest-ai-draft.apk"
    assert dl_resp.headers["cache-control"] == "no-store"

    # /download/info liefert Metadaten und nutzt den Cache (kein zweiter EAS-Call)
    info_resp = await client.get("/download/info")
    assert info_resp.status_code == 200
    info = info_resp.json()
    assert info["mode"] == "dev"
    assert info["android"]["available"] is True
    assert info["android"]["source"] == "eas_api"
    assert info["android"]["channel"] == "ai-draft"
    assert info["android"]["app_version"] == "1.0.0"
    assert info["ios"]["available"] is False
    assert len(eas_calls) == 1

    # /join/{code} zeigt APK-Download-Button und Build-Hinweis
    join_resp = await client.get("/join/AB12CD")
    assert join_resp.status_code == 200
    assert 'href="/download/android"' in join_resp.text
    assert "Android-App herunterladen (APK)" in join_resp.text
    assert "ai-draft · v1.0.0" in join_resp.text

    # 2. Dev-Modus ohne EXPO_TOKEN -> Fallback-URL greift
    app_download.clear_download_cache()
    fallback_settings = Settings(
        APP_DOWNLOAD_MODE="dev",
        EXPO_TOKEN="",
        ANDROID_APK_FALLBACK_URL="https://storage.googleapis.com/travel-quest-dev-media/latest.apk",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: fallback_settings)

    fb_resp = await client.get("/download/android", follow_redirects=False)
    assert fb_resp.status_code == 302
    assert fb_resp.headers["location"] == "https://storage.googleapis.com/travel-quest-dev-media/latest.apk"

    # 3. Dev-Modus ohne EAS & ohne Fallback -> saubere 503-HTML-Meldung
    app_download.clear_download_cache()
    empty_dev_settings = Settings(APP_DOWNLOAD_MODE="dev", EXPO_TOKEN="", ANDROID_APK_FALLBACK_URL="")
    monkeypatch.setattr("app.main.get_settings", lambda: empty_dev_settings)

    unavail_resp = await client.get("/download/android", follow_redirects=False)
    assert unavail_resp.status_code == 503
    assert "Android-APK aktuell nicht verfügbar" in unavail_resp.text

    # 4. Store-Modus -> Play Store & App Store Links
    app_download.clear_download_cache()
    store_settings = Settings(
        APP_DOWNLOAD_MODE="store",
        ANDROID_STORE_URL="https://play.google.com/store/apps/details?id=com.travelquest.rpg",
        IOS_STORE_URL="https://apps.apple.com/app/id1234567890",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: store_settings)

    play_resp = await client.get("/download/android", follow_redirects=False)
    assert play_resp.status_code == 302
    assert play_resp.headers["location"] == "https://play.google.com/store/apps/details?id=com.travelquest.rpg"

    ios_resp = await client.get("/download/ios", follow_redirects=False)
    assert ios_resp.status_code == 302
    assert ios_resp.headers["location"] == "https://apps.apple.com/app/id1234567890"

    store_join = await client.get("/join/AB12CD")
    assert store_join.status_code == 200
    assert "Google Play Store" in store_join.text
    assert "Apple App Store" in store_join.text
    assert "Android-App herunterladen (APK)" not in store_join.text

    app_download.clear_download_cache()


@pytest.mark.asyncio
async def test_loot_redemption_with_polaroid_note_feed_and_edit(client):
    admin = await _dev_login(client, "loot_redeem_admin@example.com", "Alex")
    buddy = await _dev_login(client, "loot_redeem_buddy@example.com", "Sam")

    # 1. Create & start campaign with custom loot item
    camp = (
        await client.post(
            "/api/v1/campaigns",
            headers=admin["headers"],
            json={
                "title": "Loot Einlösung Reise",
                "import_package_ids": [],
                "seed_default_loot": False,
            },
        )
    ).json()
    cid = camp["id"]
    await client.post(f"/api/v1/campaigns/{cid}/start", headers=admin["headers"])

    # Buddy joins & gets accepted
    await client.post(
        "/api/v1/campaigns/join",
        headers=buddy["headers"],
        json={"invite_code": camp["invite_code"]},
    )
    await client.post(
        f"/api/v1/campaigns/{cid}/members/{buddy['user']['id']}/decision",
        headers=admin["headers"],
        json={"status": "ACTIVE"},
    )

    # Create a custom loot and a quest so Alex earns XP and purchases the loot
    pool_item = (
        await client.post(
            f"/api/v1/campaigns/{cid}/loot/pool",
            headers=admin["headers"],
            json={
                "title": "Gratis Ramen-Runde",
                "description": "Die Gruppe spendiert eine Schüssel Ramen nach Wahl.",
                "icon": "🍜",
                "xp_cost": 150,
                "scope": "general",
            },
        )
    ).json()

    quest = (
        await client.post(
            f"/api/v1/campaigns/{cid}/quests",
            headers=admin["headers"],
            json={
                "title": "Erster Meilenstein",
                "scope": "general",
                "base_xp": 200,
                "type_ids": ["foodie"],
            },
        )
    ).json()
    await client.post(
        f"/api/v1/campaigns/{cid}/quests/{quest['id']}/complete",
        headers=admin["headers"],
        json={"note": "Quest erledigt!"},
    )

    purchase = await client.post(
        f"/api/v1/campaigns/{cid}/loot/purchase",
        headers=admin["headers"],
        json={"source": "campaign_pool", "loot_pool_id": pool_item["id"]},
    )
    assert purchase.status_code == 201, purchase.text
    inv_id = purchase.json()["item"]["id"]

    # 2. Redeem loot with note + polaroid photo (just like quest completion)
    redeem_resp = await client.post(
        f"/api/v1/campaigns/{cid}/loot/inventory/{inv_id}/redeem",
        headers=admin["headers"],
        json={
            "note": "Sam hat mir die beste Tonkotsu-Ramen ausgegeben!",
            "polaroid_url": "https://cdn.example.com/ramen-loot.jpg",
            "original_local_uri": "file:///local/ramen-loot.jpg",
        },
    )
    assert redeem_resp.status_code == 200, redeem_resp.text
    redeemed_item = redeem_resp.json()
    assert redeemed_item["is_redeemed"] is True
    assert redeemed_item["redemption_event_id"] is not None
    assert redeemed_item["redemption_note"] == "Sam hat mir die beste Tonkotsu-Ramen ausgegeben!"
    assert redeemed_item["redemption_polaroid_url"] == "https://cdn.example.com/ramen-loot.jpg"
    assert redeemed_item["redemption_original_local_uri"] == "file:///local/ramen-loot.jpg"

    # 3. Verify feed event contains full loot metadata, polaroid, and note (and buddy can react)
    feed_buddy = (await client.get(f"/api/v1/campaigns/{cid}/feed", headers=buddy["headers"])).json()
    loot_ev = next(e for e in feed_buddy if e["event_type"] == "loot_redeemed")
    assert loot_ev["id"] == redeemed_item["redemption_event_id"]
    assert loot_ev["inventory_item_id"] == inv_id
    assert loot_ev["loot_title"] == "Gratis Ramen-Runde"
    assert loot_ev["loot_icon"] == "🍜"
    assert loot_ev["loot_description"] == "Die Gruppe spendiert eine Schüssel Ramen nach Wahl."
    assert loot_ev["loot_xp_cost"] == 150
    assert loot_ev["note"] == "Sam hat mir die beste Tonkotsu-Ramen ausgegeben!"
    assert loot_ev["polaroid_url"] == "https://cdn.example.com/ramen-loot.jpg"
    # original_local_uri is private to the owner
    assert loot_ev["original_local_uri"] is None

    react_resp = await client.post(
        f"/api/v1/campaigns/{cid}/feed/{loot_ev['id']}/reactions",
        headers=buddy["headers"],
        json={"emoji": "🔥"},
    )
    assert react_resp.status_code == 200
    assert react_resp.json() == [{"emoji": "🔥", "count": 1, "reacted_by_me": True}]

    # 4. Edit redemption note & polaroid afterwards
    edit_resp = await client.patch(
        f"/api/v1/campaigns/{cid}/loot/inventory/{inv_id}/redemption",
        headers=admin["headers"],
        json={
            "note": "Aktualisierte Notiz: Mit Extra-Ei!",
            "polaroid_url": "https://cdn.example.com/ramen-loot-v2.jpg",
        },
    )
    assert edit_resp.status_code == 200, edit_resp.text
    edited_item = edit_resp.json()
    assert edited_item["redemption_note"] == "Aktualisierte Notiz: Mit Extra-Ei!"
    assert edited_item["redemption_polaroid_url"] == "https://cdn.example.com/ramen-loot-v2.jpg"

    # Verify overview & feed reflect the updated redemption
    overview = (
        await client.get(f"/api/v1/campaigns/{cid}/loot/overview", headers=admin["headers"])
    ).json()
    ov_item = next(i for i in overview["inventory"] if i["id"] == inv_id)
    assert ov_item["redemption_note"] == "Aktualisierte Notiz: Mit Extra-Ei!"
    assert ov_item["redemption_polaroid_url"] == "https://cdn.example.com/ramen-loot-v2.jpg"

    feed_after = (await client.get(f"/api/v1/campaigns/{cid}/feed", headers=admin["headers"])).json()
    loot_ev_after = next(e for e in feed_after if e["id"] == loot_ev["id"])
    assert loot_ev_after["note"] == "Aktualisierte Notiz: Mit Extra-Ei!"
    assert loot_ev_after["polaroid_url"] == "https://cdn.example.com/ramen-loot-v2.jpg"


@pytest.mark.asyncio
async def test_quest_completion_photo_exif_coordinates(client):
    admin = await _dev_login(client, "geo-admin@example.com", "GeoAdmin")
    create_resp = await client.post(
        "/api/v1/campaigns",
        headers=admin["headers"],
        json={
            "title": "Japan Geo Map Trip",
            "location": "Japan",
            "class_id": "map_ranger",
            "import_package_ids": [],
            "seed_default_loot": False,
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    cid = create_resp.json()["id"]

    await client.post(f"/api/v1/campaigns/{cid}/start", headers=admin["headers"])

    q_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests",
        headers=admin["headers"],
        json={
            "title": "Shibuya Crossing Polaroid",
            "scope": "city",
            "location_ref": "Tokio",
            "base_xp": 150,
            "type_ids": ["explorer"],
        },
    )
    assert q_resp.status_code == 201, q_resp.text
    qid = q_resp.json()["id"]

    # 1. Complete quest with EXIF coordinates
    comp_resp = await client.post(
        f"/api/v1/campaigns/{cid}/quests/{qid}/complete",
        headers=admin["headers"],
        json={
            "note": "Direkt an der Kreuzung!",
            "polaroid_url": "https://cdn.example.com/shibuya.jpg",
            "completed_lat": 35.659482,
            "completed_lng": 139.700559,
        },
    )
    assert comp_resp.status_code == 200, comp_resp.text
    ev = comp_resp.json()["event"]
    assert ev["completed_lat"] == pytest.approx(35.659482)
    assert ev["completed_lng"] == pytest.approx(139.700559)

    # 2. Feed returns coordinates for map rendering
    feed = (await client.get(f"/api/v1/campaigns/{cid}/feed", headers=admin["headers"])).json()
    feed_ev = next(e for e in feed if e["id"] == ev["id"])
    assert feed_ev["completed_lat"] == pytest.approx(35.659482)
    assert feed_ev["completed_lng"] == pytest.approx(139.700559)

    # 3. Updating completion can update coordinates or clear location
    upd_resp = await client.patch(
        f"/api/v1/campaigns/{cid}/quests/{qid}/completion",
        headers=admin["headers"],
        json={"completed_lat": 35.011636, "completed_lng": 135.768029},
    )
    assert upd_resp.status_code == 200, upd_resp.text
    assert upd_resp.json()["event"]["completed_lat"] == pytest.approx(35.011636)
    assert upd_resp.json()["event"]["completed_lng"] == pytest.approx(135.768029)

    clear_resp = await client.patch(
        f"/api/v1/campaigns/{cid}/quests/{qid}/completion",
        headers=admin["headers"],
        json={"clear_location": True},
    )
    assert clear_resp.status_code == 200, clear_resp.text
    assert clear_resp.json()["event"]["completed_lat"] is None
    assert clear_resp.json()["event"]["completed_lng"] is None








