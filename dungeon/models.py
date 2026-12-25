"""Core data models and constants for the D&D Dungeon Generator."""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Any

# Grid tile types
TILE_VOID = 0
TILE_FLOOR = 1
TILE_WALL = 2
TILE_CORRIDOR = 3
TILE_WATER = 4
TILE_PILLAR = 5

WALKABLE_TILES = frozenset({TILE_FLOOR, TILE_CORRIDOR})

SIZE_PRESETS: dict[str, dict[str, Any]] = {
    "small": {
        "id": "small",
        "name": "Small",
        "width": 29,
        "height": 21,
        "min_rooms": 5,
        "max_rooms": 8,
        "description": "Quick encounter, shrine, or outpost (29×21 tiles / 145×105 ft)",
    },
    "medium": {
        "id": "medium",
        "name": "Medium",
        "width": 45,
        "height": 33,
        "min_rooms": 10,
        "max_rooms": 16,
        "description": "Standard session dungeon delve (45×33 tiles / 225×165 ft)",
    },
    "large": {
        "id": "large",
        "name": "Large",
        "width": 65,
        "height": 47,
        "min_rooms": 18,
        "max_rooms": 28,
        "description": "Sprawling multi-session level (65×47 tiles / 325×235 ft)",
    },
}

ARTIFACT_CATALOG: list[dict[str, Any]] = [
    {
        "type": "door",
        "name": "Door",
        "category": "Passage",
        "default_dm_only": False,
        "description": "Wooden or iron-bound dungeon door",
        "shortcut": "1",
    },
    {
        "type": "secret_door",
        "name": "Secret Door",
        "category": "Passage",
        "default_dm_only": True,
        "description": "Concealed rotating wall or hidden portal (hidden in Player View)",
        "shortcut": "2",
    },
    {
        "type": "trapdoor",
        "name": "Trapdoor",
        "category": "Passage",
        "default_dm_only": False,
        "description": "Floor hatch leading to a lower shaft or hidden cellar",
        "shortcut": "3",
    },
    {
        "type": "chest",
        "name": "Chest",
        "category": "Treasure",
        "default_dm_only": False,
        "description": "Iron-banded treasure or supply chest",
        "shortcut": "4",
    },
    {
        "type": "deadly_trap",
        "name": "Deadly Trap",
        "category": "Hazard",
        "default_dm_only": True,
        "description": "Spikes, swinging blades, poison darts, or arcane glyph (hidden in Player View)",
        "shortcut": "5",
    },
    {
        "type": "sarcophagus",
        "name": "Sarcophagus",
        "category": "Crypt",
        "default_dm_only": False,
        "description": "Carved stone burial casket or reliquary",
        "shortcut": "6",
    },
    {
        "type": "table",
        "name": "Table",
        "category": "Furnishing",
        "default_dm_only": False,
        "description": "Heavy timber dining, war, or alchemy table",
        "shortcut": "7",
    },
    {
        "type": "chair",
        "name": "Chair",
        "category": "Furnishing",
        "default_dm_only": False,
        "description": "Wooden chair, stool, or throne",
        "shortcut": "8",
    },
    {
        "type": "bed",
        "name": "Bed",
        "category": "Furnishing",
        "default_dm_only": False,
        "description": "Barracks cot, prison pallet, or chamber bed",
        "shortcut": "9",
    },
    {
        "type": "chains",
        "name": "Chains",
        "category": "Restraint",
        "default_dm_only": False,
        "description": "Iron manacles, wall shackles, or hanging chains",
        "shortcut": "0",
    },
]

ARTIFACT_TYPES: frozenset[str] = frozenset(item["type"] for item in ARTIFACT_CATALOG)
EDGE_PLACEABLE_ARTIFACTS: frozenset[str] = frozenset({"door", "secret_door"})
DOOR_PLACEMENT_MODES: tuple[str, ...] = ("edge", "center")


@dataclass
class Room:
    id: int
    x: int
    y: int
    w: int
    h: int
    shape: str = "rect"  # rect | circle | octagon | organic
    role: str = "chamber"
    name: str = ""
    is_secret: bool = False

    @property
    def cx(self) -> int:
        return self.x + self.w // 2

    @property
    def cy(self) -> int:
        return self.y + self.h // 2

    def contains(self, tx: int, ty: int, pad: int = 0) -> bool:
        return (
            self.x + pad <= tx < self.x + self.w - pad
            and self.y + pad <= ty < self.y + self.h - pad
        )

    def intersects(self, other: Room, margin: int = 1) -> bool:
        return not (
            self.x + self.w + margin <= other.x
            or other.x + other.w + margin <= self.x
            or self.y + self.h + margin <= other.y
            or other.y + other.h + margin <= self.y
        )

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["cx"] = self.cx
        data["cy"] = self.cy
        return data


@dataclass
class Artifact:
    id: str
    type: str
    x: float
    y: float
    rotation: int = 0  # 0, 90, 180, 270
    label: str = ""
    note: str = ""
    dm_only: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class MapLabel:
    id: str
    x: float
    y: float
    text: str
    style: str = "room"  # room | number | note
    font_size: int = 13
    dm_only: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class Dungeon:
    width: int
    height: int
    size: str
    archetype: str
    complexity: int
    seed: int
    tiles: list[list[int]]
    rooms: list[Room] = field(default_factory=list)
    artifacts: list[Artifact] = field(default_factory=list)
    labels: list[MapLabel] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "width": self.width,
            "height": self.height,
            "size": self.size,
            "archetype": self.archetype,
            "complexity": self.complexity,
            "seed": self.seed,
            "tiles": self.tiles,
            "rooms": [r.to_dict() for r in self.rooms],
            "artifacts": [a.to_dict() for a in self.artifacts],
            "labels": [l.to_dict() for l in self.labels],
            "metadata": self.metadata,
        }
