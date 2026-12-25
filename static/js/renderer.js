/* Overhead D&D cartography renderer supporting Parchment, Blueprint, and Dark Stone themes. */

(function (global) {
  "use strict";

  const TILE_VOID = 0;
  const TILE_FLOOR = 1;
  const TILE_WALL = 2;
  const TILE_CORRIDOR = 3;
  const TILE_WATER = 4;
  const TILE_PILLAR = 5;

  const THEMES = {
    parchment: {
      name: "Classic Parchment",
      voidBg: "#dfd2b4",
      hatchColor: "rgba(74, 54, 34, 0.22)",
      wallFill: "#3a2e22",
      wallStroke: "#1e160f",
      floorFill: "#f4ebd6",
      corridorFill: "#ede1c6",
      gridStroke: "rgba(92, 72, 48, 0.22)",
      shadowColor: "rgba(38, 25, 12, 0.22)",
      waterFill: "#8ab8bf",
      waterRipple: "rgba(255, 255, 255, 0.45)",
      pillarFill: "#8d8270",
      pillarStroke: "#2b2118",
      secretTint: "rgba(155, 59, 217, 0.13)",
      labelRoom: "#2a1c10",
      labelHalo: "rgba(244, 235, 214, 0.88)",
      badgeBg: "#2c2015",
      badgeText: "#f7ebd0",
      noteBg: "rgba(44, 32, 21, 0.9)",
      noteText: "#fbe8bd",
      noteBorder: "#c68e32",
    },
    blueprint: {
      name: "Old-School Blue",
      voidBg: "#2b6aa0",
      hatchColor: "rgba(235, 246, 255, 0.24)",
      wallFill: "#1a4a75",
      wallStroke: "#0f2e4c",
      floorFill: "#f2f8fd",
      corridorFill: "#e6f2fb",
      gridStroke: "rgba(43, 106, 160, 0.28)",
      shadowColor: "rgba(12, 42, 72, 0.22)",
      waterFill: "#8dc3eb",
      waterRipple: "rgba(255, 255, 255, 0.6)",
      pillarFill: "#5c94c2",
      pillarStroke: "#12385c",
      secretTint: "rgba(180, 90, 240, 0.15)",
      labelRoom: "#12385c",
      labelHalo: "rgba(242, 248, 253, 0.9)",
      badgeBg: "#1a4a75",
      badgeText: "#ffffff",
      noteBg: "rgba(18, 56, 92, 0.92)",
      noteText: "#e6f4ff",
      noteBorder: "#7ec0f2",
    },
    dark: {
      name: "Dark Stone VTT",
      voidBg: "#12151e",
      hatchColor: "rgba(125, 145, 185, 0.10)",
      wallFill: "#0a0c12",
      wallStroke: "#46516b",
      floorFill: "#2a303f",
      corridorFill: "#242937",
      gridStroke: "rgba(180, 198, 230, 0.12)",
      shadowColor: "rgba(0, 0, 0, 0.42)",
      waterFill: "#1d4a63",
      waterRipple: "rgba(130, 215, 245, 0.32)",
      pillarFill: "#535d73",
      pillarStroke: "#0a0c12",
      secretTint: "rgba(168, 85, 247, 0.16)",
      labelRoom: "#f3e5c3",
      labelHalo: "rgba(14, 17, 24, 0.85)",
      badgeBg: "#d49b38",
      badgeText: "#161106",
      noteBg: "rgba(18, 21, 30, 0.94)",
      noteText: "#f6dfaa",
      noteBorder: "#d49b38",
    },
  };

  const hatchPatternCache = {};

  function getCrosshatchPattern(ctx, themeKey) {
    if (hatchPatternCache[themeKey]) {
      return hatchPatternCache[themeKey];
    }
    const theme = THEMES[themeKey] || THEMES.parchment;
    const pCanvas = document.createElement("canvas");
    const s = 48;
    pCanvas.width = s;
    pCanvas.height = s;
    const pctx = pCanvas.getContext("2d");

    pctx.fillStyle = theme.voidBg;
    pctx.fillRect(0, 0, s, s);

    // Subtle Dyson-Logos-inspired alternating 3-line crosshatch clusters
    pctx.strokeStyle = theme.hatchColor;
    pctx.lineWidth = 1;
    const drawCluster = (cx, cy, vertical) => {
      for (let i = -1; i <= 1; i++) {
        pctx.beginPath();
        if (vertical) {
          pctx.moveTo(cx + i * 4, cy - 6);
          pctx.lineTo(cx + i * 4, cy + 6);
        } else {
          pctx.moveTo(cx - 6, cy + i * 4);
          pctx.lineTo(cx + 6, cy + i * 4);
        }
        pctx.stroke();
      }
    };
    drawCluster(12, 12, false);
    drawCluster(36, 12, true);
    drawCluster(12, 36, true);
    drawCluster(36, 36, false);

    const pat = ctx.createPattern(pCanvas, "repeat");
    hatchPatternCache[themeKey] = pat;
    return pat;
  }

  function isOpenTile(t) {
    return t === TILE_FLOOR || t === TILE_CORRIDOR || t === TILE_WATER || t === TILE_PILLAR;
  }

  function getEdgeAxis(x, y) {
    const halfX = Math.abs(x - Math.round(x)) > 0.25;
    const halfY = Math.abs(y - Math.round(y)) > 0.25;
    if (!halfX && halfY) return "horizontal";
    if (halfX && !halfY) return "vertical";
    return null;
  }

  function renderDungeon(ctx, dungeon, options) {
    if (!dungeon) return;
    const opts = options || {};
    const tileSize = opts.tileSize || 32;
    const themeKey = opts.theme || "parchment";
    const theme = THEMES[themeKey] || THEMES.parchment;
    const showGrid = opts.showGrid !== false;
    const dmView = opts.dmView !== false;
    const showScaleBar = opts.showScaleBar !== false;
    const selected = opts.selected || null; // { kind: 'artifact'|'label', id: string }
    const ghost = opts.ghost || null; // { kind: 'artifact', type, x, y, rotation }

    const mapW = dungeon.width * tileSize;
    const mapH = dungeon.height * tileSize;
    const tiles = dungeon.tiles;

    // 1. Exterior stone / crosshatch background
    ctx.save();
    ctx.fillStyle = getCrosshatchPattern(ctx, themeKey) || theme.voidBg;
    ctx.fillRect(0, 0, mapW, mapH);

    // 2. Floor drop-shadow offset onto walls/void
    ctx.fillStyle = theme.shadowColor;
    const shadowOff = Math.max(2, tileSize * 0.14);
    for (let y = 0; y < dungeon.height; y++) {
      const row = tiles[y];
      for (let x = 0; x < dungeon.width; x++) {
        if (isOpenTile(row[x])) {
          ctx.fillRect(x * tileSize + shadowOff, y * tileSize + shadowOff, tileSize, tileSize);
        }
      }
    }

    // 3. Walls (solid perimeter around rooms & corridors)
    ctx.fillStyle = theme.wallFill;
    for (let y = 0; y < dungeon.height; y++) {
      const row = tiles[y];
      for (let x = 0; x < dungeon.width; x++) {
        if (row[x] === TILE_WALL) {
          ctx.fillRect(x * tileSize, y * tileSize, tileSize, tileSize);
        }
      }
    }

    // 4. Open floor, corridors & water
    for (let y = 0; y < dungeon.height; y++) {
      const row = tiles[y];
      for (let x = 0; x < dungeon.width; x++) {
        const t = row[x];
        if (!isOpenTile(t)) continue;
        const px = x * tileSize;
        const py = y * tileSize;

        if (t === TILE_WATER) {
          ctx.fillStyle = theme.waterFill;
          ctx.fillRect(px, py, tileSize, tileSize);
          // Subtle ripple strokes
          ctx.strokeStyle = theme.waterRipple;
          ctx.lineWidth = Math.max(1, tileSize * 0.04);
          ctx.beginPath();
          ctx.moveTo(px + tileSize * 0.18, py + tileSize * 0.38);
          ctx.quadraticCurveTo(px + tileSize * 0.5, py + tileSize * 0.28, px + tileSize * 0.82, py + tileSize * 0.38);
          ctx.moveTo(px + tileSize * 0.24, py + tileSize * 0.68);
          ctx.quadraticCurveTo(px + tileSize * 0.55, py + tileSize * 0.58, px + tileSize * 0.86, py + tileSize * 0.68);
          ctx.stroke();
        } else {
          ctx.fillStyle = t === TILE_CORRIDOR ? theme.corridorFill : theme.floorFill;
          ctx.fillRect(px, py, tileSize, tileSize);
        }
      }
    }

    // 5. DM View tint over secret rooms
    if (dmView && Array.isArray(dungeon.rooms)) {
      ctx.fillStyle = theme.secretTint;
      for (const room of dungeon.rooms) {
        if (!room.is_secret) continue;
        for (let y = room.y; y < room.y + room.h; y++) {
          for (let x = room.x; x < room.x + room.w; x++) {
            if (tiles[y] && tiles[y][x] === TILE_FLOOR) {
              ctx.fillRect(x * tileSize, y * tileSize, tileSize, tileSize);
            }
          }
        }
      }
    }

    // 6. 5-foot floor gridlines
    if (showGrid) {
      ctx.strokeStyle = theme.gridStroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = 0; y < dungeon.height; y++) {
        const row = tiles[y];
        for (let x = 0; x < dungeon.width; x++) {
          if (!isOpenTile(row[x])) continue;
          const px = x * tileSize;
          const py = y * tileSize;
          ctx.rect(px + 0.5, py + 0.5, tileSize, tileSize);
        }
      }
      ctx.stroke();
    }

    // 7. Crisp inner wall edges separating walkable floor from rock/walls
    ctx.strokeStyle = theme.wallStroke;
    ctx.lineWidth = Math.max(2, tileSize * 0.085);
    ctx.lineCap = "square";
    ctx.beginPath();
    for (let y = 0; y < dungeon.height; y++) {
      for (let x = 0; x < dungeon.width; x++) {
        if (!isOpenTile(tiles[y][x])) continue;
        const px = x * tileSize;
        const py = y * tileSize;
        if (y === 0 || !isOpenTile(tiles[y - 1][x])) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + tileSize, py);
        }
        if (y === dungeon.height - 1 || !isOpenTile(tiles[y + 1][x])) {
          ctx.moveTo(px, py + tileSize);
          ctx.lineTo(px + tileSize, py + tileSize);
        }
        if (x === 0 || !isOpenTile(tiles[y][x - 1])) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + tileSize);
        }
        if (x === dungeon.width - 1 || !isOpenTile(tiles[y][x + 1])) {
          ctx.moveTo(px + tileSize, py);
          ctx.lineTo(px + tileSize, py + tileSize);
        }
      }
    }
    ctx.stroke();

    // 8. Carved Stone Pillars
    for (let y = 0; y < dungeon.height; y++) {
      for (let x = 0; x < dungeon.width; x++) {
        if (tiles[y][x] !== TILE_PILLAR) continue;
        const cx = (x + 0.5) * tileSize;
        const cy = (y + 0.5) * tileSize;
        const r = tileSize * 0.34;
        // Shadow
        ctx.fillStyle = theme.shadowColor;
        ctx.beginPath();
        ctx.arc(cx + tileSize * 0.07, cy + tileSize * 0.07, r, 0, Math.PI * 2);
        ctx.fill();
        // Pillar body
        ctx.fillStyle = theme.pillarFill;
        ctx.strokeStyle = theme.pillarStroke;
        ctx.lineWidth = Math.max(1.5, tileSize * 0.06);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 9. Artifacts
    const artifacts = dungeon.artifacts || [];
    for (const art of artifacts) {
      if (!dmView && art.dm_only) continue;
      const cx = (art.x + 0.5) * tileSize;
      const cy = (art.y + 0.5) * tileSize;
      const isSelected = selected && selected.kind === "artifact" && selected.id === art.id;

      ctx.save();
      ctx.translate(cx, cy);
      if (isSelected) {
        const edgeAxis = getEdgeAxis(art.x, art.y);
        ctx.fillStyle = "rgba(212, 155, 56, 0.25)";
        ctx.strokeStyle = "#f2b84b";
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (edgeAxis === "horizontal") {
          ctx.roundRect(-tileSize * 0.52, -tileSize * 0.30, tileSize * 1.04, tileSize * 0.60, 4);
        } else if (edgeAxis === "vertical") {
          ctx.roundRect(-tileSize * 0.30, -tileSize * 0.52, tileSize * 0.60, tileSize * 1.04, 4);
        } else {
          ctx.roundRect(-tileSize * 0.52, -tileSize * 0.52, tileSize * 1.04, tileSize * 1.04, 5);
        }
        ctx.fill();
        ctx.stroke();
      }

      ctx.rotate(((art.rotation || 0) * Math.PI) / 180);
      global.DungeonIcons.drawArtifactSymbol(ctx, art.type, tileSize * 0.94, { theme: themeKey });
      ctx.restore();

      // Optional short artifact tag underneath
      if (art.label && art.label.trim()) {
        ctx.save();
        ctx.font = `600 ${Math.max(9, Math.round(tileSize * 0.3))}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.lineWidth = 3;
        ctx.strokeStyle = theme.labelHalo;
        ctx.strokeText(art.label.trim(), cx, cy + tileSize * 0.42);
        ctx.fillStyle = theme.labelRoom;
        ctx.fillText(art.label.trim(), cx, cy + tileSize * 0.42);
        ctx.restore();
      }

      // Subtle DM note indicator pip in DM view
      if (dmView && art.note && art.note.trim()) {
        ctx.save();
        ctx.fillStyle = "#e0a538";
        ctx.strokeStyle = "#18120a";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx + tileSize * 0.36, cy - tileSize * 0.36, Math.max(2.6, tileSize * 0.095), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 10. Labels (Room names, Area Number Badges, DM Callout Notes)
    const labels = dungeon.labels || [];
    for (const lbl of labels) {
      if (!dmView && lbl.dm_only) continue;
      const lx = lbl.x * tileSize;
      const ly = lbl.y * tileSize;
      const isSelected = selected && selected.kind === "label" && selected.id === lbl.id;
      drawMapLabel(ctx, lbl, lx, ly, tileSize, theme, isSelected);
    }

    // 11. Ghost placement preview
    if (ghost && ghost.kind === "artifact") {
      const gx = (ghost.x + 0.5) * tileSize;
      const gy = (ghost.y + 0.5) * tileSize;
      const edgeAxis = getEdgeAxis(ghost.x, ghost.y);
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.translate(gx, gy);
      ctx.strokeStyle = "#f2b84b";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      if (edgeAxis === "horizontal") {
        ctx.strokeRect(-tileSize * 0.50, -tileSize * 0.26, tileSize * 1.00, tileSize * 0.52);
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-tileSize * 0.50, 0);
        ctx.lineTo(tileSize * 0.50, 0);
        ctx.stroke();
      } else if (edgeAxis === "vertical") {
        ctx.strokeRect(-tileSize * 0.26, -tileSize * 0.50, tileSize * 0.52, tileSize * 1.00);
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -tileSize * 0.50);
        ctx.lineTo(0, tileSize * 0.50);
        ctx.stroke();
      } else {
        ctx.strokeRect(-tileSize * 0.48, -tileSize * 0.48, tileSize * 0.96, tileSize * 0.96);
        ctx.setLineDash([]);
      }
      ctx.rotate(((ghost.rotation || 0) * Math.PI) / 180);
      global.DungeonIcons.drawArtifactSymbol(ctx, ghost.type, tileSize * 0.94, { theme: themeKey });
      ctx.restore();
    }

    // 12. Cartouche title & 5-ft scale bar
    if (showScaleBar) {
      drawCartouche(ctx, dungeon, mapW, mapH, tileSize, theme, dmView);
    }

    ctx.restore();
  }

  function drawMapLabel(ctx, lbl, x, y, tileSize, theme, isSelected) {
    const scaleFactor = tileSize / 32;
    const fontSize = Math.max(9, Math.round((lbl.font_size || 13) * scaleFactor));
    const text = (lbl.text || "").trim();
    if (!text) return;

    ctx.save();
    if (lbl.style === "number") {
      const r = Math.max(9, fontSize * 0.85);
      ctx.fillStyle = theme.badgeBg;
      ctx.strokeStyle = isSelected ? "#f2b84b" : theme.labelHalo;
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.badgeText;
      ctx.font = `700 ${fontSize}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x, y + 0.5);
    } else if (lbl.style === "note") {
      ctx.font = `600 ${Math.max(9, fontSize - 1)}px sans-serif`;
      const metrics = ctx.measureText(text);
      const padX = 7 * scaleFactor;
      const padY = 4 * scaleFactor;
      const bw = metrics.width + padX * 2;
      const bh = fontSize + padY * 2;

      ctx.fillStyle = theme.noteBg;
      ctx.strokeStyle = isSelected ? "#fff2c6" : theme.noteBorder;
      ctx.lineWidth = isSelected ? 2 : 1.2;
      ctx.beginPath();
      ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, 4 * scaleFactor);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.noteText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x, y + 0.5);
    } else {
      // Room Title
      ctx.font = `700 ${fontSize}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (isSelected) {
        const w = ctx.measureText(text).width + 12;
        const h = fontSize + 8;
        ctx.fillStyle = "rgba(212, 155, 56, 0.24)";
        ctx.strokeStyle = "#f2b84b";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x - w / 2, y - h / 2, w, h, 4);
        ctx.fill();
        ctx.stroke();
      }
      ctx.lineWidth = Math.max(2.5, 3.2 * scaleFactor);
      ctx.strokeStyle = theme.labelHalo;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = theme.labelRoom;
      ctx.fillText(text, x, y);
    }
    ctx.restore();
  }

  function drawCartouche(ctx, dungeon, mapW, mapH, tileSize, theme, dmView) {
    const pad = Math.max(10, tileSize * 0.4);
    const meta = dungeon.metadata || {};
    const title = `${meta.archetype_name || dungeon.archetype} — ${meta.size_name || dungeon.size}`;
    const sub = `1 square = 5 ft  •  Seed #${dungeon.seed}${dmView ? "  •  DM Map" : "  •  Player Map"}`;

    ctx.save();
    ctx.font = `700 ${Math.max(12, Math.round(tileSize * 0.45))}px Georgia, serif`;
    const w1 = ctx.measureText(title).width;
    ctx.font = `500 ${Math.max(10, Math.round(tileSize * 0.32))}px sans-serif`;
    const w2 = ctx.measureText(sub).width;
    const boxW = Math.max(w1, w2) + 24;
    const boxH = Math.max(40, tileSize * 1.35);

    ctx.fillStyle = theme.noteBg;
    ctx.strokeStyle = theme.noteBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pad, pad, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.noteText;
    ctx.font = `700 ${Math.max(12, Math.round(tileSize * 0.45))}px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(title, pad + 12, pad + 8);

    ctx.globalAlpha = 0.8;
    ctx.font = `500 ${Math.max(10, Math.round(tileSize * 0.32))}px sans-serif`;
    ctx.fillText(sub, pad + 12, pad + 10 + Math.max(14, tileSize * 0.5));
    ctx.restore();
  }

  global.DungeonRenderer = {
    THEMES,
    getEdgeAxis,
    renderDungeon,
  };
})(window);
