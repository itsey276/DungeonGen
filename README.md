# DungeonGen — Dungeon Forge

A procedural Dungeons & Dragons (D&D) overhead dungeon map generator and interactive browser-based cartography studio built with Python, Flask, and HTML5 Canvas/SVG.

## Features

### Procedural Dungeon Generation
- **3 Map Size Presets (5 ft per tile):**
  - **Small** — `29 × 21` tiles (`145 × 105 ft`, 5–8 rooms)
  - **Medium** — `45 × 33` tiles (`225 × 165 ft`, 10–16 rooms)
  - **Large** — `65 × 47` tiles (`325 × 235 ft`, 18–28 rooms)
- **6 Dungeon Archetypes:**
  - **Classic Dungeon** — Balanced rectangular/octagonal chambers, branching halls, and hidden vaults.
  - **Crypt & Catacombs** — Symmetrical burial nave, tomb wings, sarcophagi, and cursed wards.
  - **Natural Cavern** — Organic cellular-eroded grottos, winding tunnels, and subterranean pools.
  - **Fortress & Keep** — Pillared Great Hall, flanking barracks, dining/war rooms, and escape passages.
  - **Prison & Cellblock** — Central warden rotunda, detention cell blocks, shackles, and oubliettes.
  - **Wizard's Sanctum** — Circular and octagonal arcane chambers, labs, secret vaults, and deadly glyphs.
- **Tunable Complexity (1–5):** Controls room density, extra tactical loop corridors, and secret room frequency.
- **Deterministic Seeds:** Reproduce exact dungeon layouts with numeric or string seeds.
- **Door Placement Modes:** Place doors flush on tile **edges** or in tile **centers**.
- **Auto-Population & Numbering:** Automatically populates thematic furnishings, treasures, traps, and numbered chamber keys.

### Interactive Map Studio
- **10 Placeable Artifacts** (shortcuts `1`–`0`): Door, Secret Door, Trapdoor, Chest, Deadly Trap, Sarcophagus, Table, Chair, Bed, and Chains.
- **Full Editing Tools:** Select/move (`V`), place artifact (`P`), add label (`L`), erase (`E`), pan (`Space` + drag), rotate 90° (`R`), fit to viewport (`F`), and undo/redo (`Ctrl+Z` / `Ctrl+Y`).
- **DM View vs. Player View:** Toggle visibility of secret doors, deadly traps, and DM-only annotations/labels.
- **3 Cartography Styles:** Parchment, Blueprint, and Dark Stone, with toggleable 5-ft grid, map title, and scale bar.
- **Inspector Panel:** Edit artifact orientation, map tags, DM mechanics/notes, and label styles (`room`, `number`, `note`).
- **Export & Save/Load:** Export the current view as high-resolution **PNG** or scalable **SVG**, and save/load editable dungeon **JSON** files.

## Quick Start

### Prerequisites
- Python 3.10+

### Installation & Running
```bash
# Clone the repository
git clone https://github.com/itsey276/DungeonGen.git
cd DungeonGen

# Create and activate a virtual environment
python3 -m venv .venv
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start the Flask development server
python app.py
```

Open [http://127.0.0.1:5000](http://127.0.0.1:5000) in your browser.

Optional environment variables:
- `PORT` — Server port (default: `5000`)
- `FLASK_DEBUG` — Enable debug mode (`1` by default; set to `0` to disable)

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/` | Renders the interactive Dungeon Forge web studio. |
| `GET` | `/api/config` | Returns size presets, archetypes, artifact catalog, and door placement modes. |
| `POST` | `/api/generate` | Generates a dungeon JSON payload. Accepts `size`, `archetype`, `complexity` (1–5), `seed`, `auto_populate`, `auto_label`, and `door_placement` (`edge` \| `center`). |
| `POST` | `/api/validate` | Validates an imported dungeon JSON structure and artifact types. |

Example generation request:
```bash
curl -X POST http://127.0.0.1:5000/api/generate \
  -H "Content-Type: application/json" \
  -d '{
    "size": "medium",
    "archetype": "crypt",
    "complexity": 4,
    "seed": 42,
    "auto_populate": true,
    "auto_label": true,
    "door_placement": "edge"
  }'
```

## Project Structure

```text
.
├── app.py                     # Flask web server & JSON API
├── dungeon/
│   ├── __init__.py            # Package exports
│   ├── archetypes.py          # Archetype profiles, weights, room names & trap notes
│   ├── generator.py           # Multi-stage procedural dungeon generator
│   └── models.py              # Tile constants, presets, artifact catalog & dataclasses
├── templates/
│   └── index.html             # 3-pane studio UI
├── static/
│   ├── css/style.css          # Studio styling
│   └── js/
│       ├── app.js             # Editor state, tools, undo/redo, inspector & I/O
│       ├── icons.js           # Procedural overhead artifact icon drawing
│       ├── renderer.js        # HTML5 Canvas map renderer & themes
│       └── svg_exporter.js    # Client-side SVG map exporter
├── tests/
│   ├── test_api.py            # Flask API endpoint tests
│   ├── test_generator.py      # Procedural generation & connectivity tests
│   └── test_svg_export.py     # SVG exporter tests
├── pytest.ini
└── requirements.txt
```

## Running Tests

```bash
pytest
```
