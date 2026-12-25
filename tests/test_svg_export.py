"""Tests for SVG dungeon map export functionality."""

from __future__ import annotations

import json
import shutil
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

from app import app
from dungeon import ARTIFACT_CATALOG, generate_dungeon
from dungeon.models import TILE_CORRIDOR, TILE_FLOOR, TILE_PILLAR, TILE_VOID, TILE_WALL, TILE_WATER

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SVG_NS = "http://www.w3.org/2000/svg"
NODE_BIN = shutil.which("node")


def _render_svg_via_node(dungeon_dict: dict, options: dict | None = None) -> str:
    """Execute static/js/renderer.js and static/js/svg_exporter.js in Node."""
    if not NODE_BIN:
        pytest.skip("node binary not available for JS SVG exporter tests")

    runner = r"""
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const root = process.argv[1];
const payload = JSON.parse(fs.readFileSync(0, "utf8"));

const sandbox = { Math, Number, String, Array, Set, Map, Object, RegExp, parseFloat, console };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const rendererSrc = fs.readFileSync(path.join(root, "static/js/renderer.js"), "utf8");
const exporterSrc = fs.readFileSync(path.join(root, "static/js/svg_exporter.js"), "utf8");
vm.runInContext(rendererSrc, sandbox, { filename: "renderer.js" });
vm.runInContext(exporterSrc, sandbox, { filename: "svg_exporter.js" });

const svg = sandbox.DungeonSvgExporter.renderDungeonToSVG(payload.dungeon, payload.options || {});
process.stdout.write(svg);
"""
    proc = subprocess.run(
        [NODE_BIN, "-e", runner, str(PROJECT_ROOT)],
        input=json.dumps({"dungeon": dungeon_dict, "options": options or {}}),
        text=True,
        capture_output=True,
        check=True,
    )
    return proc.stdout


def _find_by_id(root: ET.Element, element_id: str) -> ET.Element | None:
    for el in root.iter():
        if el.attrib.get("id") == element_id:
            return el
    return None


@pytest.fixture()
def client():
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


def test_index_includes_svg_export_button_and_script(client):
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert 'id="btn-export-svg"' in html
    assert "Export SVG" in html
    assert "js/svg_exporter.js" in html


def test_svg_export_produces_valid_xml_and_layers():
    dungeon = generate_dungeon(size="small", archetype="classic", complexity=3, seed=12345)
    tile_size = 40
    svg_text = _render_svg_via_node(
        dungeon.to_dict(),
        {"tileSize": tile_size, "theme": "parchment", "showGrid": True, "showScaleBar": True, "dmView": True},
    )

    assert svg_text.startswith('<?xml version="1.0" encoding="UTF-8"?>')
    root = ET.fromstring(svg_text)
    assert root.tag == f"{{{SVG_NS}}}svg"
    expected_w = str(dungeon.width * tile_size)
    expected_h = str(dungeon.height * tile_size)
    assert root.attrib["width"] == expected_w
    assert root.attrib["height"] == expected_h
    assert root.attrib["viewBox"] == f"0 0 {expected_w} {expected_h}"

    # Verify crosshatch vector pattern and core layers exist
    assert _find_by_id(root, "dungeon-crosshatch") is not None
    for layer_id in (
        "layer-background",
        "layer-shadows",
        "layer-walls",
        "layer-floors",
        "layer-grid",
        "layer-wall-edges",
        "layer-artifacts",
        "layer-labels",
        "layer-cartouche",
    ):
        assert _find_by_id(root, layer_id) is not None, f"Missing {layer_id}"


@pytest.mark.parametrize(
    ("theme", "expected_void_bg"),
    [
        ("parchment", "#dfd2b4"),
        ("blueprint", "#2b6aa0"),
        ("dark", "#12151e"),
    ],
)
def test_svg_export_supports_all_themes(theme, expected_void_bg):
    dungeon = generate_dungeon(size="small", archetype="crypt", complexity=2, seed=77)
    svg_text = _render_svg_via_node(dungeon.to_dict(), {"theme": theme})
    root = ET.fromstring(svg_text)
    pattern = _find_by_id(root, "dungeon-crosshatch")
    assert pattern is not None
    bg_rect = pattern.find(f"{{{SVG_NS}}}rect")
    assert bg_rect is not None
    assert bg_rect.attrib["fill"] == expected_void_bg


def test_svg_export_renders_all_artifacts_water_pillars_and_xml_escaping():
    # Build a synthetic dungeon exercising every tile type, all 10 artifacts + unknown fallback,
    # secret rooms, all label styles, and XML special characters.
    tiles = [
        [TILE_VOID, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_VOID],
        [TILE_WALL, TILE_FLOOR, TILE_FLOOR, TILE_PILLAR, TILE_WATER, TILE_FLOOR, TILE_WALL],
        [TILE_WALL, TILE_FLOOR, TILE_CORRIDOR, TILE_FLOOR, TILE_FLOOR, TILE_FLOOR, TILE_WALL],
        [TILE_VOID, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_VOID],
    ]
    artifacts = []
    for idx, entry in enumerate(ARTIFACT_CATALOG):
        artifacts.append(
            {
                "id": f"art_{idx}",
                "type": entry["type"],
                "x": 1 + (idx % 5),
                "y": 1 + (idx // 5) % 2,
                "rotation": (idx * 90) % 360,
                "label": f"Tag <{idx}> & \"quote\"" if idx == 0 else "",
                "note": "DC 15 Dex save <lethal>" if idx == 0 else "",
                "dm_only": bool(entry["default_dm_only"]),
            }
        )
    artifacts.append(
        {
            "id": "art_fallback",
            "type": "custom_unknown",
            "x": 2,
            "y": 2,
            "rotation": 0,
            "label": "",
            "note": "",
            "dm_only": False,
        }
    )

    dungeon_dict = {
        "width": 7,
        "height": 4,
        "size": "small",
        "archetype": "classic",
        "complexity": 3,
        "seed": 999,
        "tiles": tiles,
        "rooms": [
            {"id": 1, "x": 1, "y": 1, "w": 2, "h": 2, "is_secret": True, "name": "Vault"},
        ],
        "artifacts": artifacts,
        "labels": [
            {"id": "l1", "x": 2.5, "y": 1.5, "text": "Hall of <Dragons> & 'Kings'", "style": "room", "font_size": 14, "dm_only": False},
            {"id": "l2", "x": 1.5, "y": 1.5, "text": "1", "style": "number", "font_size": 12, "dm_only": False},
            {"id": "l3", "x": 3.5, "y": 2.5, "text": "Secret Lever (DC 14)", "style": "note", "font_size": 11, "dm_only": True},
        ],
        "metadata": {"archetype_name": "Test & Vault", "size_name": "Small"},
    }

    # DM view includes all 11 artifacts, secret room layer, and DM-only label
    dm_svg = _render_svg_via_node(dungeon_dict, {"dmView": True, "showGrid": True, "showScaleBar": True})
    dm_root = ET.fromstring(dm_svg)
    assert _find_by_id(dm_root, "layer-pillars") is not None
    assert _find_by_id(dm_root, "layer-secret-rooms") is not None

    dm_art_layer = _find_by_id(dm_root, "layer-artifacts")
    assert dm_art_layer is not None
    rendered_types = {child.attrib.get("data-artifact-type") for child in dm_art_layer}
    for entry in ARTIFACT_CATALOG:
        assert entry["type"] in rendered_types
    assert "custom_unknown" in rendered_types

    assert "Hall of &lt;Dragons&gt; &amp; &apos;Kings&apos;" in dm_svg
    assert "Secret Lever (DC 14)" in dm_svg
    assert "DM Map" in dm_svg

    # Player view hides dm_only artifacts, dm_only labels, and secret room tint
    player_svg = _render_svg_via_node(
        dungeon_dict, {"dmView": False, "showGrid": False, "showScaleBar": True}
    )
    player_root = ET.fromstring(player_svg)
    assert _find_by_id(player_root, "layer-grid") is None
    assert _find_by_id(player_root, "layer-secret-rooms") is None
    assert "Secret Lever (DC 14)" not in player_svg
    assert "Player Map" in player_svg

    player_art_layer = _find_by_id(player_root, "layer-artifacts")
    assert player_art_layer is not None
    player_types = {child.attrib.get("data-artifact-type") for child in player_art_layer}
    assert "secret_door" not in player_types
    assert "deadly_trap" not in player_types
    assert "door" in player_types
    assert "chest" in player_types

    # Hiding scale bar omits cartouche
    no_bar_svg = _render_svg_via_node(dungeon_dict, {"showScaleBar": False})
    no_bar_root = ET.fromstring(no_bar_svg)
    assert _find_by_id(no_bar_root, "layer-cartouche") is None


def test_svg_export_positions_edge_doors_on_exact_grid_edges():
    tiles = [
        [TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL],
        [TILE_WALL, TILE_FLOOR, TILE_FLOOR, TILE_CORRIDOR, TILE_WALL],
        [TILE_WALL, TILE_WALL, TILE_CORRIDOR, TILE_WALL, TILE_WALL],
        [TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL],
    ]
    dungeon_dict = {
        "width": 5,
        "height": 4,
        "size": "small",
        "archetype": "classic",
        "complexity": 2,
        "seed": 11,
        "tiles": tiles,
        "rooms": [],
        "artifacts": [
            # Horizontal edge between (2, 1) and (2, 2) -> world (2.5, 2.0) -> px (100, 80) at tileSize=40
            {"id": "d_horiz", "type": "door", "x": 2, "y": 1.5, "rotation": 180, "label": "", "note": "", "dm_only": False},
            # Vertical edge between (2, 1) and (3, 1) -> world (3.0, 1.5) -> px (120, 60) at tileSize=40
            {"id": "d_vert", "type": "secret_door", "x": 2.5, "y": 1, "rotation": 90, "label": "", "note": "", "dm_only": True},
        ],
        "labels": [],
        "metadata": {"archetype_name": "Classic", "size_name": "Small"},
    }

    svg_text = _render_svg_via_node(dungeon_dict, {"tileSize": 40, "dmView": True})
    root = ET.fromstring(svg_text)
    art_layer = _find_by_id(root, "layer-artifacts")
    assert art_layer is not None

    transforms_by_id = {}
    for child in art_layer:
        art_id = child.attrib.get("data-artifact-id")
        inner_g = child.find(f"{{{SVG_NS}}}g")
        assert inner_g is not None
        transforms_by_id[art_id] = inner_g.attrib.get("transform")

    assert transforms_by_id["d_horiz"] == "translate(100,80) rotate(180)"
    assert transforms_by_id["d_vert"] == "translate(120,60) rotate(90)"
