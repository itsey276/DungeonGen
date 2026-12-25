"""Unit tests for the procedural D&D dungeon generator."""

from collections import deque

import pytest

from dungeon import (
    ARCHETYPES,
    ARTIFACT_TYPES,
    SIZE_PRESETS,
    WALKABLE_TILES,
    generate_dungeon,
)


REQUIRED_ARTIFACTS = {
    "door",
    "trapdoor",
    "chest",
    "bed",
    "chair",
    "table",
    "sarcophagus",
    "secret_door",
    "deadly_trap",
    "chains",
}


def _reachable_tiles(tiles: list[list[int]], start: tuple[int, int]) -> set[tuple[int, int]]:
    h = len(tiles)
    w = len(tiles[0])
    visited = {start}
    q = deque([start])
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in visited:
                if tiles[ny][nx] in WALKABLE_TILES:
                    visited.add((nx, ny))
                    q.append((nx, ny))
    return visited


def test_all_ten_required_artifacts_present():
    assert REQUIRED_ARTIFACTS.issubset(ARTIFACT_TYPES)


@pytest.mark.parametrize("size_key", ["small", "medium", "large"])
def test_size_presets_dimensions_and_rooms(size_key: str):
    preset = SIZE_PRESETS[size_key]
    dungeon = generate_dungeon(size=size_key, archetype="classic", complexity=3, seed=42)
    assert dungeon.width == preset["width"]
    assert dungeon.height == preset["height"]
    assert len(dungeon.tiles) == preset["height"]
    assert all(len(row) == preset["width"] for row in dungeon.tiles)
    assert len(dungeon.rooms) >= preset["min_rooms"] - 1


@pytest.mark.parametrize("archetype_id", list(ARCHETYPES.keys()))
@pytest.mark.parametrize("complexity", [1, 3, 5])
def test_all_archetypes_connected_across_complexities(archetype_id: str, complexity: int):
    dungeon = generate_dungeon(
        size="medium",
        archetype=archetype_id,
        complexity=complexity,
        seed=100 + complexity,
    )
    assert len(dungeon.rooms) >= 4
    origin = (dungeon.rooms[0].cx, dungeon.rooms[0].cy)
    reachable = _reachable_tiles(dungeon.tiles, origin)
    for room in dungeon.rooms:
        assert (room.cx, room.cy) in reachable, (
            f"Room {room.id} disconnected in archetype={archetype_id}, complexity={complexity}"
        )

    for art in dungeon.artifacts:
        assert art.type in ARTIFACT_TYPES
        assert 0 <= art.x < dungeon.width
        assert 0 <= art.y < dungeon.height


def test_deterministic_seed_reproducibility():
    d1 = generate_dungeon(size="medium", archetype="crypt", complexity=4, seed=7777)
    d2 = generate_dungeon(size="medium", archetype="crypt", complexity=4, seed=7777)
    assert d1.to_dict() == d2.to_dict()


def test_auto_populate_and_auto_label_toggles():
    empty = generate_dungeon(
        size="small",
        archetype="fortress",
        complexity=2,
        seed=123,
        auto_populate=False,
        auto_label=False,
    )
    assert empty.labels == []
    # Only structural doors/secret_doors may exist when auto_populate=False
    non_door_types = {a.type for a in empty.artifacts if a.type not in ("door", "secret_door")}
    assert non_door_types == set()

    populated = generate_dungeon(
        size="medium",
        archetype="crypt",
        complexity=4,
        seed=123,
        auto_populate=True,
        auto_label=True,
    )
    assert len(populated.labels) == len(populated.rooms)
    assert any(a.type == "sarcophagus" for a in populated.artifacts)


def test_complexity_scales_room_or_artifact_richness():
    simple = generate_dungeon(size="large", archetype="classic", complexity=1, seed=555)
    complex_d = generate_dungeon(size="large", archetype="classic", complexity=5, seed=555)
    assert len(complex_d.rooms) >= len(simple.rooms)
    assert len(complex_d.artifacts) >= len(simple.artifacts)


def _is_half_int(val: float) -> bool:
    return abs((val % 1.0) - 0.5) < 1e-6


def _is_int(val: float) -> bool:
    return abs(val - round(val)) < 1e-6


@pytest.mark.parametrize("archetype_id", ["classic", "crypt", "prison", "sanctum"])
def test_default_door_placement_puts_doors_on_square_edges(archetype_id: str):
    dungeon = generate_dungeon(size="medium", archetype=archetype_id, complexity=4, seed=42)
    assert dungeon.metadata["door_placement"] == "edge"

    doors = [a for a in dungeon.artifacts if a.type == "door"]
    secret_doors = [a for a in dungeon.artifacts if a.type == "secret_door"]
    assert len(doors) > 0, f"Expected doors in archetype={archetype_id}"

    for door in doors + secret_doors:
        is_horiz_edge = _is_int(door.x) and _is_half_int(door.y)
        is_vert_edge = _is_half_int(door.x) and _is_int(door.y)
        assert is_horiz_edge or is_vert_edge, (
            f"Expected {door.type} at ({door.x}, {door.y}) to lie on a square edge"
        )
        if is_horiz_edge:
            assert door.rotation in (0, 180)
            # Both squares sharing this horizontal edge should be walkable
            tx = int(round(door.x))
            y_north = int(door.y - 0.5)
            y_south = int(door.y + 0.5)
            assert dungeon.tiles[y_north][tx] in WALKABLE_TILES
            assert dungeon.tiles[y_south][tx] in WALKABLE_TILES
        else:
            assert door.rotation in (90, 270)
            # Both squares sharing this vertical edge should be walkable
            ty = int(round(door.y))
            x_west = int(door.x - 0.5)
            x_east = int(door.x + 0.5)
            assert dungeon.tiles[ty][x_west] in WALKABLE_TILES
            assert dungeon.tiles[ty][x_east] in WALKABLE_TILES

    # Non-door artifacts remain centered on integer squares
    for art in dungeon.artifacts:
        if art.type not in ("door", "secret_door"):
            assert _is_int(art.x) and _is_int(art.y)


def test_center_door_placement_mode_keeps_doors_in_square_middle():
    dungeon = generate_dungeon(
        size="medium",
        archetype="classic",
        complexity=4,
        seed=42,
        door_placement="center",
    )
    assert dungeon.metadata["door_placement"] == "center"

    doors = [a for a in dungeon.artifacts if a.type in ("door", "secret_door")]
    assert len(doors) > 0
    for door in doors:
        assert _is_int(door.x) and _is_int(door.y)
