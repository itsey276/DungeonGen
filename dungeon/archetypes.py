"""Dungeon archetype definitions and procedural enhancement profiles."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class ArchetypeProfile:
    id: str
    name: str
    tagline: str
    description: str
    corridor_width: int = 1
    windiness: float = 0.25  # 0 = straight L-corridors, 1 = winding/meandering
    loop_factor: float = 0.22  # Base chance of extra loop connections
    secret_chance: float = 0.35  # Base likelihood of secret rooms/passages
    door_chance: float = 0.72  # Chance to place a door at room entrances
    pillar_chance: float = 0.20  # Chance to add symmetrical pillars in large rooms
    water_chance: float = 0.0  # Chance to add subterranean water pools
    room_shapes: tuple[str, ...] = ("rect",)
    min_room_dim: int = 4
    max_room_dim: int = 9
    room_names: tuple[str, ...] = ()
    artifact_weights: dict[str, float] = field(default_factory=dict)
    trap_notes: tuple[str, ...] = (
        "DC 14 Perception: Pressure plate triggers poison darts (2d6 piercing).",
        "DC 15 Investigation: Hidden pit trap (20 ft deep, 2d6 bludgeoning).",
        "DC 13 Perception: Tripwire releases swinging scythe blade (3d6 slashing).",
        "DC 16 Arcana: Runic glyph of warding (3d8 lightning, Dex save DC 14).",
    )

    def to_dict(self) -> dict[str, object]:
        return {
            "id": self.id,
            "name": self.name,
            "tagline": self.tagline,
            "description": self.description,
        }


ARCHETYPES: dict[str, ArchetypeProfile] = {
    "classic": ArchetypeProfile(
        id="classic",
        name="Classic Dungeon",
        tagline="Balanced stone chambers, winding halls & hidden vaults",
        description=(
            "Traditional underground delve featuring rectangular chambers, branching "
            "corridors, secret treasure vaults, and a balanced mix of traps and furnishings."
        ),
        corridor_width=1,
        windiness=0.25,
        loop_factor=0.25,
        secret_chance=0.45,
        door_chance=0.78,
        pillar_chance=0.25,
        water_chance=0.05,
        room_shapes=("rect", "rect", "rect", "octagon"),
        min_room_dim=4,
        max_room_dim=9,
        room_names=(
            "Entry Hall",
            "Guardroom",
            "Armory",
            "Trophy Room",
            "Mess Hall",
            "Storage Vault",
            "Collapsed Gallery",
            "Reliquary",
            "Barracks",
            "Shrine",
            "Council Chamber",
            "Hidden Treasury",
        ),
        artifact_weights={
            "chest": 1.4,
            "table": 1.2,
            "chair": 1.2,
            "deadly_trap": 1.1,
            "trapdoor": 0.7,
            "bed": 0.6,
            "sarcophagus": 0.4,
            "chains": 0.6,
        },
    ),
    "crypt": ArchetypeProfile(
        id="crypt",
        name="Crypt & Catacombs",
        tagline="Symmetrical burial halls, ossuary alcoves & cursed tombs",
        description=(
            "Built around a central ceremonial nave with symmetrical burial wings, "
            "sarcophagi, concealed tomb vaults behind secret doors, and lethal wards."
        ),
        corridor_width=1,
        windiness=0.10,
        loop_factor=0.28,
        secret_chance=0.65,
        door_chance=0.68,
        pillar_chance=0.45,
        water_chance=0.05,
        room_shapes=("rect", "rect", "octagon"),
        min_room_dim=4,
        max_room_dim=8,
        room_names=(
            "Grand Ossuary",
            "Burial Nave",
            "Sarcophagus Alcove",
            "Mourning Chapel",
            "Sealed Mausoleum",
            "Embalming Room",
            "Catacomb Wing",
            "High Priest's Tomb",
            "Cursed Vault",
            "Bone Pit",
            "Antechamber",
        ),
        artifact_weights={
            "sarcophagus": 3.0,
            "deadly_trap": 1.4,
            "chest": 1.0,
            "chains": 0.7,
            "trapdoor": 0.6,
            "table": 0.4,
            "chair": 0.2,
            "bed": 0.1,
        },
        trap_notes=(
            "DC 15 Perception: Sarcophagus lid vents necrotic gas (3d6 necrotic, Con DC 14).",
            "DC 14 Investigation: False flagstones conceal bone-spike pit (2d6 piercing).",
            "DC 16 Arcana: Warding sigil animates skeletal guardians or blasts cold (3d8).",
        ),
    ),
    "cavern": ArchetypeProfile(
        id="cavern",
        name="Natural Cavern",
        tagline="Organic eroded grottos, subterranean pools & bandit dens",
        description=(
            "Rough-hewn cave chambers shaped by cellular erosion and connected by "
            "winding natural tunnels, subterranean pools, and monster/smuggler lairs."
        ),
        corridor_width=2,
        windiness=0.72,
        loop_factor=0.35,
        secret_chance=0.35,
        door_chance=0.22,
        pillar_chance=0.15,
        water_chance=0.45,
        room_shapes=("organic", "organic", "circle"),
        min_room_dim=5,
        max_room_dim=11,
        room_names=(
            "Cave Mouth",
            "Stalactite Grotto",
            "Underground Pool",
            "Smuggler's Cache",
            "Fungal Hollow",
            "Chasm Overlook",
            "Beast Den",
            "Echoing Cavern",
            "Sunken Lair",
            "Crystal Pocket",
            "Hidden Crevice",
        ),
        artifact_weights={
            "chest": 1.5,
            "chains": 1.1,
            "trapdoor": 0.9,
            "deadly_trap": 1.0,
            "table": 0.5,
            "chair": 0.4,
            "bed": 0.4,
            "sarcophagus": 0.2,
        },
        trap_notes=(
            "DC 13 Survival: Snare wire drops loose stalactites overhead (2d8 bludgeoning).",
            "DC 14 Perception: Concealed bear-trap spikes hidden in gravel (2d6 piercing).",
            "DC 15 Nature: Volatile spore patch bursts on disturbance (2d6 poison).",
        ),
    ),
    "fortress": ArchetypeProfile(
        id="fortress",
        name="Fortress & Keep",
        tagline="Structured barracks, pillared great hall & secret escape ways",
        description=(
            "Militarized stone stronghold anchored by a pillared Great Hall, flanking "
            "barracks, war rooms, heavy doors, and hidden royal escape passages."
        ),
        corridor_width=2,
        windiness=0.08,
        loop_factor=0.34,
        secret_chance=0.45,
        door_chance=0.88,
        pillar_chance=0.45,
        water_chance=0.0,
        room_shapes=("rect",),
        min_room_dim=5,
        max_room_dim=10,
        room_names=(
            "Gatehouse",
            "Great Hall",
            "Barracks",
            "War Room",
            "Captain's Quarters",
            "Kitchens",
            "Armory",
            "Guard Post",
            "Dining Hall",
            "Treasury",
            "Escape Tunnel",
        ),
        artifact_weights={
            "table": 1.8,
            "chair": 1.8,
            "bed": 1.5,
            "chest": 1.2,
            "deadly_trap": 0.8,
            "trapdoor": 0.7,
            "chains": 0.5,
            "sarcophagus": 0.1,
        },
        trap_notes=(
            "DC 15 Perception: Murder-hole crossbow trigger in hallway wall (2d8 piercing).",
            "DC 14 Investigation: Counterweighted portcullis slams shut behind party.",
            "DC 15 Thieves' Tools: Poisoned needle hidden inside treasury lock (2d6 poison).",
        ),
    ),
    "prison": ArchetypeProfile(
        id="prison",
        name="Prison & Cellblock",
        tagline="Central guard hub, barred cell rows & iron shackles",
        description=(
            "A grim subterranean gaol with a central warden rotunda, rows of cramped "
            "detention cells, interrogation chambers, chains, cots, and secret observation ways."
        ),
        corridor_width=1,
        windiness=0.08,
        loop_factor=0.22,
        secret_chance=0.45,
        door_chance=0.92,
        pillar_chance=0.15,
        water_chance=0.05,
        room_shapes=("rect", "rect", "octagon"),
        min_room_dim=3,
        max_room_dim=7,
        room_names=(
            "Warden's Rotunda",
            "Cell Block",
            "Solitary Cell",
            "Interrogation Room",
            "Torture Chamber",
            "Guard Station",
            "Oubliette Access",
            "Chain Room",
            "Confiscated Goods",
            "Warden's Study",
        ),
        artifact_weights={
            "chains": 2.6,
            "bed": 1.8,
            "table": 0.9,
            "chair": 0.9,
            "trapdoor": 1.1,
            "deadly_trap": 0.9,
            "chest": 0.6,
            "sarcophagus": 0.1,
        },
        trap_notes=(
            "DC 14 Perception: Oubliette floor trapdoor drops intruders 30 ft (3d6).",
            "DC 15 Investigation: Weighted iron grate seals the cell corridor.",
            "DC 14 Perception: Razor-wire snare stretched across doorway (2d6 slashing).",
        ),
    ),
    "sanctum": ArchetypeProfile(
        id="sanctum",
        name="Wizard's Sanctum",
        tagline="Circular arcane chambers, secret libraries & lethal wards",
        description=(
            "Mystical subterranean tower base composed of circular and octagonal "
            "chambers, summoning halls, arcane study tables, secret vaults, and deadly glyphs."
        ),
        corridor_width=1,
        windiness=0.35,
        loop_factor=0.30,
        secret_chance=0.70,
        door_chance=0.74,
        pillar_chance=0.50,
        water_chance=0.10,
        room_shapes=("circle", "octagon", "circle", "rect"),
        min_room_dim=5,
        max_room_dim=10,
        room_names=(
            "Summoning Rotunda",
            "Arcane Library",
            "Alchemical Lab",
            "Scrying Chamber",
            "Apprentice Quarters",
            "Golem Workshop",
            "Astral Observatory",
            "Forbidden Vault",
            "Artifact Study",
            "Teleportation Circle",
        ),
        artifact_weights={
            "deadly_trap": 1.8,
            "table": 1.7,
            "chest": 1.5,
            "chair": 1.1,
            "trapdoor": 1.0,
            "bed": 0.5,
            "sarcophagus": 0.5,
            "chains": 0.4,
        },
        trap_notes=(
            "DC 16 Arcana: Explosive Fire Rune inscribed on floor tile (4d6 fire, Dex DC 15).",
            "DC 15 Investigation: Force-field beam fires across doorway (3d6 force).",
            "DC 15 Perception: Gravity-reversal plate slams targets into ceiling (2d6).",
        ),
    ),
}


def get_archetype(archetype_id: str) -> ArchetypeProfile:
    return ARCHETYPES.get(archetype_id, ARCHETYPES["classic"])
