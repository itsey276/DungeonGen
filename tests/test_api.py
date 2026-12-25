"""Integration tests for the Flask web application and JSON API."""

import pytest

from app import app


@pytest.fixture()
def client():
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


def test_index_renders_studio_page(client):
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert "Dungeon Forge" in html
    assert "dungeon-canvas" in html
    assert "window.DUNGEON_CONFIG" in html


def test_api_config_returns_sizes_archetypes_and_artifacts(client):
    resp = client.get("/api/config")
    assert resp.status_code == 200
    data = resp.get_json()
    assert {s["id"] for s in data["sizes"]} == {"small", "medium", "large"}
    assert len(data["archetypes"]) == 6
    assert len(data["artifacts"]) == 10


def test_api_generate_valid_request(client):
    resp = client.post(
        "/api/generate",
        json={
            "size": "small",
            "archetype": "sanctum",
            "complexity": 4,
            "seed": 98765,
            "auto_populate": True,
            "auto_label": True,
        },
    )
    assert resp.status_code == 200
    payload = resp.get_json()
    assert payload["size"] == "small"
    assert payload["archetype"] == "sanctum"
    assert payload["complexity"] == 4
    assert payload["seed"] == 98765
    assert len(payload["tiles"]) == payload["height"]
    assert len(payload["rooms"]) >= 4


def test_api_generate_rejects_invalid_inputs(client):
    bad_size = client.post("/api/generate", json={"size": "colossal"})
    assert bad_size.status_code == 400

    bad_arch = client.post("/api/generate", json={"archetype": "spaceship"})
    assert bad_arch.status_code == 400

    bad_door = client.post("/api/generate", json={"door_placement": "diagonal"})
    assert bad_door.status_code == 400


def test_api_generate_door_placement_modes(client):
    edge_resp = client.post(
        "/api/generate",
        json={"size": "medium", "archetype": "classic", "complexity": 3, "seed": 42, "door_placement": "edge"},
    )
    assert edge_resp.status_code == 200
    edge_data = edge_resp.get_json()
    assert edge_data["metadata"]["door_placement"] == "edge"
    edge_doors = [a for a in edge_data["artifacts"] if a["type"] == "door"]
    assert edge_doors
    assert all(
        (a["x"] % 1 == 0 and a["y"] % 1 == 0.5) or (a["x"] % 1 == 0.5 and a["y"] % 1 == 0)
        for a in edge_doors
    )

    center_resp = client.post(
        "/api/generate",
        json={"size": "medium", "archetype": "classic", "complexity": 3, "seed": 42, "door_placement": "center"},
    )
    assert center_resp.status_code == 200
    center_data = center_resp.get_json()
    assert center_data["metadata"]["door_placement"] == "center"
    center_doors = [a for a in center_data["artifacts"] if a["type"] == "door"]
    assert center_doors
    assert all(a["x"] % 1 == 0 and a["y"] % 1 == 0 for a in center_doors)


def test_api_validate_roundtrip(client):
    gen = client.post("/api/generate", json={"size": "small", "archetype": "prison", "seed": 42})
    dungeon_json = gen.get_json()

    # Add custom artifacts (including an edge-placed door) and label to simulate user edits
    dungeon_json["artifacts"].append(
        {
            "id": "custom_1",
            "type": "chains",
            "x": 5,
            "y": 5,
            "rotation": 90,
            "label": "Shackles",
            "note": "Rusted iron chains",
            "dm_only": False,
        }
    )
    dungeon_json["artifacts"].append(
        {
            "id": "custom_edge_door",
            "type": "door",
            "x": 5,
            "y": 4.5,
            "rotation": 180,
            "label": "",
            "note": "Heavy oak door",
            "dm_only": False,
        }
    )
    dungeon_json["labels"].append(
        {
            "id": "lbl_custom",
            "x": 10.5,
            "y": 8.0,
            "text": "Warden's Office",
            "style": "room",
            "font_size": 14,
            "dm_only": False,
        }
    )

    val = client.post("/api/validate", json=dungeon_json)
    assert val.status_code == 200
    assert val.get_json()["valid"] is True

    # Invalid artifact type should fail validation
    dungeon_json["artifacts"].append({"id": "bad", "type": "laser_gun", "x": 1, "y": 1})
    bad_val = client.post("/api/validate", json=dungeon_json)
    assert bad_val.status_code == 400
    assert bad_val.get_json()["valid"] is False
