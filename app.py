"""Flask web application for the Procedural D&D Dungeon Generator."""

from __future__ import annotations

import os
from typing import Any

from flask import Flask, jsonify, render_template, request

from dungeon import (
    ARCHETYPES,
    ARTIFACT_CATALOG,
    ARTIFACT_TYPES,
    DOOR_PLACEMENT_MODES,
    EDGE_PLACEABLE_ARTIFACTS,
    SIZE_PRESETS,
    generate_dungeon,
)

app = Flask(__name__)


def _config_payload() -> dict[str, Any]:
    return {
        "sizes": list(SIZE_PRESETS.values()),
        "archetypes": [a.to_dict() for a in ARCHETYPES.values()],
        "artifacts": ARTIFACT_CATALOG,
        "door_placements": list(DOOR_PLACEMENT_MODES),
        "edge_placeable_artifacts": sorted(EDGE_PLACEABLE_ARTIFACTS),
    }


@app.route("/")
def index() -> str:
    return render_template("index.html", config=_config_payload())


@app.route("/api/config", methods=["GET"])
def api_config():
    return jsonify(_config_payload())


@app.route("/api/generate", methods=["POST"])
def api_generate():
    data = request.get_json(silent=True) or {}

    size = str(data.get("size", "medium")).lower()
    if size not in SIZE_PRESETS:
        return jsonify({"error": f"Invalid size '{size}'. Choose from small, medium, large."}), 400

    archetype = str(data.get("archetype", "classic")).lower()
    if archetype not in ARCHETYPES:
        return (
            jsonify(
                {
                    "error": f"Invalid archetype '{archetype}'. "
                    f"Valid options: {', '.join(ARCHETYPES.keys())}."
                }
            ),
            400,
        )

    try:
        complexity = int(data.get("complexity", 3))
    except (TypeError, ValueError):
        return jsonify({"error": "Complexity must be an integer between 1 and 5."}), 400
    complexity = max(1, min(5, complexity))

    raw_seed = data.get("seed")
    seed: int | None = None
    if raw_seed is not None and str(raw_seed).strip() != "":
        try:
            seed = int(raw_seed)
        except (TypeError, ValueError):
            # Hash string seeds deterministically into a positive 32-bit int
            seed = abs(hash(str(raw_seed))) % 999_999_999

    auto_populate = bool(data.get("auto_populate", True))
    auto_label = bool(data.get("auto_label", True))

    door_placement = str(data.get("door_placement", "edge")).lower()
    if door_placement not in DOOR_PLACEMENT_MODES:
        return (
            jsonify(
                {
                    "error": f"Invalid door_placement '{door_placement}'. "
                    f"Choose from {', '.join(DOOR_PLACEMENT_MODES)}."
                }
            ),
            400,
        )

    dungeon = generate_dungeon(
        size=size,
        archetype=archetype,
        complexity=complexity,
        seed=seed,
        auto_populate=auto_populate,
        auto_label=auto_label,
        door_placement=door_placement,
    )
    return jsonify(dungeon.to_dict())


@app.route("/api/validate", methods=["POST"])
def api_validate():
    """Validate an imported dungeon JSON structure."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"valid": False, "error": "Payload must be a JSON object."}), 400

    required = ("width", "height", "tiles", "artifacts", "labels")
    missing = [k for k in required if k not in data]
    if missing:
        return jsonify({"valid": False, "error": f"Missing fields: {', '.join(missing)}"}), 400

    tiles = data.get("tiles")
    if (
        not isinstance(tiles, list)
        or len(tiles) != data.get("height")
        or any(not isinstance(row, list) or len(row) != data.get("width") for row in tiles)
    ):
        return jsonify({"valid": False, "error": "Tiles grid does not match width/height."}), 400

    for art in data.get("artifacts", []):
        if not isinstance(art, dict) or art.get("type") not in ARTIFACT_TYPES:
            return (
                jsonify(
                    {
                        "valid": False,
                        "error": f"Unknown artifact type: {art.get('type') if isinstance(art, dict) else art}",
                    }
                ),
                400,
            )

    return jsonify({"valid": True})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "1") == "1"
    app.run(host="127.0.0.1", port=port, debug=debug)
