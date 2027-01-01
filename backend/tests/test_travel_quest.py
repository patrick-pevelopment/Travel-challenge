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
