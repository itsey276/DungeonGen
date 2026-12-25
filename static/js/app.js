/* Main interactive controller for Dungeon Forge D&D Map Studio. */

(function () {
  "use strict";

  const CONFIG = window.DUNGEON_CONFIG || { sizes: [], archetypes: [], artifacts: [] };
  const COMPLEXITY_NAMES = {
    1: "1 — Simple",
    2: "2 — Straightforward",
    3: "3 — Balanced",
    4: "4 — Intricate",
    5: "5 — Labyrinthine",
  };

  const BASE_TILE_SIZE = 32;
  const EDGE_SNAP_THRESHOLD = 0.32;
  const EDGE_PLACEABLE_TYPES = new Set(
    CONFIG.edge_placeable_artifacts || ["door", "secret_door"]
  );

  const state = {
    dungeon: null,
    size: "medium",
    archetype: "classic",
    complexity: 3,
    doorPlacement: "edge",
    theme: "parchment",
    showGrid: true,
    showScaleBar: true,
    dmView: true,

    tool: "select", // select | place | label | erase | pan
    activeArtifactType: "door",
    ghostRotation: 0,
    pendingLabelStyle: "room",

    selected: null, // { kind: 'artifact'|'label', id: string }
    hoverTile: null,
    hoverWorld: null,

    // Camera transform in viewport CSS pixels
    camX: 0,
    camY: 0,
    zoom: 1,

    // Interaction state
    isPanning: false,
    spaceHeld: false,
    panStartX: 0,
    panStartY: 0,
    camStartX: 0,
    camStartY: 0,
    draggingItem: null,
    dragMoved: false,

    // Undo / redo snapshots of artifacts + labels
    history: [],
    historyIndex: -1,

    // Popover world coordinate target
    popoverWorld: null,
  };

  // DOM References
  const canvas = document.getElementById("dungeon-canvas");
  const ctx = canvas.getContext("2d");
  const viewport = document.getElementById("viewport");
  const zoomReadout = document.getElementById("zoom-readout");
  const hudCoords = document.getElementById("hud-coords");
  const hudMode = document.getElementById("hud-mode");
  const tooltipEl = document.getElementById("map-tooltip");

  const sizeHintEl = document.getElementById("size-hint");
  const archetypeSelect = document.getElementById("archetype-select");
  const archetypeDescEl = document.getElementById("archetype-desc");
  const complexitySlider = document.getElementById("complexity-slider");
  const complexityBadge = document.getElementById("complexity-badge");
  const seedInput = document.getElementById("seed-input");
  const chkAutoPopulate = document.getElementById("chk-auto-populate");
  const chkAutoLabel = document.getElementById("chk-auto-label");
  const chkGrid = document.getElementById("chk-grid");
  const chkScaleBar = document.getElementById("chk-scale-bar");
  const btnGenerate = document.getElementById("btn-generate");
  const btnUndo = document.getElementById("btn-undo");
  const btnRedo = document.getElementById("btn-redo");

  const roomKeyList = document.getElementById("room-key-list");
  const dungeonStats = document.getElementById("dungeon-stats");
  const artifactPalette = document.getElementById("artifact-palette");

  // Inspector elements
  const inspEmpty = document.getElementById("inspector-empty");
  const inspArtifact = document.getElementById("inspector-artifact");
  const inspLabel = document.getElementById("inspector-label");
  const inspArtName = document.getElementById("insp-art-name");
  const inspArtPos = document.getElementById("insp-art-pos");
  const inspArtRotVal = document.getElementById("insp-art-rot-val");
  const inspArtLabel = document.getElementById("insp-art-label");
  const inspArtNote = document.getElementById("insp-art-note");
  const inspArtDm = document.getElementById("insp-art-dm");
  const inspLblPos = document.getElementById("insp-lbl-pos");
  const inspLblText = document.getElementById("insp-lbl-text");
  const inspLblStyle = document.getElementById("insp-lbl-style");
  const inspLblSize = document.getElementById("insp-lbl-size");
  const inspLblSizeVal = document.getElementById("insp-lbl-size-val");
  const inspLblDm = document.getElementById("insp-lbl-dm");

  // Popover elements
  const labelPopover = document.getElementById("label-popover");
  const popoverText = document.getElementById("popover-label-text");
  const popoverStyle = document.getElementById("popover-label-style");
  const popoverDm = document.getElementById("popover-label-dm");

  const artifactMetaByType = {};
  for (const a of CONFIG.artifacts) {
    artifactMetaByType[a.type] = a;
  }

  // -------------------------------------------------------------------------
  // History (Undo / Redo)
  // -------------------------------------------------------------------------

  function pushHistory() {
    if (!state.dungeon) return;
    const snap = JSON.stringify({
      artifacts: state.dungeon.artifacts,
      labels: state.dungeon.labels,
    });
    if (state.historyIndex >= 0 && state.history[state.historyIndex] === snap) {
      return;
    }
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(snap);
    if (state.history.length > 60) {
      state.history.shift();
    }
    state.historyIndex = state.history.length - 1;
    updateUndoButtons();
  }

  function applyHistoryIndex(idx) {
    if (!state.dungeon || idx < 0 || idx >= state.history.length) return;
    state.historyIndex = idx;
    const parsed = JSON.parse(state.history[idx]);
    state.dungeon.artifacts = parsed.artifacts;
    state.dungeon.labels = parsed.labels;
    state.selected = null;
    updateUndoButtons();
    updateInspector();
    updateStats();
    draw();
  }

  function updateUndoButtons() {
    btnUndo.disabled = state.historyIndex <= 0;
    btnRedo.disabled = state.historyIndex < 0 || state.historyIndex >= state.history.length - 1;
  }

  // -------------------------------------------------------------------------
  // Coordinate & Door Edge-Snapping helpers
  // -------------------------------------------------------------------------

  function isEdgePlaceable(type) {
    return EDGE_PLACEABLE_TYPES.has(type);
  }

  function getEdgeAxis(x, y) {
    const halfX = Math.abs(x - Math.round(x)) > 0.25;
    const halfY = Math.abs(y - Math.round(y)) > 0.25;
    if (!halfX && halfY) return "horizontal";
    if (halfX && !halfY) return "vertical";
    return null;
  }

  function formatCoord(val) {
    const rounded = Math.round(val * 2) / 2;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function snapArtifactPosition(wx, wy, type, currentRotation) {
    const w = state.dungeon ? state.dungeon.width : 1;
    const h = state.dungeon ? state.dungeon.height : 1;
    const tx = Math.max(0, Math.min(w - 1, Math.floor(wx)));
    const ty = Math.max(0, Math.min(h - 1, Math.floor(wy)));
    const baseRot = ((currentRotation || 0) % 360 + 360) % 360;

    if (!isEdgePlaceable(type)) {
      return { x: tx, y: ty, tileX: tx, tileY: ty, edgeAxis: null, rotation: baseRot };
    }

    const fx = Math.max(0, Math.min(1, wx - tx));
    const fy = Math.max(0, Math.min(1, wy - ty));

    const candidates = [];
    if (ty > 0) {
      candidates.push({
        dist: fy,
        x: tx,
        y: ty - 0.5,
        axis: "horizontal",
        defaultRot: type === "secret_door" ? 0 : 180,
      });
    }
    if (ty < h - 1) {
      candidates.push({
        dist: 1 - fy,
        x: tx,
        y: ty + 0.5,
        axis: "horizontal",
        defaultRot: 0,
      });
    }
    if (tx > 0) {
      candidates.push({
        dist: fx,
        x: tx - 0.5,
        y: ty,
        axis: "vertical",
        defaultRot: 90,
      });
    }
    if (tx < w - 1) {
      candidates.push({
        dist: 1 - fx,
        x: tx + 0.5,
        y: ty,
        axis: "vertical",
        defaultRot: type === "secret_door" ? 90 : 270,
      });
    }

    let best = null;
    for (const c of candidates) {
      if (!best || c.dist < best.dist) {
        best = c;
      }
    }

    if (best && best.dist <= EDGE_SNAP_THRESHOLD) {
      let rot = best.defaultRot;
      if (type === "secret_door") {
        rot = best.axis === "horizontal" ? 0 : 90;
      } else if (best.axis === "horizontal" && (baseRot === 0 || baseRot === 180)) {
        rot = baseRot;
      } else if (best.axis === "vertical" && (baseRot === 90 || baseRot === 270)) {
        rot = baseRot;
      }
      return {
        x: best.x,
        y: best.y,
        tileX: tx,
        tileY: ty,
        edgeAxis: best.axis,
        rotation: rot,
      };
    }

    return { x: tx, y: ty, tileX: tx, tileY: ty, edgeAxis: null, rotation: baseRot };
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - state.camX) / (BASE_TILE_SIZE * state.zoom);
    const wy = (sy - state.camY) / (BASE_TILE_SIZE * state.zoom);
    return { wx, wy, sx, sy };
  }

  function resizeCanvas() {
    const rect = viewport.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function fitToViewport() {
    if (!state.dungeon) return;
    const rect = viewport.getBoundingClientRect();
    const mapPxW = state.dungeon.width * BASE_TILE_SIZE;
    const mapPxH = state.dungeon.height * BASE_TILE_SIZE;
    const pad = 42;
    const scaleX = (rect.width - pad * 2) / mapPxW;
    const scaleY = (rect.height - pad * 2) / mapPxH;
    state.zoom = Math.max(0.25, Math.min(2.2, Math.min(scaleX, scaleY)));
    state.camX = (rect.width - mapPxW * state.zoom) / 2;
    state.camY = (rect.height - mapPxH * state.zoom) / 2;
    updateZoomReadout();
    draw();
  }

  function panToTile(tx, ty) {
    const rect = viewport.getBoundingClientRect();
    state.zoom = Math.max(state.zoom, 1.05);
    state.camX = rect.width / 2 - (tx + 0.5) * BASE_TILE_SIZE * state.zoom;
    state.camY = rect.height / 2 - (ty + 0.5) * BASE_TILE_SIZE * state.zoom;
    updateZoomReadout();
    draw();
  }

  function updateZoomReadout() {
    zoomReadout.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  // -------------------------------------------------------------------------
  // Hit testing
  // -------------------------------------------------------------------------

  function hitTest(wx, wy) {
    if (!state.dungeon) return null;

    // Labels first (rendered on top)
    for (let i = state.dungeon.labels.length - 1; i >= 0; i--) {
      const lbl = state.dungeon.labels[i];
      if (!state.dmView && lbl.dm_only) continue;
      const radX = lbl.style === "number" ? 0.55 : Math.max(0.9, (lbl.text.length * 0.22));
      const radY = lbl.style === "number" ? 0.55 : 0.45;
      if (Math.abs(wx - lbl.x) <= radX && Math.abs(wy - lbl.y) <= radY) {
        return { kind: "label", item: lbl };
      }
    }

    // Artifacts (pick closest center so edge doors next to furniture select cleanly)
    let bestHit = null;
    let bestDistSq = Infinity;
    for (let i = state.dungeon.artifacts.length - 1; i >= 0; i--) {
      const art = state.dungeon.artifacts[i];
      if (!state.dmView && art.dm_only) continue;
      const edgeAxis = getEdgeAxis(art.x, art.y);
      const rx = edgeAxis === "vertical" ? 0.34 : 0.52;
      const ry = edgeAxis === "horizontal" ? 0.34 : 0.52;
      const dx = wx - (art.x + 0.5);
      const dy = wy - (art.y + 0.5);
      if (Math.abs(dx) <= rx && Math.abs(dy) <= ry) {
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestHit = { kind: "artifact", item: art };
        }
      }
    }
    return bestHit;
  }

  function getSelectedItem() {
    if (!state.dungeon || !state.selected) return null;
    if (state.selected.kind === "artifact") {
      return state.dungeon.artifacts.find((a) => a.id === state.selected.id) || null;
    }
    if (state.selected.kind === "label") {
      return state.dungeon.labels.find((l) => l.id === state.selected.id) || null;
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  function draw() {
    const rect = viewport.getBoundingClientRect();
    ctx.save();
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.fillStyle = "#0d0f15";
    ctx.fillRect(0, 0, rect.width, rect.height);

    if (state.dungeon) {
      ctx.translate(state.camX, state.camY);
      ctx.scale(state.zoom, state.zoom);

      let ghost = null;
      if (
        state.tool === "place" &&
        state.hoverTile &&
        state.hoverWorld &&
        state.hoverTile.x >= 0 &&
        state.hoverTile.x < state.dungeon.width &&
        state.hoverTile.y >= 0 &&
        state.hoverTile.y < state.dungeon.height
      ) {
        const snapped = snapArtifactPosition(
          state.hoverWorld.wx,
          state.hoverWorld.wy,
          state.activeArtifactType,
          state.ghostRotation
        );
        ghost = {
          kind: "artifact",
          type: state.activeArtifactType,
          x: snapped.x,
          y: snapped.y,
          rotation: snapped.rotation,
        };
      }

      window.DungeonRenderer.renderDungeon(ctx, state.dungeon, {
        tileSize: BASE_TILE_SIZE,
        theme: state.theme,
        showGrid: state.showGrid,
        showScaleBar: state.showScaleBar,
        dmView: state.dmView,
        selected: state.selected,
        ghost,
      });
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // API Generation
  // -------------------------------------------------------------------------

  async function generateDungeon(useExplicitSeed) {
    btnGenerate.disabled = true;
    btnGenerate.textContent = "Forging Dungeon...";
    hideLabelPopover();

    const payload = {
      size: state.size,
      archetype: state.archetype,
      complexity: state.complexity,
      door_placement: state.doorPlacement,
      auto_populate: chkAutoPopulate.checked,
      auto_label: chkAutoLabel.checked,
    };
    const rawSeed = seedInput.value.trim();
    if (useExplicitSeed && rawSeed !== "") {
      payload.seed = rawSeed;
    }

    try {
      const resp = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: "Generation failed" }));
        alert(err.error || "Failed to generate dungeon.");
        return;
      }
      const data = await resp.json();
      loadDungeonState(data);
    } catch (err) {
      console.error(err);
      alert("Network error while generating dungeon.");
    } finally {
      btnGenerate.disabled = false;
      btnGenerate.textContent = "Generate Dungeon";
    }
  }

  function loadDungeonState(data) {
    state.dungeon = data;
    state.selected = null;
    state.history = [];
    state.historyIndex = -1;
    seedInput.value = data.seed != null ? String(data.seed) : "";
    pushHistory();
    renderRoomKey();
    updateStats();
    updateInspector();
    fitToViewport();
  }

  // -------------------------------------------------------------------------
  // UI Sync Helpers
  // -------------------------------------------------------------------------

  function setTool(tool) {
    state.tool = tool;
    document.querySelectorAll(".tool-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tool === tool);
    });
    const modeLabels = {
      select: "Select / Move",
      place: `Place ${(artifactMetaByType[state.activeArtifactType] || {}).name || "Artifact"}`,
      label: "Add Label (click map)",
      erase: "Erase Artifact / Label",
      pan: "Pan Viewport",
    };
    hudMode.textContent = `Mode: ${modeLabels[tool] || tool}`;
    canvas.style.cursor =
      tool === "pan" ? "grab" : tool === "place" || tool === "label" ? "crosshair" : "default";
    if (tool !== "label") hideLabelPopover();
    draw();
  }

  function selectArtifactType(type) {
    state.activeArtifactType = type;
    document.querySelectorAll(".artifact-card").forEach((card) => {
      card.classList.toggle("active", card.dataset.type === type);
    });
    setTool("place");
  }

  function updateSizeHint() {
    const preset = CONFIG.sizes.find((s) => s.id === state.size);
    sizeHintEl.textContent = preset ? preset.description : "";
  }

  function updateArchetypeHint() {
    const arch = CONFIG.archetypes.find((a) => a.id === state.archetype);
    archetypeDescEl.textContent = arch ? arch.description : "";
  }

  function updateStats() {
    if (!state.dungeon) {
      dungeonStats.textContent = "0 rooms";
      return;
    }
    const rCount = (state.dungeon.rooms || []).length;
    const aCount = (state.dungeon.artifacts || []).length;
    dungeonStats.textContent = `${rCount} rooms • ${aCount} items`;
  }

  function renderRoomKey() {
    roomKeyList.innerHTML = "";
    if (!state.dungeon || !state.dungeon.rooms) return;
    state.dungeon.rooms.forEach((room, idx) => {
      if (!state.dmView && room.is_secret) return;
      const li = document.createElement("li");
      li.className = "room-key-item";
      li.innerHTML = `
        <span class="room-num-pill">${idx + 1}</span>
        <span class="room-key-name">${escapeHtml(room.name || `Chamber ${idx + 1}`)}</span>
        ${room.is_secret ? '<span class="room-secret-tag">Secret</span>' : ""}
      `;
      li.addEventListener("click", () => panToTile(room.cx, room.cy));
      roomKeyList.appendChild(li);
    });
  }

  function updateInspector() {
    const item = getSelectedItem();
    inspEmpty.classList.add("hidden");
    inspArtifact.classList.add("hidden");
    inspLabel.classList.add("hidden");

    if (!item || !state.selected) {
      inspEmpty.classList.remove("hidden");
      return;
    }

    if (state.selected.kind === "artifact") {
      const meta = artifactMetaByType[item.type] || { name: item.type };
      const edgeAxis = getEdgeAxis(item.x, item.y);
      const posLabel = `(${formatCoord(item.x)}, ${formatCoord(item.y)})`;
      inspArtName.textContent = meta.name;
      inspArtPos.textContent = edgeAxis ? `${posLabel} • Edge` : posLabel;
      inspArtRotVal.textContent = `${item.rotation || 0}°`;
      inspArtLabel.value = item.label || "";
      inspArtNote.value = item.note || "";
      inspArtDm.checked = Boolean(item.dm_only);
      inspArtifact.classList.remove("hidden");
    } else if (state.selected.kind === "label") {
      inspLblPos.textContent = `(${item.x.toFixed(1)}, ${item.y.toFixed(1)})`;
      inspLblText.value = item.text || "";
      inspLblStyle.value = item.style || "room";
      inspLblSize.value = String(item.font_size || 13);
      inspLblSizeVal.textContent = `${item.font_size || 13}px`;
      inspLblDm.checked = Boolean(item.dm_only);
      inspLabel.classList.remove("hidden");
    }
  }

  function buildArtifactPalette() {
    artifactPalette.innerHTML = "";
    CONFIG.artifacts.forEach((art) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `artifact-card${art.type === state.activeArtifactType ? " active" : ""}`;
      btn.dataset.type = art.type;
      btn.title = `${art.name} — ${art.description}`;
      const iconUrl = window.DungeonIcons.renderIconToDataURL(art.type, 36);
      btn.innerHTML = `
        <img src="${iconUrl}" alt="${escapeHtml(art.name)}" />
        <span class="artifact-card-name">${escapeHtml(art.name)}</span>
        <span class="artifact-card-key">${escapeHtml(art.shortcut || "")}</span>
      `;
      btn.addEventListener("click", () => selectArtifactType(art.type));
      artifactPalette.appendChild(btn);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // -------------------------------------------------------------------------
  // Artifacts & Labels Mutations
  // -------------------------------------------------------------------------

  function nextId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
  }

  function placeArtifactAt(wx, wy) {
    if (!state.dungeon) return;
    if (wx < 0 || wy < 0 || wx >= state.dungeon.width || wy >= state.dungeon.height) return;
    const snapped = snapArtifactPosition(wx, wy, state.activeArtifactType, state.ghostRotation);
    const meta = artifactMetaByType[state.activeArtifactType] || {};
    const newArt = {
      id: nextId("art"),
      type: state.activeArtifactType,
      x: snapped.x,
      y: snapped.y,
      rotation: snapped.rotation,
      label: "",
      note: "",
      dm_only: Boolean(meta.default_dm_only),
    };
    state.dungeon.artifacts.push(newArt);
    state.selected = { kind: "artifact", id: newArt.id };
    pushHistory();
    updateInspector();
    updateStats();
    draw();
  }

  function deleteSelected() {
    if (!state.dungeon || !state.selected) return;
    if (state.selected.kind === "artifact") {
      state.dungeon.artifacts = state.dungeon.artifacts.filter((a) => a.id !== state.selected.id);
    } else if (state.selected.kind === "label") {
      state.dungeon.labels = state.dungeon.labels.filter((l) => l.id !== state.selected.id);
    }
    state.selected = null;
    pushHistory();
    updateInspector();
    updateStats();
    draw();
  }

  function rotateSelectedOrGhost(deltaDeg) {
    const item = getSelectedItem();
    if (item && state.selected && state.selected.kind === "artifact") {
      const edgeAxis = getEdgeAxis(item.x, item.y);
      if (edgeAxis && item.type === "door") {
        // Flip swing direction while staying flush along the square edge
        if (edgeAxis === "horizontal") {
          item.rotation = item.rotation === 0 ? 180 : 0;
        } else {
          item.rotation = item.rotation === 90 ? 270 : 90;
        }
      } else if (edgeAxis && item.type === "secret_door") {
        item.rotation = edgeAxis === "horizontal" ? 0 : 90;
      } else {
        item.rotation = ((item.rotation || 0) + deltaDeg + 360) % 360;
      }
      pushHistory();
      updateInspector();
      draw();
    } else {
      if (
        state.tool === "place" &&
        state.hoverWorld &&
        state.activeArtifactType === "door"
      ) {
        const snapped = snapArtifactPosition(
          state.hoverWorld.wx,
          state.hoverWorld.wy,
          state.activeArtifactType,
          state.ghostRotation
        );
        if (snapped.edgeAxis) {
          state.ghostRotation = (snapped.rotation + 180) % 360;
          draw();
          return;
        }
      }
      state.ghostRotation = (state.ghostRotation + deltaDeg + 360) % 360;
      draw();
    }
  }

  // Inline Label Popover
  function showLabelPopover(sx, sy, wx, wy) {
    state.popoverWorld = { x: wx, y: wy };
    const rect = viewport.getBoundingClientRect();
    const px = Math.max(12, Math.min(rect.width - 260, sx + 10));
    const py = Math.max(12, Math.min(rect.height - 170, sy + 10));
    labelPopover.style.left = `${px}px`;
    labelPopover.style.top = `${py}px`;
    popoverStyle.value = state.pendingLabelStyle;
    popoverDm.checked = state.pendingLabelStyle === "note";
    if (state.pendingLabelStyle === "number" && state.dungeon) {
      const nextNum =
        state.dungeon.labels.filter((l) => l.style === "number").length + 1;
      popoverText.value = String(nextNum);
    } else {
      popoverText.value = "";
    }
    labelPopover.classList.remove("hidden");
    popoverText.focus();
    popoverText.select();
  }

  function hideLabelPopover() {
    labelPopover.classList.add("hidden");
    state.popoverWorld = null;
  }

  function confirmLabelPopover() {
    if (!state.dungeon || !state.popoverWorld) return;
    const text = popoverText.value.trim();
    if (!text) {
      hideLabelPopover();
      return;
    }
    const style = popoverStyle.value;
    const lbl = {
      id: nextId("lbl"),
      x: Math.round(state.popoverWorld.x * 2) / 2,
      y: Math.round(state.popoverWorld.y * 2) / 2,
      text,
      style,
      font_size: style === "number" ? 12 : style === "note" ? 11 : 14,
      dm_only: popoverDm.checked,
    };
    state.dungeon.labels.push(lbl);
    state.selected = { kind: "label", id: lbl.id };
    hideLabelPopover();
    pushHistory();
    updateInspector();
    draw();
  }

  // -------------------------------------------------------------------------
  // Export PNG / SVG & Save/Load JSON
  // -------------------------------------------------------------------------

  function exportPng() {
    if (!state.dungeon) return;
    const exportTile = 40;
    const off = document.createElement("canvas");
    off.width = state.dungeon.width * exportTile;
    off.height = state.dungeon.height * exportTile;
    const octx = off.getContext("2d");

    window.DungeonRenderer.renderDungeon(octx, state.dungeon, {
      tileSize: exportTile,
      theme: state.theme,
      showGrid: state.showGrid,
      showScaleBar: state.showScaleBar,
      dmView: state.dmView,
      selected: null,
      ghost: null,
    });

    const link = document.createElement("a");
    const viewSuffix = state.dmView ? "dm" : "player";
    link.download = `dungeon_${state.dungeon.archetype}_${state.dungeon.size}_${state.dungeon.seed}_${viewSuffix}.png`;
    link.href = off.toDataURL("image/png");
    link.click();
  }

  function exportSvg() {
    if (!state.dungeon) return;
    const svgText = window.DungeonSvgExporter.renderDungeonToSVG(state.dungeon, {
      tileSize: 40,
      theme: state.theme,
      showGrid: state.showGrid,
      showScaleBar: state.showScaleBar,
      dmView: state.dmView,
    });
    if (!svgText) return;

    const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const viewSuffix = state.dmView ? "dm" : "player";
    link.download = `dungeon_${state.dungeon.archetype}_${state.dungeon.size}_${state.dungeon.seed}_${viewSuffix}.svg`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function saveJson() {
    if (!state.dungeon) return;
    const blob = new Blob([JSON.stringify(state.dungeon, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = `dungeon_${state.dungeon.archetype}_${state.dungeon.seed}.json`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleLoadJsonFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const resp = await fetch("/api/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const result = await resp.json();
      if (!resp.ok || !result.valid) {
        alert(`Invalid dungeon file: ${result.error || "Unknown error"}`);
        return;
      }
      loadDungeonState(parsed);
    } catch (err) {
      alert("Could not parse dungeon JSON file.");
    }
  }

  // -------------------------------------------------------------------------
  // Canvas Pointer & Wheel Events
  // -------------------------------------------------------------------------

  canvas.addEventListener("mousedown", (e) => {
    if (!state.dungeon) return;
    const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);

    // Middle mouse or Space+drag or Pan tool -> Pan
    if (e.button === 1 || state.spaceHeld || state.tool === "pan") {
      state.isPanning = true;
      state.panStartX = e.clientX;
      state.panStartY = e.clientY;
      state.camStartX = state.camX;
      state.camStartY = state.camY;
      canvas.style.cursor = "grabbing";
      return;
    }

    if (e.button !== 0) return;

    if (state.tool === "place") {
      placeArtifactAt(wx, wy);
      return;
    }

    if (state.tool === "label") {
      showLabelPopover(sx, sy, wx, wy);
      return;
    }

    if (state.tool === "erase") {
      const hit = hitTest(wx, wy);
      if (hit) {
        state.selected = { kind: hit.kind, id: hit.item.id };
        deleteSelected();
      }
      return;
    }

    // Select / Drag mode
    hideLabelPopover();
    const hit = hitTest(wx, wy);
    if (hit) {
      state.selected = { kind: hit.kind, id: hit.item.id };
      state.draggingItem = hit;
      state.dragMoved = false;
      updateInspector();
      draw();
    } else {
      state.selected = null;
      updateInspector();
      draw();
    }
  });

  window.addEventListener("mousemove", (e) => {
    if (!state.dungeon) return;

    if (state.isPanning) {
      state.camX = state.camStartX + (e.clientX - state.panStartX);
      state.camY = state.camStartY + (e.clientY - state.panStartY);
      draw();
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;

    if (!inside) {
      tooltipEl.classList.add("hidden");
      return;
    }

    const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    state.hoverTile = { x: tx, y: ty };
    state.hoverWorld = { wx, wy };

    if (tx >= 0 && ty >= 0 && tx < state.dungeon.width && ty < state.dungeon.height) {
      if (state.tool === "place" && isEdgePlaceable(state.activeArtifactType)) {
        const snapped = snapArtifactPosition(wx, wy, state.activeArtifactType, state.ghostRotation);
        const snapTag = snapped.edgeAxis ? "Edge" : "Center";
        hudCoords.textContent = `Tile: (${tx}, ${ty}) • ${snapTag} • ${tx * 5}×${ty * 5} ft`;
      } else {
        hudCoords.textContent = `Tile: (${tx}, ${ty}) • ${tx * 5}×${ty * 5} ft`;
      }
    } else {
      hudCoords.textContent = "Tile: —";
    }

    if (state.draggingItem) {
      state.dragMoved = true;
      if (state.draggingItem.kind === "artifact") {
        const art = state.draggingItem.item;
        const snapped = snapArtifactPosition(wx, wy, art.type, art.rotation);
        art.x = snapped.x;
        art.y = snapped.y;
        art.rotation = snapped.rotation;
      } else if (state.draggingItem.kind === "label") {
        state.draggingItem.item.x = Math.max(0.5, Math.min(state.dungeon.width - 0.5, Math.round(wx * 4) / 4));
        state.draggingItem.item.y = Math.max(0.5, Math.min(state.dungeon.height - 0.5, Math.round(wy * 4) / 4));
      }
      updateInspector();
      draw();
      return;
    }

    // Hover tooltip for DM notes
    const hit = hitTest(wx, wy);
    if (hit && hit.kind === "artifact" && state.dmView && hit.item.note && hit.item.note.trim()) {
      const meta = artifactMetaByType[hit.item.type] || { name: hit.item.type };
      tooltipEl.innerHTML = `<strong>${escapeHtml(meta.name)}</strong>${escapeHtml(hit.item.note)}`;
      tooltipEl.style.left = `${Math.min(rect.width - 290, sx + 14)}px`;
      tooltipEl.style.top = `${Math.max(10, sy - 10)}px`;
      tooltipEl.classList.remove("hidden");
    } else {
      tooltipEl.classList.add("hidden");
    }

    if (state.tool === "place") {
      draw();
    }
  });

  window.addEventListener("mouseup", () => {
    if (state.isPanning) {
      state.isPanning = false;
      canvas.style.cursor = state.tool === "pan" ? "grab" : "default";
    }
    if (state.draggingItem) {
      if (state.dragMoved) {
        pushHistory();
      }
      state.draggingItem = null;
      state.dragMoved = false;
    }
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (!state.dungeon) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const newZoom = Math.max(0.25, Math.min(3.5, state.zoom * factor));
      const ratio = newZoom / state.zoom;
      state.camX = mx - (mx - state.camX) * ratio;
      state.camY = my - (my - state.camY) * ratio;
      state.zoom = newZoom;
      updateZoomReadout();
      draw();
    },
    { passive: false }
  );

  // -------------------------------------------------------------------------
  // Wire up Controls & Keyboard Shortcuts
  // -------------------------------------------------------------------------

  // Size buttons
  document.querySelectorAll("#size-selector .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.size = btn.dataset.size;
      document
        .querySelectorAll("#size-selector .seg-btn")
        .forEach((b) => b.classList.toggle("active", b === btn));
      updateSizeHint();
    });
  });

  // Archetype select
  archetypeSelect.addEventListener("change", () => {
    state.archetype = archetypeSelect.value;
    updateArchetypeHint();
  });

  // Complexity slider
  complexitySlider.addEventListener("input", () => {
    state.complexity = parseInt(complexitySlider.value, 10);
    complexityBadge.textContent = COMPLEXITY_NAMES[state.complexity] || String(state.complexity);
  });

  // Randomize seed & Generate
  document.getElementById("btn-random-seed").addEventListener("click", () => {
    seedInput.value = "";
    generateDungeon(false);
  });
  btnGenerate.addEventListener("click", () => generateDungeon(true));

  // Door placement selector (Edge vs Center)
  document.querySelectorAll("#door-placement-selector .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.doorPlacement = btn.dataset.doorPlacement;
      document
        .querySelectorAll("#door-placement-selector .seg-btn")
        .forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  // Theme selector
  document.querySelectorAll("#theme-selector .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.theme = btn.dataset.theme;
      document
        .querySelectorAll("#theme-selector .seg-btn")
        .forEach((b) => b.classList.toggle("active", b === btn));
      draw();
    });
  });

  // Grid & Scale Bar toggles
  chkGrid.addEventListener("change", () => {
    state.showGrid = chkGrid.checked;
    draw();
  });
  chkScaleBar.addEventListener("change", () => {
    state.showScaleBar = chkScaleBar.checked;
    draw();
  });

  // Toolbar tool buttons
  document.querySelectorAll(".tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => setTool(btn.dataset.tool));
  });

  // DM / Player view toggle
  const btnViewDm = document.getElementById("btn-view-dm");
  const btnViewPlayer = document.getElementById("btn-view-player");
  btnViewDm.addEventListener("click", () => {
    state.dmView = true;
    btnViewDm.classList.add("active");
    btnViewPlayer.classList.remove("active");
    renderRoomKey();
    draw();
  });
  btnViewPlayer.addEventListener("click", () => {
    state.dmView = false;
    btnViewPlayer.classList.add("active");
    btnViewDm.classList.remove("active");
    renderRoomKey();
    draw();
  });

  // Zoom & Undo/Redo
  document.getElementById("btn-zoom-in").addEventListener("click", () => {
    const rect = viewport.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const newZoom = Math.min(3.5, state.zoom * 1.2);
    const ratio = newZoom / state.zoom;
    state.camX = cx - (cx - state.camX) * ratio;
    state.camY = cy - (cy - state.camY) * ratio;
    state.zoom = newZoom;
    updateZoomReadout();
    draw();
  });
  document.getElementById("btn-zoom-out").addEventListener("click", () => {
    const rect = viewport.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const newZoom = Math.max(0.25, state.zoom / 1.2);
    const ratio = newZoom / state.zoom;
    state.camX = cx - (cx - state.camX) * ratio;
    state.camY = cy - (cy - state.camY) * ratio;
    state.zoom = newZoom;
    updateZoomReadout();
    draw();
  });
  document.getElementById("btn-fit").addEventListener("click", fitToViewport);
  btnUndo.addEventListener("click", () => applyHistoryIndex(state.historyIndex - 1));
  btnRedo.addEventListener("click", () => applyHistoryIndex(state.historyIndex + 1));

  // Export / Save / Load
  document.getElementById("btn-export-png").addEventListener("click", exportPng);
  document.getElementById("btn-export-svg").addEventListener("click", exportSvg);
  document.getElementById("btn-save-json").addEventListener("click", saveJson);
  const fileLoadInput = document.getElementById("file-load-json");
  document.getElementById("btn-load-json").addEventListener("click", () => fileLoadInput.click());
  fileLoadInput.addEventListener("change", () => {
    if (fileLoadInput.files && fileLoadInput.files[0]) {
      handleLoadJsonFile(fileLoadInput.files[0]);
      fileLoadInput.value = "";
    }
  });

  // Label quick presets
  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pendingLabelStyle = btn.dataset.labelStyle;
      setTool("label");
    });
  });

  // Popover buttons
  document.getElementById("popover-cancel").addEventListener("click", hideLabelPopover);
  document.getElementById("popover-confirm").addEventListener("click", confirmLabelPopover);
  popoverText.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      confirmLabelPopover();
    } else if (e.key === "Escape") {
      hideLabelPopover();
    }
  });

  // Inspector bindings (Artifact)
  document.getElementById("insp-art-rot-ccw").addEventListener("click", () => rotateSelectedOrGhost(-90));
  document.getElementById("insp-art-rot-cw").addEventListener("click", () => rotateSelectedOrGhost(90));
  inspArtLabel.addEventListener("input", () => {
    const item = getSelectedItem();
    if (item && state.selected && state.selected.kind === "artifact") {
      item.label = inspArtLabel.value;
      draw();
    }
  });
  inspArtLabel.addEventListener("change", pushHistory);
  inspArtNote.addEventListener("input", () => {
    const item = getSelectedItem();
    if (item && state.selected && state.selected.kind === "artifact") {
      item.note = inspArtNote.value;
      draw();
    }
  });
  inspArtNote.addEventListener("change", pushHistory);
  inspArtDm.addEventListener("change", () => {
    const item = getSelectedItem();
    if (item && state.selected && state.selected.kind === "artifact") {
      item.dm_only = inspArtDm.checked;
      pushHistory();
      draw();
    }
  });
  document.getElementById("insp-art-delete").addEventListener("click", deleteSelected);

  // Inspector bindings (Label)
  inspLblText.addEventListener("input", () => {
    const item = getSelectedItem();
    if (item && state.selected && state.selected.kind === "label") {
      item.text = inspLblText.value;
      draw();
    }
  });
  inspLblText.addEventListener("change", pushHistory);
  inspLblStyle.addEventListener("change", () => {
    const item = getSelectedItem();
    if (item && state.selected && state.selected.kind === "label") {
      item.style = inspLblStyle.value;
      pushHistory();
      draw();
    }
  });
  inspLblSize.addEventListener("input", () => {
    const item = getSelectedItem();
    if (item && state.selected && state.selected.kind === "label") {
      item.font_size = parseInt(inspLblSize.value, 10);
      inspLblSizeVal.textContent = `${item.font_size}px`;
      draw();
    }
  });
  inspLblSize.addEventListener("change", pushHistory);
  inspLblDm.addEventListener("change", () => {
    const item = getSelectedItem();
    if (item && state.selected && state.selected.kind === "label") {
      item.dm_only = inspLblDm.checked;
      pushHistory();
      draw();
    }
  });
  document.getElementById("insp-lbl-delete").addEventListener("click", deleteSelected);

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      if (!inInput) {
        e.preventDefault();
        if (e.shiftKey) {
          applyHistoryIndex(state.historyIndex + 1);
        } else {
          applyHistoryIndex(state.historyIndex - 1);
        }
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      if (!inInput) {
        e.preventDefault();
        applyHistoryIndex(state.historyIndex + 1);
      }
      return;
    }

    if (inInput) return;

    if (e.code === "Space") {
      e.preventDefault();
      state.spaceHeld = true;
      canvas.style.cursor = "grab";
      return;
    }

    const k = e.key.toLowerCase();
    if (k === "v") setTool("select");
    else if (k === "p") setTool("place");
    else if (k === "l") setTool("label");
    else if (k === "e") setTool("erase");
    else if (k === "f") fitToViewport();
    else if (k === "r") rotateSelectedOrGhost(90);
    else if (k === "delete" || k === "backspace") {
      if (state.selected) {
        e.preventDefault();
        deleteSelected();
      }
    } else if (k === "escape") {
      hideLabelPopover();
      state.selected = null;
      setTool("select");
      updateInspector();
      draw();
    } else {
      // Artifact number shortcuts 1..9, 0
      const match = CONFIG.artifacts.find((a) => a.shortcut === e.key);
      if (match) {
        selectArtifactType(match.type);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      state.spaceHeld = false;
      canvas.style.cursor = state.tool === "pan" ? "grab" : "default";
    }
  });

  window.addEventListener("resize", resizeCanvas);

  // -------------------------------------------------------------------------
  // Init
  // -------------------------------------------------------------------------

  buildArtifactPalette();
  updateSizeHint();
  updateArchetypeHint();
  resizeCanvas();
  generateDungeon(false);
})();
