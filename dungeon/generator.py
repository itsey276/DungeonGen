"""Procedural D&D dungeon generator with archetype base layouts and enhancement passes."""

from __future__ import annotations

import math
import random
from collections import deque
from typing import Any

from .archetypes import ArchetypeProfile, get_archetype
from .models import (
    DOOR_PLACEMENT_MODES,
    SIZE_PRESETS,
    TILE_CORRIDOR,
    TILE_FLOOR,
    TILE_PILLAR,
    TILE_VOID,
    TILE_WALL,
    TILE_WATER,
    WALKABLE_TILES,
    Artifact,
    Dungeon,
    MapLabel,
    Room,
)


class _IdCounter:
    def __init__(self, prefix: str) -> None:
        self.prefix = prefix
        self.count = 0

    def next(self) -> str:
        self.count += 1
        return f"{self.prefix}_{self.count}"


def generate_dungeon(
    size: str = "medium",
    archetype: str = "classic",
    complexity: int = 3,
    seed: int | None = None,
    auto_populate: bool = True,
    auto_label: bool = True,
    door_placement: str = "edge",
) -> Dungeon:
    """Generate a complete procedural D&D dungeon."""
    size_key = size if size in SIZE_PRESETS else "medium"
    preset = SIZE_PRESETS[size_key]
    profile = get_archetype(archetype)
    complexity = max(1, min(5, int(complexity)))
    door_mode = door_placement if door_placement in DOOR_PLACEMENT_MODES else "edge"

    if seed is None:
        seed = random.SystemRandom().randint(1, 999_999_999)
    else:
        seed = int(seed)

    rng = random.Random(seed)
    width: int = preset["width"]
    height: int = preset["height"]
    tiles = [[TILE_VOID for _ in range(width)] for _ in range(height)]

    # Target room count driven by size preset and complexity (1..5)
    min_r = preset["min_rooms"]
    max_r = preset["max_rooms"]
    t = (complexity - 1) / 4.0
    target_rooms = int(round(min_r + (max_r - min_r) * t)) + rng.randint(-1, 1)
    target_rooms = max(min_r, min(max_r + 2, target_rooms))

    rooms: list[Room] = []
    # Stage 1: Archetype signature base layout
    _build_archetype_base(rooms, width, height, profile, complexity, rng)

    # Stage 2: Procedural expansion rooms
    _expand_rooms(rooms, target_rooms, width, height, profile, complexity, rng)

    # Mark 1-2 peripheral rooms as secret chambers depending on complexity & archetype
    _designate_secret_rooms(rooms, profile, complexity, rng)

    # Stage 3: Carve rooms into grid
    room_floor_sets: dict[int, set[tuple[int, int]]] = {}
    for room in rooms:
        floor_cells = _carve_room(tiles, room, profile, rng)
        room_floor_sets[room.id] = floor_cells

    # Stage 4: Connect rooms with MST + complexity-scaled loops & secret passages
    # Each entry: (corridor_x, corridor_y, edge_x, edge_y, rotation)
    secret_thresholds: list[tuple[int, int, float, float, int]] = []
    _connect_rooms(tiles, rooms, room_floor_sets, profile, complexity, rng, secret_thresholds)

    # Ensure every normal room is walkable from room 0
    _ensure_connectivity(tiles, rooms, rng)

    # Stage 5: Add architectural features (pillars, subterranean water, walls)
    _add_pillars(tiles, rooms, profile, rng)
    _add_water_pools(tiles, rooms, profile, rng)
    _build_walls(tiles)

    # Re-verify connectivity after water/pillars (never allow a disconnected room)
    _ensure_connectivity(tiles, rooms, rng)
    _build_walls(tiles)

    # Stage 6: Place Doors & Secret Doors
    artifact_ids = _IdCounter("art")
    label_ids = _IdCounter("lbl")
    artifacts: list[Artifact] = []
    occupied: set[tuple[int, int]] = set()
    occupied_edges: set[tuple[float, float]] = set()

    _place_secret_doors(
        tiles,
        secret_thresholds,
        artifacts,
        occupied,
        occupied_edges,
        artifact_ids,
        rng,
        door_placement=door_mode,
    )
    _place_doors(
        tiles,
        rooms,
        room_floor_sets,
        profile,
        artifacts,
        occupied,
        occupied_edges,
        artifact_ids,
        rng,
        door_placement=door_mode,
    )

    # Stage 7: Assign names & thematic auto-population
    _assign_room_names(rooms, profile, rng)

    if auto_populate:
        _populate_artifacts(
            tiles,
            rooms,
            room_floor_sets,
            profile,
            complexity,
            artifacts,
            occupied,
            artifact_ids,
            rng,
        )

    # Stage 8: Room labels (area numbers)
    labels: list[MapLabel] = []
    if auto_label:
        _generate_room_labels(tiles, rooms, room_floor_sets, labels, label_ids)

    metadata: dict[str, Any] = {
        "size_name": preset["name"],
        "archetype_name": profile.name,
        "archetype_tagline": profile.tagline,
        "room_count": len(rooms),
        "secret_room_count": sum(1 for r in rooms if r.is_secret),
        "artifact_count": len(artifacts),
        "scale_ft_per_tile": 5,
        "door_placement": door_mode,
    }

    return Dungeon(
        width=width,
        height=height,
        size=size_key,
        archetype=profile.id,
        complexity=complexity,
        seed=seed,
        tiles=tiles,
        rooms=rooms,
        artifacts=artifacts,
        labels=labels,
        metadata=metadata,
    )


# ---------------------------------------------------------------------------
# Stage 1: Archetype Base Templates
# ---------------------------------------------------------------------------


def _try_add_room(
    rooms: list[Room],
    x: int,
    y: int,
    w: int,
    h: int,
    width: int,
    height: int,
    shape: str = "rect",
    role: str = "chamber",
    margin: int = 2,
) -> Room | None:
    if x < 2 or y < 2 or x + w > width - 2 or y + h > height - 2:
        return None
    if w < 3 or h < 3:
        return None
    cand = Room(id=len(rooms) + 1, x=x, y=y, w=w, h=h, shape=shape, role=role)
    for existing in rooms:
        if cand.intersects(existing, margin=margin):
            return None
    rooms.append(cand)
    return cand


def _build_archetype_base(
    rooms: list[Room],
    width: int,
    height: int,
    profile: ArchetypeProfile,
    complexity: int,
    rng: random.Random,
) -> None:
    mid_x = width // 2
    mid_y = height // 2

    if profile.id == "crypt":
        # Central symmetrical burial nave + flanking tomb alcoves
        nave_w = min(9, max(5, width // 5))
        nave_h = min(11, max(7, height // 3))
        _try_add_room(
            rooms,
            mid_x - nave_w // 2,
            mid_y - nave_h // 2,
            nave_w,
            nave_h,
            width,
            height,
            shape="octagon",
            role="crypt_nave",
        )
        # Entry antechamber at south end
        ant_w, ant_h = 5, 4
        _try_add_room(
            rooms,
            mid_x - ant_w // 2,
            min(height - ant_h - 3, mid_y + nave_h // 2 + 3),
            ant_w,
            ant_h,
            width,
            height,
            shape="rect",
            role="entry",
        )
        # Symmetrical flanking burial chambers
        offset_x = nave_w // 2 + 4
        flank_w, flank_h = 5, 5
        _try_add_room(
            rooms,
            mid_x - offset_x - flank_w,
            mid_y - flank_h // 2,
            flank_w,
            flank_h,
            width,
            height,
            shape="rect",
            role="tomb",
        )
        _try_add_room(
            rooms,
            mid_x + offset_x,
            mid_y - flank_h // 2,
            flank_w,
            flank_h,
            width,
            height,
            shape="rect",
            role="tomb",
        )

    elif profile.id == "fortress":
        # Pillared Great Hall in center + Gatehouse + flanking barracks
        hall_w = min(11, max(7, width // 4))
        hall_h = min(9, max(6, height // 4))
        _try_add_room(
            rooms,
            mid_x - hall_w // 2,
            mid_y - hall_h // 2,
            hall_w,
            hall_h,
            width,
            height,
            shape="rect",
            role="great_hall",
        )
        # Gatehouse south
        gate_w, gate_h = 6, 4
        _try_add_room(
            rooms,
            mid_x - gate_w // 2,
            height - gate_h - 3,
            gate_w,
            gate_h,
            width,
            height,
            shape="rect",
            role="entry",
        )
        # Barracks left & dining/war room right
        wing_w, wing_h = 6, 5
        _try_add_room(
            rooms,
            max(3, mid_x - hall_w // 2 - wing_w - 3),
            mid_y - wing_h // 2,
            wing_w,
            wing_h,
            width,
            height,
            shape="rect",
            role="barracks",
        )
        _try_add_room(
            rooms,
            min(width - wing_w - 3, mid_x + hall_w // 2 + 3),
            mid_y - wing_h // 2,
            wing_w,
            wing_h,
            width,
            height,
            shape="rect",
            role="dining",
        )

    elif profile.id == "prison":
        # Central Warden's Rotunda + symmetrical rows of cells
        hub_w, hub_h = 7, 7
        _try_add_room(
            rooms,
            mid_x - hub_w // 2,
            mid_y - hub_h // 2,
            hub_w,
            hub_h,
            width,
            height,
            shape="octagon",
            role="warden_hub",
        )
        # Build symmetrical detention cells on west and east wings
        cell_w, cell_h = 3, 3
        rows_per_side = 2 if width < 40 else 3
        for side in (-1, 1):
            base_x = mid_x + side * (hub_w // 2 + 4) - (cell_w if side < 0 else 0)
            for idx in range(rows_per_side):
                cy = mid_y - ((rows_per_side - 1) * 5) // 2 + idx * 5 - cell_h // 2
                _try_add_room(
                    rooms,
                    base_x,
                    cy,
                    cell_w,
                    cell_h,
                    width,
                    height,
                    shape="rect",
                    role="cell",
                    margin=1,
                )

    elif profile.id == "sanctum":
        # Large circular central Summoning Rotunda + orbiting study/lab chambers
        rot_d = min(11, max(7, min(width, height) // 3))
        _try_add_room(
            rooms,
            mid_x - rot_d // 2,
            mid_y - rot_d // 2,
            rot_d,
            rot_d,
            width,
            height,
            shape="circle",
            role="sanctum_core",
        )
        orbit_r = rot_d // 2 + 5
        angles = [0, math.pi / 2, math.pi, 3 * math.pi / 2]
        if complexity >= 4 and width >= 45:
            angles = [i * (math.pi / 3) for i in range(6)]
        for i, ang in enumerate(angles):
            rw = rng.randint(5, 7)
            rh = rw if rng.random() < 0.7 else rng.randint(5, 7)
            rx = int(round(mid_x + math.cos(ang) * (orbit_r + rw / 2) - rw / 2))
            ry = int(round(mid_y + math.sin(ang) * (orbit_r * 0.8 + rh / 2) - rh / 2))
            shape = "circle" if i % 2 == 0 else "octagon"
            role = "study" if i % 2 == 0 else "vault"
            _try_add_room(rooms, rx, ry, rw, rh, width, height, shape=shape, role=role)

    elif profile.id == "cavern":
        # Large organic central grotto + 2 flanking caves
        gw = rng.randint(7, min(11, width // 3))
        gh = rng.randint(6, min(9, height // 3))
        _try_add_room(
            rooms,
            mid_x - gw // 2 + rng.randint(-2, 2),
            mid_y - gh // 2 + rng.randint(-2, 2),
            gw,
            gh,
            width,
            height,
            shape="organic",
            role="grotto",
        )
        # Cave mouth near bottom edge
        mw, mh = 5, 5
        _try_add_room(
            rooms,
            rng.randint(4, max(5, width - mw - 4)),
            height - mh - 3,
            mw,
            mh,
            width,
            height,
            shape="organic",
            role="entry",
        )

    else:
        # Classic Dungeon: Entry hall + central chamber
        ew, eh = 5, 4
        _try_add_room(
            rooms,
            mid_x - ew // 2 + rng.randint(-4, 4),
            height - eh - 3,
            ew,
            eh,
            width,
            height,
            shape="rect",
            role="entry",
        )
        cw, ch = rng.randint(6, 8), rng.randint(5, 7)
        _try_add_room(
            rooms,
            mid_x - cw // 2 + rng.randint(-3, 3),
            mid_y - ch // 2 + rng.randint(-2, 2),
            cw,
            ch,
            width,
            height,
            shape="rect",
            role="chamber",
        )


# ---------------------------------------------------------------------------
# Stage 2: Procedural Expansion
# ---------------------------------------------------------------------------


def _expand_rooms(
    rooms: list[Room],
    target_rooms: int,
    width: int,
    height: int,
    profile: ArchetypeProfile,
    complexity: int,
    rng: random.Random,
) -> None:
    attempts = target_rooms * 45
    role_pool = _role_pool_for_archetype(profile.id)

    for _ in range(attempts):
        if len(rooms) >= target_rooms:
            break

        w = rng.randint(profile.min_room_dim, profile.max_room_dim)
        h = rng.randint(profile.min_room_dim, profile.max_room_dim)

        # Keep circular/octagonal rooms reasonably balanced in aspect ratio
        shape = rng.choice(profile.room_shapes)
        if shape in ("circle", "octagon"):
            side = rng.randint(max(5, profile.min_room_dim), min(9, profile.max_room_dim))
            w = side
            h = side + rng.choice([-1, 0, 0, 1])
            h = max(5, min(profile.max_room_dim, h))

        x = rng.randint(2, max(2, width - w - 3))
        y = rng.randint(2, max(2, height - h - 3))
        role = rng.choice(role_pool)
        margin = 1 if profile.id == "prison" and role == "cell" else 2

        added = _try_add_room(rooms, x, y, w, h, width, height, shape=shape, role=role, margin=margin)
        if added is None:
            continue

        # Symmetrical mirroring pass for crypt / fortress / prison at moderate rate
        if (
            len(rooms) < target_rooms
            and profile.id in ("crypt", "fortress")
            and rng.random() < (0.55 if profile.id == "crypt" else 0.30)
        ):
            mx = width - (x + w)
            _try_add_room(rooms, mx, y, w, h, width, height, shape=shape, role=role, margin=margin)


def _role_pool_for_archetype(archetype_id: str) -> tuple[str, ...]:
    pools: dict[str, tuple[str, ...]] = {
        "classic": ("chamber", "barracks", "dining", "storage", "vault", "guardroom"),
        "crypt": ("tomb", "tomb", "ossuary", "chapel", "vault"),
        "cavern": ("grotto", "grotto", "den", "cache", "pool"),
        "fortress": ("barracks", "dining", "guardroom", "storage", "war_room", "vault"),
        "prison": ("cell", "cell", "guardroom", "interrogation", "storage"),
        "sanctum": ("study", "lab", "vault", "library", "quarters"),
    }
    return pools.get(archetype_id, pools["classic"])


def _designate_secret_rooms(
    rooms: list[Room],
    profile: ArchetypeProfile,
    complexity: int,
    rng: random.Random,
) -> None:
    if len(rooms) < 5 or complexity == 1 and rng.random() > profile.secret_chance * 0.5:
        return

    # Candidate secret rooms are smaller, non-entry, non-core rooms
    candidates = [
        r
        for r in rooms[1:]
        if r.role not in ("entry", "great_hall", "warden_hub", "crypt_nave", "sanctum_core")
        and r.w * r.h <= 42
    ]
    if not candidates:
        return

    max_secrets = 1 if len(rooms) < 12 else (2 if complexity >= 3 else 1)
    if complexity >= 5 and len(rooms) >= 18:
        max_secrets = 3

    rng.shuffle(candidates)
    chosen = 0
    for room in candidates:
        if chosen >= max_secrets:
            break
        chance = min(0.95, profile.secret_chance + (complexity - 2) * 0.12)
        if rng.random() < chance or (chosen == 0 and complexity >= 3):
            room.is_secret = True
            room.role = "secret_vault"
            chosen += 1


# ---------------------------------------------------------------------------
# Stage 3: Carving Room Shapes
# ---------------------------------------------------------------------------


def _carve_room(
    tiles: list[list[int]],
    room: Room,
    profile: ArchetypeProfile,
    rng: random.Random,
) -> set[tuple[int, int]]:
    cells: set[tuple[int, int]] = set()
    cx = room.x + (room.w - 1) / 2.0
    cy = room.y + (room.h - 1) / 2.0
    rx = max(1.0, room.w / 2.0)
    ry = max(1.0, room.h / 2.0)

    if room.shape == "circle":
        for y in range(room.y, room.y + room.h):
            for x in range(room.x, room.x + room.w):
                dx = (x - cx) / (rx - 0.15)
                dy = (y - cy) / (ry - 0.15)
                if dx * dx + dy * dy <= 1.05:
                    cells.add((x, y))

    elif room.shape == "octagon":
        bevel = 1 if min(room.w, room.h) <= 6 else 2
        for y in range(room.y, room.y + room.h):
            for x in range(room.x, room.x + room.w):
                lx = x - room.x
                ly = y - room.y
                rx_d = (room.w - 1) - lx
                ry_d = (room.h - 1) - ly
                if (
                    lx + ly < bevel
                    or rx_d + ly < bevel
                    or lx + ry_d < bevel
                    or rx_d + ry_d < bevel
                ):
                    continue
                cells.add((x, y))

    elif room.shape == "organic":
        # Perturbed ellipse + cellular smoothing for organic cave look
        raw: set[tuple[int, int]] = set()
        phase = rng.uniform(0, math.tau)
        for y in range(room.y, room.y + room.h):
            for x in range(room.x, room.x + room.w):
                dx = (x - cx) / max(1.0, rx)
                dy = (y - cy) / max(1.0, ry)
                ang = math.atan2(dy, dx)
                wobble = 0.18 * math.sin(3 * ang + phase) + 0.12 * math.cos(5 * ang - phase)
                dist = math.hypot(dx, dy)
                if dist <= 0.92 + wobble + rng.uniform(-0.08, 0.08):
                    raw.add((x, y))
        # Always include central 3x3 core so room center is guaranteed carved
        for y in range(max(room.y, room.cy - 1), min(room.y + room.h, room.cy + 2)):
            for x in range(max(room.x, room.cx - 1), min(room.x + room.w, room.cx + 2)):
                raw.add((x, y))
        # One cellular smoothing pass
        for y in range(room.y, room.y + room.h):
            for x in range(room.x, room.x + room.w):
                neighbors = sum(
                    1
                    for ny in range(y - 1, y + 2)
                    for nx in range(x - 1, x + 2)
                    if (nx, ny) in raw
                )
                if neighbors >= 5 or (abs(x - room.cx) <= 1 and abs(y - room.cy) <= 1):
                    cells.add((x, y))
    else:
        for y in range(room.y, room.y + room.h):
            for x in range(room.x, room.x + room.w):
                cells.add((x, y))

    # Guarantee center is included
    cells.add((room.cx, room.cy))
    for x, y in cells:
        tiles[y][x] = TILE_FLOOR
    return cells


# ---------------------------------------------------------------------------
# Stage 4: Corridors, Loops & Secret Passages
# ---------------------------------------------------------------------------


def _connect_rooms(
    tiles: list[list[int]],
    rooms: list[Room],
    room_floor_sets: dict[int, set[tuple[int, int]]],
    profile: ArchetypeProfile,
    complexity: int,
    rng: random.Random,
    secret_thresholds: list[tuple[int, int, float, float, int]],
) -> None:
    normal_rooms = [r for r in rooms if not r.is_secret]
    secret_rooms = [r for r in rooms if r.is_secret]
    if not normal_rooms:
        return

    # Prim's MST over normal rooms
    connected: list[Room] = [normal_rooms[0]]
    remaining: list[Room] = normal_rooms[1:]
    edges: set[tuple[int, int]] = set()

    while remaining:
        best_pair: tuple[Room, Room] | None = None
        best_dist = 10**9
        for r_a in connected:
            for r_b in remaining:
                d = abs(r_a.cx - r_b.cx) + abs(r_a.cy - r_b.cy)
                if d < best_dist:
                    best_dist = d
                    best_pair = (r_a, r_b)
        assert best_pair is not None
        a, b = best_pair
        _carve_corridor(tiles, (a.cx, a.cy), (b.cx, b.cy), profile, rng)
        edges.add((min(a.id, b.id), max(a.id, b.id)))
        connected.append(b)
        remaining.remove(b)

    # Complexity-scaled extra loop corridors for tactical flanking & exploration
    loop_ratio = profile.loop_factor * (0.25 + 0.35 * complexity)
    desired_loops = int(round(len(normal_rooms) * loop_ratio))
    if complexity == 1:
        desired_loops = min(desired_loops, 1)

    candidate_pairs: list[tuple[int, Room, Room]] = []
    for i in range(len(normal_rooms)):
        for j in range(i + 1, len(normal_rooms)):
            a, b = normal_rooms[i], normal_rooms[j]
            key = (min(a.id, b.id), max(a.id, b.id))
            if key in edges:
                continue
            d = abs(a.cx - b.cx) + abs(a.cy - b.cy)
            candidate_pairs.append((d, a, b))

    candidate_pairs.sort(key=lambda item: item[0])
    # Pick from the nearest third of candidate pairs for natural dungeon loops
    pool_limit = max(desired_loops * 2, len(candidate_pairs) // 3)
    shortlist = candidate_pairs[:pool_limit]
    rng.shuffle(shortlist)

    for _, a, b in shortlist[:desired_loops]:
        _carve_corridor(tiles, (a.cx, a.cy), (b.cx, b.cy), profile, rng)
        edges.add((min(a.id, b.id), max(a.id, b.id)))

    # Connect each secret room via a 1-tile concealed passage + record secret door spot
    for s_room in secret_rooms:
        nearest = min(
            normal_rooms,
            key=lambda r: abs(r.cx - s_room.cx) + abs(r.cy - s_room.cy),
        )
        path = _carve_secret_corridor(tiles, (nearest.cx, nearest.cy), (s_room.cx, s_room.cy), rng)
        # Find the first corridor tile outside the normal room to place the Secret Door
        nearest_cells = room_floor_sets[nearest.id]
        placed = False
        for idx, (px, py) in enumerate(path):
            if (px, py) not in nearest_cells and idx > 0:
                prev_x, prev_y = path[idx - 1]
                rot = 0 if prev_x == px else 90
                edge_x = (prev_x + px) / 2.0
                edge_y = (prev_y + py) / 2.0
                secret_thresholds.append((px, py, edge_x, edge_y, rot))
                placed = True
                break
        if not placed and path:
            mid = len(path) // 2
            mx, my = path[mid]
            if mid > 0:
                prev_x, prev_y = path[mid - 1]
                rot = 0 if prev_x == mx else 90
                edge_x = (prev_x + mx) / 2.0
                edge_y = (prev_y + my) / 2.0
            else:
                rot = 0
                edge_x, edge_y = float(mx), float(my)
            secret_thresholds.append((mx, my, edge_x, edge_y, rot))


def _carve_corridor(
    tiles: list[list[int]],
    start: tuple[int, int],
    end: tuple[int, int],
    profile: ArchetypeProfile,
    rng: random.Random,
) -> list[tuple[int, int]]:
    height = len(tiles)
    width = len(tiles[0])
    x, y = start
    tx, ty = end
    path: list[tuple[int, int]] = [(x, y)]

    # Decide L-bend order or meandering walk
    horiz_first = rng.random() < 0.5
    if profile.windiness >= 0.5:
        # Organic guided drunk-walk for caverns
        max_steps = (abs(tx - x) + abs(ty - y)) * 4 + 20
        steps = 0
        while (x, y) != (tx, ty) and steps < max_steps:
            steps += 1
            dx = tx - x
            dy = ty - y
            if rng.random() < 0.72:
                # Step toward target
                if abs(dx) > abs(dy) or (abs(dx) == abs(dy) and rng.random() < 0.5):
                    x += 1 if dx > 0 else -1
                else:
                    y += 1 if dy > 0 else -1
            else:
                # Slight organic wander within safe bounds
                vx, vy = rng.choice([(1, 0), (-1, 0), (0, 1), (0, -1)])
                nx, ny = x + vx, y + vy
                if 2 <= nx < width - 2 and 2 <= ny < height - 2:
                    x, y = nx, ny
            path.append((x, y))
    else:
        # Crisp L-shaped or Z-shaped dungeon hallway
        mid_x = (x + tx) // 2 if rng.random() < profile.windiness else tx
        if horiz_first:
            while x != mid_x:
                x += 1 if mid_x > x else -1
                path.append((x, y))
            while y != ty:
                y += 1 if ty > y else -1
                path.append((x, y))
            while x != tx:
                x += 1 if tx > x else -1
                path.append((x, y))
        else:
            mid_y = (y + ty) // 2 if rng.random() < profile.windiness else ty
            while y != mid_y:
                y += 1 if mid_y > y else -1
                path.append((x, y))
            while x != tx:
                x += 1 if tx > x else -1
                path.append((x, y))
            while y != ty:
                y += 1 if ty > y else -1
                path.append((x, y))

    for px, py in path:
        if tiles[py][px] == TILE_VOID:
            tiles[py][px] = TILE_CORRIDOR
        if profile.corridor_width >= 2:
            # Widen carefully inside margins
            if px + 1 < width - 2 and tiles[py][px + 1] == TILE_VOID:
                if profile.id != "cavern" or rng.random() < 0.65:
                    tiles[py][px + 1] = TILE_CORRIDOR
            elif py + 1 < height - 2 and tiles[py + 1][px] == TILE_VOID:
                if profile.id != "cavern" or rng.random() < 0.65:
                    tiles[py + 1][px] = TILE_CORRIDOR
    return path


def _carve_secret_corridor(
    tiles: list[list[int]],
    start: tuple[int, int],
    end: tuple[int, int],
    rng: random.Random,
) -> list[tuple[int, int]]:
    x, y = start
    tx, ty = end
    path: list[tuple[int, int]] = [(x, y)]
    horiz_first = rng.random() < 0.5
    if horiz_first:
        while x != tx:
            x += 1 if tx > x else -1
            path.append((x, y))
        while y != ty:
            y += 1 if ty > y else -1
            path.append((x, y))
    else:
        while y != ty:
            y += 1 if ty > y else -1
            path.append((x, y))
        while x != tx:
            x += 1 if tx > x else -1
            path.append((x, y))

    for px, py in path:
        if tiles[py][px] == TILE_VOID:
            tiles[py][px] = TILE_CORRIDOR
    return path


def _ensure_connectivity(
    tiles: list[list[int]],
    rooms: list[Room],
    rng: random.Random,
) -> None:
    if not rooms:
        return
    height = len(tiles)
    width = len(tiles[0])

    # Ensure every room center is walkable
    for r in rooms:
        if tiles[r.cy][r.cx] not in WALKABLE_TILES:
            tiles[r.cy][r.cx] = TILE_FLOOR

    def bfs_reachable(start: tuple[int, int]) -> set[tuple[int, int]]:
        visited: set[tuple[int, int]] = {start}
        q: deque[tuple[int, int]] = deque([start])
        while q:
            cx, cy = q.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if (
                    0 <= nx < width
                    and 0 <= ny < height
                    and (nx, ny) not in visited
                    and tiles[ny][nx] in WALKABLE_TILES
                ):
                    visited.add((nx, ny))
                    q.append((nx, ny))
        return visited

    origin = (rooms[0].cx, rooms[0].cy)
    reachable = bfs_reachable(origin)

    for room in rooms[1:]:
        if (room.cx, room.cy) not in reachable:
            # Rescue straight corridor to room[0]
            _carve_secret_corridor(tiles, origin, (room.cx, room.cy), rng)
            reachable = bfs_reachable(origin)


# ---------------------------------------------------------------------------
# Stage 5: Pillars, Water Pools & Walls
# ---------------------------------------------------------------------------


def _add_pillars(
    tiles: list[list[int]],
    rooms: list[Room],
    profile: ArchetypeProfile,
    rng: random.Random,
) -> None:
    for room in rooms:
        if room.w < 7 or room.h < 7:
            continue
        if rng.random() > profile.pillar_chance and room.role not in (
            "great_hall",
            "crypt_nave",
            "sanctum_core",
        ):
            continue
        candidates = [
            (room.x + 2, room.y + 2),
            (room.x + room.w - 3, room.y + 2),
            (room.x + 2, room.y + room.h - 3),
            (room.x + room.w - 3, room.y + room.h - 3),
        ]
        for px, py in candidates:
            if (px, py) != (room.cx, room.cy) and tiles[py][px] == TILE_FLOOR:
                # Only place pillar if all 8 neighbors are floor (never block doors)
                if all(
                    tiles[py + dy][px + dx] == TILE_FLOOR
                    for dy in (-1, 0, 1)
                    for dx in (-1, 0, 1)
                ):
                    tiles[py][px] = TILE_PILLAR


def _add_water_pools(
    tiles: list[list[int]],
    rooms: list[Room],
    profile: ArchetypeProfile,
    rng: random.Random,
) -> None:
    if profile.water_chance <= 0:
        return
    for room in rooms:
        if room.w < 6 or room.h < 6 or room.role == "entry":
            continue
        if rng.random() > profile.water_chance:
            continue
        # Place a small 2x2 or 3x2 shallow pool offset from center so perimeter stays walkable
        px = room.cx + rng.choice([-1, 0])
        py = room.cy + rng.choice([-1, 0])
        pool_cells = [
            (px, py),
            (px + 1, py),
            (px, py + 1),
            (px + 1, py + 1),
        ]
        if all(
            (x, y) != (room.cx, room.cy)
            and tiles[y][x] == TILE_FLOOR
            and all(
                tiles[y + dy][x + dx] in (TILE_FLOOR, TILE_WATER)
                for dy in (-1, 0, 1)
                for dx in (-1, 0, 1)
            )
            for x, y in pool_cells
        ):
            for x, y in pool_cells:
                tiles[y][x] = TILE_WATER


def _build_walls(tiles: list[list[int]]) -> None:
    height = len(tiles)
    width = len(tiles[0])
    open_tiles = {TILE_FLOOR, TILE_CORRIDOR, TILE_WATER, TILE_PILLAR}
    for y in range(height):
        for x in range(width):
            if tiles[y][x] == TILE_WALL:
                tiles[y][x] = TILE_VOID
    for y in range(height):
        for x in range(width):
            if tiles[y][x] != TILE_VOID:
                continue
            has_open_neighbor = False
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dx == 0 and dy == 0:
                        continue
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < width and 0 <= ny < height and tiles[ny][nx] in open_tiles:
                        has_open_neighbor = True
                        break
                if has_open_neighbor:
                    break
            if has_open_neighbor:
                tiles[y][x] = TILE_WALL


# ---------------------------------------------------------------------------
# Stage 6: Doors & Secret Doors
# ---------------------------------------------------------------------------


def _place_secret_doors(
    tiles: list[list[int]],
    secret_thresholds: list[tuple[int, int, float, float, int]],
    artifacts: list[Artifact],
    occupied: set[tuple[int, int]],
    occupied_edges: set[tuple[float, float]],
    artifact_ids: _IdCounter,
    rng: random.Random,
    door_placement: str = "edge",
) -> None:
    notes = (
        "DC 15 Investigation: Pivoting stone slab reveals hidden passage.",
        "DC 14 Perception: Loose torch sconce unlatches concealed doorway.",
        "DC 16 Investigation: False brickwork slides inward when pressed.",
    )
    for cx, cy, edge_x, edge_y, rot in secret_thresholds:
        if (cx, cy) in occupied:
            continue
        if tiles[cy][cx] not in WALKABLE_TILES:
            continue
        dx = edge_x if door_placement == "edge" else float(cx)
        dy = edge_y if door_placement == "edge" else float(cy)
        if (dx, dy) in occupied_edges:
            continue
        artifacts.append(
            Artifact(
                id=artifact_ids.next(),
                type="secret_door",
                x=dx,
                y=dy,
                rotation=rot,
                note=rng.choice(notes),
                dm_only=True,
            )
        )
        occupied.add((cx, cy))
        occupied_edges.add((dx, dy))


def _place_doors(
    tiles: list[list[int]],
    rooms: list[Room],
    room_floor_sets: dict[int, set[tuple[int, int]]],
    profile: ArchetypeProfile,
    artifacts: list[Artifact],
    occupied: set[tuple[int, int]],
    occupied_edges: set[tuple[float, float]],
    artifact_ids: _IdCounter,
    rng: random.Random,
    door_placement: str = "edge",
) -> None:
    height = len(tiles)
    width = len(tiles[0])
    all_room_cells: set[tuple[int, int]] = set()
    for cells in room_floor_sets.values():
        all_room_cells.update(cells)

    placed_doors: set[tuple[int, int]] = set()

    for y in range(2, height - 2):
        for x in range(2, width - 2):
            if tiles[y][x] != TILE_CORRIDOR or (x, y) in occupied:
                continue
            # Check if adjacent to a room floor tile
            n_room = (x, y - 1) in all_room_cells
            s_room = (x, y + 1) in all_room_cells
            w_room = (x - 1, y) in all_room_cells
            e_room = (x + 1, y) in all_room_cells

            # Vertical passage (walls on West & East)
            horiz_door = (n_room or s_room) and tiles[y][x - 1] == TILE_WALL and tiles[y][x + 1] == TILE_WALL
            # Horizontal passage (walls on North & South)
            vert_door = (w_room or e_room) and tiles[y - 1][x] == TILE_WALL and tiles[y + 1][x] == TILE_WALL

            if not (horiz_door or vert_door):
                continue

            # Avoid clustering doors directly adjacent to another door
            if any(
                (x + dx, y + dy) in placed_doors
                for dx in (-1, 0, 1)
                for dy in (-1, 0, 1)
            ):
                continue

            if rng.random() > profile.door_chance:
                continue

            if door_placement == "edge":
                if horiz_door:
                    if n_room:
                        door_x, door_y, rotation = float(x), y - 0.5, 180
                    else:
                        door_x, door_y, rotation = float(x), y + 0.5, 0
                else:
                    if w_room:
                        door_x, door_y, rotation = x - 0.5, float(y), 90
                    else:
                        door_x, door_y, rotation = x + 0.5, float(y), 270
            else:
                door_x, door_y = float(x), float(y)
                rotation = 0 if horiz_door else 90

            if (door_x, door_y) in occupied_edges:
                continue

            door_note = "Locked iron-bound door (DC 14 Thieves' Tools)." if rng.random() < 0.2 else ""
            artifacts.append(
                Artifact(
                    id=artifact_ids.next(),
                    type="door",
                    x=door_x,
                    y=door_y,
                    rotation=rotation,
                    note=door_note,
                    dm_only=False,
                )
            )
            occupied.add((x, y))
            occupied_edges.add((door_x, door_y))
            placed_doors.add((x, y))


# ---------------------------------------------------------------------------
# Stage 7: Room Naming & Thematic Auto-Population
# ---------------------------------------------------------------------------


def _assign_room_names(
    rooms: list[Room],
    profile: ArchetypeProfile,
    rng: random.Random,
) -> None:
    pool = list(profile.room_names)
    rng.shuffle(pool)
    pool_idx = 0
    cell_count = 0

    for room in rooms:
        if room.is_secret:
            room.name = "Secret Vault"
        elif room.role == "entry":
            room.name = "Entry Chamber"
        elif room.role == "great_hall":
            room.name = "Great Hall"
        elif room.role == "warden_hub":
            room.name = "Warden's Rotunda"
        elif room.role == "crypt_nave":
            room.name = "Grand Burial Nave"
        elif room.role == "sanctum_core":
            room.name = "Summoning Rotunda"
        elif room.role == "cell":
            cell_count += 1
            room.name = f"Cell {cell_count}"
        else:
            if pool:
                room.name = pool[pool_idx % len(pool)]
                pool_idx += 1
            else:
                room.name = f"Chamber {room.id}"


def _free_room_tiles(
    tiles: list[list[int]],
    room_cells: set[tuple[int, int]],
    occupied: set[tuple[int, int]],
) -> list[tuple[int, int]]:
    """Return walkable interior floor tiles not directly blocking a doorway."""
    free: list[tuple[int, int]] = []
    for x, y in sorted(room_cells):
        if tiles[y][x] != TILE_FLOOR or (x, y) in occupied:
            continue
        # Don't place furniture directly adjacent to a corridor entrance
        touches_corridor = any(
            tiles[y + dy][x + dx] == TILE_CORRIDOR
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
        )
        if not touches_corridor:
            free.append((x, y))
    return free


def _wall_adjacent_tiles(
    tiles: list[list[int]],
    candidates: list[tuple[int, int]],
) -> list[tuple[int, int, int]]:
    """Return tiles adjacent to a wall along with facing rotation away from the wall."""
    res: list[tuple[int, int, int]] = []
    for x, y in candidates:
        if tiles[y - 1][x] == TILE_WALL:
            res.append((x, y, 0))
        elif tiles[y][x + 1] == TILE_WALL:
            res.append((x, y, 90))
        elif tiles[y + 1][x] == TILE_WALL:
            res.append((x, y, 180))
        elif tiles[y][x - 1] == TILE_WALL:
            res.append((x, y, 270))
    return res


def _populate_artifacts(
    tiles: list[list[int]],
    rooms: list[Room],
    room_floor_sets: dict[int, set[tuple[int, int]]],
    profile: ArchetypeProfile,
    complexity: int,
    artifacts: list[Artifact],
    occupied: set[tuple[int, int]],
    artifact_ids: _IdCounter,
    rng: random.Random,
) -> None:
    def add_art(
        art_type: str,
        x: int,
        y: int,
        rotation: int = 0,
        note: str = "",
        dm_only: bool | None = None,
    ) -> bool:
        if (x, y) in occupied or tiles[y][x] not in WALKABLE_TILES:
            return False
        if dm_only is None:
            dm_only = art_type in ("deadly_trap", "secret_door")
        artifacts.append(
            Artifact(
                id=artifact_ids.next(),
                type=art_type,
                x=x,
                y=y,
                rotation=rotation % 360,
                note=note,
                dm_only=dm_only,
            )
        )
        occupied.add((x, y))
        return True

    weighted_types = list(profile.artifact_weights.keys())
    weights = list(profile.artifact_weights.values())

    for room in rooms:
        free = _free_room_tiles(tiles, room_floor_sets[room.id], occupied)
        if not free:
            continue
        wall_spots = _wall_adjacent_tiles(tiles, free)
        rng.shuffle(free)
        rng.shuffle(wall_spots)

        # Role-driven thematic vignettes
        if room.is_secret or room.role == "vault":
            # Treasure vault: 1-2 chests + optional deadly trap or trapdoor
            for wx, wy, rot in wall_spots[:2]:
                add_art("chest", wx, wy, rot, note="Locked treasure chest (DC 15).")
            remaining = [p for p in free if p not in occupied]
            if remaining and rng.random() < 0.7:
                tx, ty = remaining[0]
                add_art("deadly_trap", tx, ty, 0, note=rng.choice(profile.trap_notes))
            if len(remaining) > 2 and rng.random() < 0.35:
                hx, hy = remaining[-1]
                add_art("trapdoor", hx, hy, 0, note="Escape hatch to lower tunnels.")
            continue

        if room.role in ("tomb", "crypt_nave", "ossuary"):
            count = 1 if len(free) < 12 else rng.randint(2, min(4, 1 + complexity))
            placed = 0
            for x, y in free:
                if placed >= count:
                    break
                # Keep spacing between sarcophagi
                if any(
                    abs(x - a.x) <= 1 and abs(y - a.y) <= 1
                    for a in artifacts
                    if a.type == "sarcophagus"
                ):
                    continue
                add_art("sarcophagus", x, y, rng.choice([0, 90]))
                placed += 1
            if rng.random() < 0.45 and wall_spots:
                for wx, wy, rot in wall_spots:
                    if add_art("chest", wx, wy, rot, note="Burial offerings."):
                        break
            if rng.random() < 0.25 + complexity * 0.08:
                for x, y in free:
                    if add_art("deadly_trap", x, y, 0, note=rng.choice(profile.trap_notes)):
                        break
            continue

        if room.role == "cell":
            if wall_spots:
                wx, wy, rot = wall_spots[0]
                if rng.random() < 0.65:
                    add_art("bed", wx, wy, rot, note="Straw prison cot.")
                else:
                    add_art("chains", wx, wy, rot, note="Wall-bolted iron shackles.")
            if len(wall_spots) > 1 and rng.random() < 0.7:
                wx, wy, rot = wall_spots[1]
                add_art("chains", wx, wy, rot)
            continue

        if room.role == "barracks":
            bed_target = min(4, max(2, len(wall_spots) // 3))
            placed = 0
            for wx, wy, rot in wall_spots:
                if placed >= bed_target:
                    break
                if any(abs(wx - a.x) + abs(wy - a.y) <= 1 for a in artifacts if a.type == "bed"):
                    continue
                if add_art("bed", wx, wy, rot):
                    placed += 1
            for wx, wy, rot in wall_spots:
                if add_art("chest", wx, wy, rot, note="Soldier's footlocker."):
                    break
            continue

        if room.role in ("dining", "study", "war_room", "library", "lab", "great_hall"):
            # Place a central table surrounded by 1-3 chairs
            center_spots = sorted(
                free, key=lambda p: abs(p[0] - room.cx) + abs(p[1] - room.cy)
            )
            if center_spots:
                tx, ty = center_spots[0]
                t_rot = rng.choice([0, 90])
                if add_art("table", tx, ty, t_rot):
                    chair_offsets = [
                        (0, -1, 180),
                        (0, 1, 0),
                        (-1, 0, 90),
                        (1, 0, 270),
                    ]
                    rng.shuffle(chair_offsets)
                    chair_count = rng.randint(1, min(3, 1 + complexity // 2))
                    for dx, dy, crot in chair_offsets[:chair_count]:
                        cx, cy = tx + dx, ty + dy
                        if (cx, cy) in room_floor_sets[room.id]:
                            add_art("chair", cx, cy, crot)
            # Optionally add a chest or trapdoor along a wall
            if wall_spots and rng.random() < 0.45:
                wx, wy, rot = wall_spots[0]
                add_art(rng.choice(["chest", "trapdoor"]), wx, wy, rot)
            continue

        # General procedural furnishing for other rooms
        density = 1 + (complexity // 2)
        if len(free) >= 24:
            density += 1
        max_items = min(density, max(1, len(free) // 4))

        for _ in range(max_items):
            art_type = rng.choices(weighted_types, weights=weights, k=1)[0]
            if art_type in ("bed", "chest", "chains") and wall_spots:
                spot = next(((x, y, r) for x, y, r in wall_spots if (x, y) not in occupied), None)
                if spot:
                    add_art(art_type, spot[0], spot[1], spot[2])
                    continue
            spot2 = next((p for p in free if p not in occupied), None)
            if spot2:
                note = rng.choice(profile.trap_notes) if art_type == "deadly_trap" else ""
                add_art(art_type, spot2[0], spot2[1], rng.choice([0, 90, 180, 270]), note=note)

    # Sprinkle corridor traps at complexity >= 2
    corridor_tiles = [
        (x, y)
        for y in range(2, len(tiles) - 2)
        for x in range(2, len(tiles[0]) - 2)
        if tiles[y][x] == TILE_CORRIDOR and (x, y) not in occupied
    ]
    rng.shuffle(corridor_tiles)
    trap_quota = max(0, complexity - 1) if len(rooms) >= 8 else (1 if complexity >= 3 else 0)
    placed_corridor_traps = 0
    for cx, cy in corridor_tiles:
        if placed_corridor_traps >= trap_quota:
            break
        # Keep corridor traps spaced apart
        if any(
            abs(cx - a.x) + abs(cy - a.y) < 6
            for a in artifacts
            if a.type == "deadly_trap"
        ):
            continue
        if add_art("deadly_trap", cx, cy, 0, note=rng.choice(profile.trap_notes), dm_only=True):
            placed_corridor_traps += 1


# ---------------------------------------------------------------------------
# Stage 8: Area Number Labels
# ---------------------------------------------------------------------------


def _generate_room_labels(
    tiles: list[list[int]],
    rooms: list[Room],
    room_floor_sets: dict[int, set[tuple[int, int]]],
    labels: list[MapLabel],
    label_ids: _IdCounter,
) -> None:
    for idx, room in enumerate(rooms, start=1):
        # Place number badge cleanly inside the top-left walkable tile of the room
        cells = sorted(room_floor_sets[room.id], key=lambda p: (p[1], p[0]))
        lx, ly = (room.cx, room.cy)
        for x, y in cells:
            if tiles[y][x] == TILE_FLOOR:
                lx, ly = x, y
                break
        labels.append(
            MapLabel(
                id=label_ids.next(),
                x=lx + 0.5,
                y=ly + 0.5,
                text=str(idx),
                style="number",
                font_size=12,
                dm_only=room.is_secret,
            )
        )
