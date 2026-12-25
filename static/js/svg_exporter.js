/* Pure vector SVG exporter for Dungeon Forge D&D overhead cartography. */

(function (global) {
  "use strict";

  const TILE_VOID = 0;
  const TILE_FLOOR = 1;
  const TILE_WALL = 2;
  const TILE_CORRIDOR = 3;
  const TILE_WATER = 4;
  const TILE_PILLAR = 5;

  let measureCtx = null;

  function getThemes() {
    if (global.DungeonRenderer && global.DungeonRenderer.THEMES) {
      return global.DungeonRenderer.THEMES;
    }
    return {};
  }

  function isOpenTile(t) {
    return t === TILE_FLOOR || t === TILE_CORRIDOR || t === TILE_WATER || t === TILE_PILLAR;
  }

  function fmt(n) {
    const rounded = Number(n.toFixed(2));
    return Object.is(rounded, -0) ? "0" : String(rounded);
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function parseColor(cssColor) {
    const str = String(cssColor || "#000000").trim();
    const m = str.match(
      /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i
    );
    if (m) {
      return {
        color: `rgb(${m[1]},${m[2]},${m[3]})`,
        opacity: Math.max(0, Math.min(1, parseFloat(m[4]))),
      };
    }
    return { color: str, opacity: 1 };
  }

  function fillAttrs(cssColor) {
    const { color, opacity } = parseColor(cssColor);
    if (opacity < 1) {
      return `fill="${escapeXml(color)}" fill-opacity="${fmt(opacity)}"`;
    }
    return `fill="${escapeXml(color)}"`;
  }

  function strokeAttrs(cssColor) {
    const { color, opacity } = parseColor(cssColor);
    if (opacity < 1) {
      return `stroke="${escapeXml(color)}" stroke-opacity="${fmt(opacity)}"`;
    }
    return `stroke="${escapeXml(color)}"`;
  }

  function measureTextWidth(text, fontSpec, fontSize) {
    if (typeof document !== "undefined" && document.createElement) {
      if (!measureCtx) {
        const c = document.createElement("canvas");
        measureCtx = c.getContext ? c.getContext("2d") : null;
      }
      if (measureCtx) {
        measureCtx.font = fontSpec;
        return measureCtx.measureText(text).width;
      }
    }
    // Deterministic fallback for headless/non-DOM environments
    return String(text).length * fontSize * 0.58;
  }

  function svgArcPath(cx, cy, r, startAngle, endAngle) {
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    return `M${fmt(x1)} ${fmt(y1)}A${fmt(r)} ${fmt(r)} 0 ${largeArc} 1 ${fmt(x2)} ${fmt(y2)}`;
  }

  function buildTileRunsPath(width, height, tileSize, offsetX, offsetY, predicate) {
    const parts = [];
    for (let y = 0; y < height; y++) {
      let x = 0;
      while (x < width) {
        if (!predicate(x, y)) {
          x++;
          continue;
        }
        const startX = x;
        while (x < width && predicate(x, y)) {
          x++;
        }
        const px = startX * tileSize + offsetX;
        const py = y * tileSize + offsetY;
        const w = (x - startX) * tileSize;
        parts.push(`M${fmt(px)} ${fmt(py)}h${fmt(w)}v${fmt(tileSize)}h${fmt(-w)}Z`);
      }
    }
    return parts.join("");
  }

  function buildMergedSegmentsPath(hMap, vMap, tileSize, offset) {
    const parts = [];
    const hKeys = Array.from(hMap.keys()).sort((a, b) => a - b);
    for (const rowY of hKeys) {
      const xs = Array.from(hMap.get(rowY)).sort((a, b) => a - b);
      let i = 0;
      while (i < xs.length) {
        const start = xs[i];
        let end = start + 1;
        while (i + 1 < xs.length && xs[i + 1] === end) {
          i++;
          end++;
        }
        const px = start * tileSize + offset;
        const py = rowY * tileSize + offset;
        parts.push(`M${fmt(px)} ${fmt(py)}h${fmt((end - start) * tileSize)}`);
        i++;
      }
    }

    const vKeys = Array.from(vMap.keys()).sort((a, b) => a - b);
    for (const colX of vKeys) {
      const ys = Array.from(vMap.get(colX)).sort((a, b) => a - b);
      let i = 0;
      while (i < ys.length) {
        const start = ys[i];
        let end = start + 1;
        while (i + 1 < ys.length && ys[i + 1] === end) {
          i++;
          end++;
        }
        const px = colX * tileSize + offset;
        const py = start * tileSize + offset;
        parts.push(`M${fmt(px)} ${fmt(py)}v${fmt((end - start) * tileSize)}`);
        i++;
      }
    }
    return parts.join("");
  }

  function addMapEdge(map, key, val) {
    let set = map.get(key);
    if (!set) {
      set = new Set();
      map.set(key, set);
    }
    set.add(val);
  }

  function renderArtifactSymbolSvg(type, size, themeKey) {
    const s = size;
    const half = s / 2;
    const isDark = themeKey === "dark";
    const isBlue = themeKey === "blueprint";

    const stroke = isBlue ? "#11385c" : isDark ? "#0d1017" : "#24190e";
    const wood = isBlue ? "#a6cde8" : isDark ? "#8d633d" : "#9c6b3b";
    const woodDark = isBlue ? "#6ea6cf" : isDark ? "#664326" : "#6b4423";
    const stone = isBlue ? "#d7ebf9" : isDark ? "#7d879b" : "#b9b09f";
    const stoneDark = isBlue ? "#8ab4d6" : isDark ? "#525b6e" : "#807766";
    const metal = isBlue ? "#36658c" : isDark ? "#9aa7bd" : "#5e656e";
    const brass = isBlue ? "#d9edf7" : "#d9a742";
    const hazard = "#d63b36";
    const secretColor = isBlue ? "#1d4f7a" : "#9b3bd9";
    const lw = Math.max(1.1, s * 0.055);

    const els = [];
    const rectEl = (x, y, w, h, fill, strokeColor, strokeW) => {
      const f = fill ? fillAttrs(fill) : 'fill="none"';
      const st = strokeColor
        ? `${strokeAttrs(strokeColor)} stroke-width="${fmt(strokeW != null ? strokeW : lw)}"`
        : 'stroke="none"';
      return `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" ${f} ${st}/>`;
    };

    switch (type) {
      case "door": {
        const barH = s * 0.24;
        const arcColor = isDark ? "rgba(220,228,245,0.35)" : "rgba(45,35,20,0.35)";
        const arcD = svgArcPath(-s * 0.34, 0, s * 0.64, 0, Math.PI * 0.45);
        els.push(
          `<path d="${arcD}" fill="none" ${strokeAttrs(arcColor)} stroke-width="${fmt(Math.max(0.9, lw * 0.75))}" stroke-dasharray="${fmt(s * 0.08)} ${fmt(s * 0.08)}"/>`
        );
        els.push(rectEl(-s * 0.36, -barH / 2, s * 0.72, barH, wood, stroke, lw));
        els.push(rectEl(-s * 0.45, -barH * 0.85, s * 0.13, barH * 1.7, metal, stroke, lw));
        els.push(rectEl(s * 0.32, -barH * 0.85, s * 0.13, barH * 1.7, metal, stroke, lw));
        els.push(
          `<circle cx="${fmt(s * 0.2)}" cy="0" r="${fmt(s * 0.065)}" ${fillAttrs(brass)} stroke="none"/>`
        );
        break;
      }

      case "secret_door": {
        els.push(
          `<line x1="${fmt(-s * 0.46)}" y1="0" x2="${fmt(s * 0.46)}" y2="0" ${strokeAttrs(secretColor)} stroke-width="${fmt(Math.max(1.3, lw * 1.1))}" stroke-dasharray="${fmt(s * 0.12)} ${fmt(s * 0.09)}"/>`
        );
        els.push(
          `<circle cx="0" cy="0" r="${fmt(s * 0.32)}" ${fillAttrs(isDark ? "#231a30" : "#f7eefc")} ${strokeAttrs(secretColor)} stroke-width="${fmt(Math.max(1.4, lw * 1.15))}"/>`
        );
        els.push(
          `<text x="0" y="${fmt(s * 0.03)}" font-family="Georgia, serif" font-weight="800" font-size="${Math.round(s * 0.46)}" text-anchor="middle" dominant-baseline="central" ${fillAttrs(secretColor)} stroke="none">S</text>`
        );
        break;
      }

      case "trapdoor": {
        const box = s * 0.72;
        const r = box / 2;
        const inner = box * 0.82;
        els.push(rectEl(-r, -r, box, box, woodDark, stroke, lw));
        els.push(rectEl(-inner / 2, -inner / 2, inner, inner, wood, stroke, lw));
        const plankLw = Math.max(0.8, lw * 0.7);
        els.push(
          `<path d="M${fmt(-inner / 2)} ${fmt(-inner / 6)}h${fmt(inner)}M${fmt(-inner / 2)} ${fmt(inner / 6)}h${fmt(inner)}" fill="none" ${strokeAttrs(woodDark)} stroke-width="${fmt(plankLw)}"/>`
        );
        const hingeLw = Math.max(0.9, lw * 0.75);
        els.push(rectEl(-r, -r * 0.65, s * 0.16, s * 0.12, metal, stroke, hingeLw));
        els.push(rectEl(-r, r * 0.65 - s * 0.12, s * 0.16, s * 0.12, metal, stroke, hingeLw));
        els.push(
          `<circle cx="${fmt(r * 0.42)}" cy="0" r="${fmt(s * 0.11)}" fill="none" ${strokeAttrs(metal)} stroke-width="${fmt(Math.max(1.3, lw))}"/>`
        );
        break;
      }

      case "chest": {
        const w = s * 0.74;
        const h = s * 0.52;
        const bw = w * 0.12;
        els.push(rectEl(-w / 2, -h / 2, w, h, wood, stroke, lw));
        els.push(rectEl(-w / 2 + lw, -h * 0.15, w - lw * 2, h * 0.24, "rgba(255,255,255,0.16)", null));
        els.push(rectEl(-w * 0.34, -h / 2, bw, h, metal, stroke, lw));
        els.push(rectEl(w * 0.34 - bw, -h / 2, bw, h, metal, stroke, lw));
        els.push(rectEl(-s * 0.08, h / 2 - s * 0.12, s * 0.16, s * 0.14, brass, stroke, lw));
        break;
      }

      case "bed": {
        const w = s * 0.62;
        const h = s * 0.84;
        const pad = s * 0.055;
        els.push(rectEl(-w / 2, -h / 2, w, h, woodDark, stroke, lw));
        els.push(rectEl(-w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2, isBlue ? "#eef6fc" : "#e8e0cf", null));
        els.push(
          rectEl(
            -w * 0.34,
            -h * 0.4,
            w * 0.68,
            h * 0.2,
            "#ffffff",
            isBlue ? "#6ea6cf" : "#8c8270",
            Math.max(0.8, lw * 0.7)
          )
        );
        els.push(
          rectEl(
            -w / 2 + pad,
            -h * 0.08,
            w - pad * 2,
            h * 0.52,
            isBlue ? "#5b92bd" : isDark ? "#7a3939" : "#9e433c",
            stroke,
            lw * 0.8
          )
        );
        els.push(
          rectEl(
            -w / 2 + pad,
            -h * 0.14,
            w - pad * 2,
            h * 0.08,
            isBlue ? "#cde3f5" : "#d8ccb6",
            null
          )
        );
        break;
      }

      case "chair": {
        const w = s * 0.52;
        const h = s * 0.5;
        els.push(rectEl(-w / 2, -h / 2 + s * 0.05, w, h * 0.85, wood, stroke, lw));
        els.push(rectEl(-w * 0.55, -h / 2 - s * 0.06, w * 1.1, s * 0.14, woodDark, stroke, lw));
        break;
      }

      case "table": {
        const w = s * 0.88;
        const h = s * 0.62;
        els.push(rectEl(-w / 2, -h / 2, w, h, wood, stroke, lw));
        const plankLw = Math.max(0.8, lw * 0.7);
        els.push(
          `<path d="M${fmt(-w / 2 + lw)} ${fmt(-h * 0.16)}L${fmt(w / 2 - lw)} ${fmt(-h * 0.16)}M${fmt(-w / 2 + lw)} ${fmt(h * 0.16)}L${fmt(w / 2 - lw)} ${fmt(h * 0.16)}" fill="none" ${strokeAttrs(woodDark)} stroke-width="${fmt(plankLw)}"/>`
        );
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            els.push(
              `<circle cx="${fmt(sx * (w / 2 - s * 0.09))}" cy="${fmt(sy * (h / 2 - s * 0.09))}" r="${fmt(s * 0.032)}" ${fillAttrs(woodDark)} stroke="none"/>`
            );
          }
        }
        break;
      }

      case "sarcophagus": {
        const topW = s * 0.42;
        const midW = s * 0.58;
        const botW = s * 0.34;
        const hh = s * 0.44;
        const outerPts = [
          [-topW / 2, -hh],
          [topW / 2, -hh],
          [midW / 2, -hh * 0.32],
          [botW / 2, hh],
          [-botW / 2, hh],
          [-midW / 2, -hh * 0.32],
        ]
          .map(([px, py]) => `${fmt(px)},${fmt(py)}`)
          .join(" ");
        els.push(
          `<polygon points="${outerPts}" ${fillAttrs(stone)} ${strokeAttrs(stroke)} stroke-width="${fmt(lw)}"/>`
        );

        const innerPts = [
          [-topW * 0.3, -hh * 0.72],
          [topW * 0.3, -hh * 0.72],
          [midW * 0.32, -hh * 0.25],
          [botW * 0.26, hh * 0.72],
          [-botW * 0.26, hh * 0.72],
          [-midW * 0.32, -hh * 0.25],
        ]
          .map(([px, py]) => `${fmt(px)},${fmt(py)}`)
          .join(" ");
        els.push(
          `<polygon points="${innerPts}" fill="none" ${strokeAttrs(stoneDark)} stroke-width="${fmt(Math.max(0.9, lw * 0.8))}"/>`
        );

        els.push(
          `<path d="M0 ${fmt(-hh * 0.55)}L0 ${fmt(hh * 0.52)}M${fmt(-midW * 0.22)} ${fmt(-hh * 0.18)}L${fmt(midW * 0.22)} ${fmt(-hh * 0.18)}" fill="none" ${strokeAttrs(stroke)} stroke-width="${fmt(Math.max(1.0, lw * 0.85))}"/>`
        );
        break;
      }

      case "deadly_trap": {
        const r = s * 0.38;
        const trapFill = isDark ? "rgba(214, 59, 54, 0.26)" : "rgba(214, 59, 54, 0.18)";
        const trapLw = Math.max(1.3, lw * 1.1);
        const pts = `0,${fmt(-r)} ${fmt(r)},0 0,${fmt(r)} ${fmt(-r)},0`;
        els.push(
          `<polygon points="${pts}" ${fillAttrs(trapFill)} ${strokeAttrs(hazard)} stroke-width="${fmt(trapLw)}"/>`
        );
        els.push(
          `<path d="M${fmt(-r * 0.72)} ${fmt(-r * 0.72)}L${fmt(r * 0.72)} ${fmt(r * 0.72)}M${fmt(r * 0.72)} ${fmt(-r * 0.72)}L${fmt(-r * 0.72)} ${fmt(r * 0.72)}" fill="none" ${strokeAttrs(hazard)} stroke-width="${fmt(trapLw)}"/>`
        );
        els.push(
          `<circle cx="0" cy="0" r="${fmt(s * 0.11)}" ${fillAttrs(hazard)} stroke="none"/>`
        );
        break;
      }

      case "chains": {
        const chainStroke = isDark ? "#b8c4d9" : "#3a404a";
        const chainLw = Math.max(1.3, lw * 1.05);
        els.push(rectEl(-s * 0.14, -half + s * 0.08, s * 0.28, s * 0.11, metal, chainStroke, chainLw));

        const strands = [
          [
            { x: -s * 0.08, y: -s * 0.22, a: 0.3 },
            { x: -s * 0.17, y: -s * 0.05, a: 0.25 },
            { x: -s * 0.22, y: s * 0.12, a: 0.15 },
          ],
          [
            { x: s * 0.08, y: -s * 0.22, a: -0.3 },
            { x: s * 0.17, y: -s * 0.05, a: -0.25 },
            { x: s * 0.22, y: s * 0.12, a: -0.15 },
          ],
        ];
        for (const strand of strands) {
          for (const link of strand) {
            const deg = (link.a * 180) / Math.PI;
            els.push(
              `<ellipse cx="0" cy="0" rx="${fmt(s * 0.055)}" ry="${fmt(s * 0.095)}" transform="translate(${fmt(link.x)},${fmt(link.y)}) rotate(${fmt(deg)})" fill="none" ${strokeAttrs(chainStroke)} stroke-width="${fmt(chainLw)}"/>`
            );
          }
        }
        for (const sx of [-s * 0.22, s * 0.22]) {
          const d = svgArcPath(sx, s * 0.28, s * 0.11, 0.25 * Math.PI, 1.9 * Math.PI);
          els.push(
            `<path d="${d}" fill="none" ${strokeAttrs(chainStroke)} stroke-width="${fmt(chainLw)}"/>`
          );
        }
        break;
      }

      default: {
        els.push(
          `<circle cx="0" cy="0" r="${fmt(s * 0.25)}" ${fillAttrs(brass)} stroke="none"/>`
        );
      }
    }

    return `<g stroke-linejoin="round" stroke-linecap="round">${els.join("")}</g>`;
  }

  function renderLabelSvg(lbl, tileSize, theme) {
    const text = (lbl.text || "").trim();
    if (!text) return "";

    const x = lbl.x * tileSize;
    const y = lbl.y * tileSize;
    const scaleFactor = tileSize / 32;
    const fontSize = Math.max(9, Math.round((lbl.font_size || 13) * scaleFactor));
    const escaped = escapeXml(text);

    if (lbl.style === "number") {
      const r = Math.max(9, fontSize * 0.85);
      return (
        `<g>` +
        `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(r)}" ${fillAttrs(theme.badgeBg)} ${strokeAttrs(theme.labelHalo)} stroke-width="1.5"/>` +
        `<text x="${fmt(x)}" y="${fmt(y + 0.5)}" font-family="Georgia, serif" font-weight="700" font-size="${fontSize}" text-anchor="middle" dominant-baseline="central" ${fillAttrs(theme.badgeText)}>${escaped}</text>` +
        `</g>`
      );
    }

    if (lbl.style === "note") {
      const noteFontSize = Math.max(9, fontSize - 1);
      const fontSpec = `600 ${noteFontSize}px sans-serif`;
      const textW = measureTextWidth(text, fontSpec, noteFontSize);
      const padX = 7 * scaleFactor;
      const padY = 4 * scaleFactor;
      const bw = textW + padX * 2;
      const bh = fontSize + padY * 2;
      const rx = 4 * scaleFactor;
      return (
        `<g>` +
        `<rect x="${fmt(x - bw / 2)}" y="${fmt(y - bh / 2)}" width="${fmt(bw)}" height="${fmt(bh)}" rx="${fmt(rx)}" ry="${fmt(rx)}" ${fillAttrs(theme.noteBg)} ${strokeAttrs(theme.noteBorder)} stroke-width="1.2"/>` +
        `<text x="${fmt(x)}" y="${fmt(y + 0.5)}" font-family="sans-serif" font-weight="600" font-size="${noteFontSize}" text-anchor="middle" dominant-baseline="central" ${fillAttrs(theme.noteText)}>${escaped}</text>` +
        `</g>`
      );
    }

    // Room Title
    const haloWidth = Math.max(2.5, 3.2 * scaleFactor);
    return (
      `<text x="${fmt(x)}" y="${fmt(y)}" font-family="Georgia, serif" font-weight="700" font-size="${fontSize}" text-anchor="middle" dominant-baseline="central" paint-order="stroke fill" stroke-linejoin="round" ${strokeAttrs(theme.labelHalo)} stroke-width="${fmt(haloWidth)}" ${fillAttrs(theme.labelRoom)}>${escaped}</text>`
    );
  }

  function renderCartoucheSvg(dungeon, tileSize, theme, dmView) {
    const pad = Math.max(10, tileSize * 0.4);
    const meta = dungeon.metadata || {};
    const title = `${meta.archetype_name || dungeon.archetype || "Dungeon"} — ${meta.size_name || dungeon.size || ""}`.trim();
    const sub = `1 square = 5 ft  •  Seed #${dungeon.seed}${dmView ? "  •  DM Map" : "  •  Player Map"}`;

    const titleSize = Math.max(12, Math.round(tileSize * 0.45));
    const subSize = Math.max(10, Math.round(tileSize * 0.32));
    const w1 = measureTextWidth(title, `700 ${titleSize}px Georgia, serif`, titleSize);
    const w2 = measureTextWidth(sub, `500 ${subSize}px sans-serif`, subSize);
    const boxW = Math.max(w1, w2) + 24;
    const boxH = Math.max(40, tileSize * 1.35);

    const subTextColor = parseColor(theme.noteText);
    const subOpacity = subTextColor.opacity * 0.8;

    return (
      `<g id="layer-cartouche">` +
      `<rect x="${fmt(pad)}" y="${fmt(pad)}" width="${fmt(boxW)}" height="${fmt(boxH)}" rx="6" ry="6" ${fillAttrs(theme.noteBg)} ${strokeAttrs(theme.noteBorder)} stroke-width="1.5"/>` +
      `<text x="${fmt(pad + 12)}" y="${fmt(pad + 8)}" font-family="Georgia, serif" font-weight="700" font-size="${titleSize}" text-anchor="start" dominant-baseline="hanging" ${fillAttrs(theme.noteText)}>${escapeXml(title)}</text>` +
      `<text x="${fmt(pad + 12)}" y="${fmt(pad + 10 + Math.max(14, tileSize * 0.5))}" font-family="sans-serif" font-weight="500" font-size="${subSize}" text-anchor="start" dominant-baseline="hanging" fill="${escapeXml(subTextColor.color)}" fill-opacity="${fmt(subOpacity)}">${escapeXml(sub)}</text>` +
      `</g>`
    );
  }

  function renderDungeonToSVG(dungeon, options) {
    if (!dungeon) return "";
    const opts = options || {};
    const tileSize = opts.tileSize || 40;
    const themes = getThemes();
    const themeKey = opts.theme || "parchment";
    const theme = themes[themeKey] || themes.parchment || {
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
    };
    const showGrid = opts.showGrid !== false;
    const dmView = opts.dmView !== false;
    const showScaleBar = opts.showScaleBar !== false;

    const width = dungeon.width;
    const height = dungeon.height;
    const mapW = width * tileSize;
    const mapH = height * tileSize;
    const tiles = dungeon.tiles || [];

    const chunks = [];
    chunks.push('<?xml version="1.0" encoding="UTF-8"?>');
    chunks.push(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(mapW)}" height="${fmt(mapH)}" viewBox="0 0 ${fmt(mapW)} ${fmt(mapH)}">`
    );

    // Defs: Dyson-Logos-inspired alternating 3-line crosshatch pattern
    const hatchLines = [
      // Cluster (12, 12) horizontal
      "M6 8h12M6 12h12M6 16h12",
      // Cluster (36, 12) vertical
      "M32 6v12M36 6v12M40 6v12",
      // Cluster (12, 36) vertical
      "M8 30v12M12 30v12M16 30v12",
      // Cluster (36, 36) horizontal
      "M30 32h12M30 36h12M30 40h12",
    ].join("");
    chunks.push(
      `<defs>` +
        `<pattern id="dungeon-crosshatch" width="48" height="48" patternUnits="userSpaceOnUse">` +
        `<rect width="48" height="48" ${fillAttrs(theme.voidBg)}/>` +
        `<path d="${hatchLines}" fill="none" ${strokeAttrs(theme.hatchColor)} stroke-width="1"/>` +
        `</pattern>` +
        `</defs>`
    );

    // 1. Exterior stone / crosshatch background
    chunks.push(
      `<g id="layer-background">` +
        `<rect x="0" y="0" width="${fmt(mapW)}" height="${fmt(mapH)}" fill="url(#dungeon-crosshatch)"/>` +
        `</g>`
    );

    // 2. Floor drop-shadow offset onto walls/void
    const shadowOff = Math.max(2, tileSize * 0.14);
    const shadowPath = buildTileRunsPath(width, height, tileSize, shadowOff, shadowOff, (x, y) =>
      isOpenTile(tiles[y] && tiles[y][x])
    );
    if (shadowPath) {
      chunks.push(
        `<g id="layer-shadows" shape-rendering="crispEdges"><path d="${shadowPath}" ${fillAttrs(theme.shadowColor)}/></g>`
      );
    }

    // 3. Walls
    const wallPath = buildTileRunsPath(
      width,
      height,
      tileSize,
      0,
      0,
      (x, y) => tiles[y] && tiles[y][x] === TILE_WALL
    );
    if (wallPath) {
      chunks.push(
        `<g id="layer-walls" shape-rendering="crispEdges"><path d="${wallPath}" ${fillAttrs(theme.wallFill)}/></g>`
      );
    }

    // 4. Open floor, corridors & water
    const floorLayer = [];
    const floorPath = buildTileRunsPath(
      width,
      height,
      tileSize,
      0,
      0,
      (x, y) => tiles[y] && (tiles[y][x] === TILE_FLOOR || tiles[y][x] === TILE_PILLAR)
    );
    if (floorPath) {
      floorLayer.push(`<path d="${floorPath}" ${fillAttrs(theme.floorFill)} shape-rendering="crispEdges"/>`);
    }

    const corridorPath = buildTileRunsPath(
      width,
      height,
      tileSize,
      0,
      0,
      (x, y) => tiles[y] && tiles[y][x] === TILE_CORRIDOR
    );
    if (corridorPath) {
      floorLayer.push(
        `<path d="${corridorPath}" ${fillAttrs(theme.corridorFill)} shape-rendering="crispEdges"/>`
      );
    }

    const waterPath = buildTileRunsPath(
      width,
      height,
      tileSize,
      0,
      0,
      (x, y) => tiles[y] && tiles[y][x] === TILE_WATER
    );
    if (waterPath) {
      floorLayer.push(`<path d="${waterPath}" ${fillAttrs(theme.waterFill)} shape-rendering="crispEdges"/>`);
      const ripples = [];
      for (let y = 0; y < height; y++) {
        const row = tiles[y];
        for (let x = 0; x < width; x++) {
          if (row[x] !== TILE_WATER) continue;
          const px = x * tileSize;
          const py = y * tileSize;
          ripples.push(
            `M${fmt(px + tileSize * 0.18)} ${fmt(py + tileSize * 0.38)}Q${fmt(px + tileSize * 0.5)} ${fmt(py + tileSize * 0.28)} ${fmt(px + tileSize * 0.82)} ${fmt(py + tileSize * 0.38)}` +
              `M${fmt(px + tileSize * 0.24)} ${fmt(py + tileSize * 0.68)}Q${fmt(px + tileSize * 0.55)} ${fmt(py + tileSize * 0.58)} ${fmt(px + tileSize * 0.86)} ${fmt(py + tileSize * 0.68)}`
          );
        }
      }
      if (ripples.length > 0) {
        floorLayer.push(
          `<path d="${ripples.join("")}" fill="none" ${strokeAttrs(theme.waterRipple)} stroke-width="${fmt(Math.max(1, tileSize * 0.04))}" stroke-linecap="round"/>`
        );
      }
    }

    if (floorLayer.length > 0) {
      chunks.push(`<g id="layer-floors">${floorLayer.join("")}</g>`);
    }

    // 5. DM View tint over secret rooms
    if (dmView && Array.isArray(dungeon.rooms)) {
      const secretCoords = new Set();
      for (const room of dungeon.rooms) {
        if (!room.is_secret) continue;
        for (let y = room.y; y < room.y + room.h; y++) {
          for (let x = room.x; x < room.x + room.w; x++) {
            if (tiles[y] && tiles[y][x] === TILE_FLOOR) {
              secretCoords.add(`${x},${y}`);
            }
          }
        }
      }
      if (secretCoords.size > 0) {
        const secretPath = buildTileRunsPath(width, height, tileSize, 0, 0, (x, y) =>
          secretCoords.has(`${x},${y}`)
        );
        chunks.push(
          `<g id="layer-secret-rooms" shape-rendering="crispEdges"><path d="${secretPath}" ${fillAttrs(theme.secretTint)}/></g>`
        );
      }
    }

    // 6. 5-foot floor gridlines
    if (showGrid) {
      const hGrid = new Map();
      const vGrid = new Map();
      for (let y = 0; y < height; y++) {
        const row = tiles[y];
        for (let x = 0; x < width; x++) {
          if (!isOpenTile(row[x])) continue;
          addMapEdge(hGrid, y, x);
          addMapEdge(hGrid, y + 1, x);
          addMapEdge(vGrid, x, y);
          addMapEdge(vGrid, x + 1, y);
        }
      }
      const gridPath = buildMergedSegmentsPath(hGrid, vGrid, tileSize, 0.5);
      if (gridPath) {
        chunks.push(
          `<g id="layer-grid"><path d="${gridPath}" fill="none" ${strokeAttrs(theme.gridStroke)} stroke-width="1"/></g>`
        );
      }
    }

    // 7. Crisp inner wall edges separating walkable floor from rock/walls
    {
      const hWall = new Map();
      const vWall = new Map();
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!isOpenTile(tiles[y][x])) continue;
          if (y === 0 || !isOpenTile(tiles[y - 1][x])) addMapEdge(hWall, y, x);
          if (y === height - 1 || !isOpenTile(tiles[y + 1][x])) addMapEdge(hWall, y + 1, x);
          if (x === 0 || !isOpenTile(tiles[y][x - 1])) addMapEdge(vWall, x, y);
          if (x === width - 1 || !isOpenTile(tiles[y][x + 1])) addMapEdge(vWall, x + 1, y);
        }
      }
      const edgePath = buildMergedSegmentsPath(hWall, vWall, tileSize, 0);
      if (edgePath) {
        const edgeW = Math.max(2, tileSize * 0.085);
        chunks.push(
          `<g id="layer-wall-edges"><path d="${edgePath}" fill="none" ${strokeAttrs(theme.wallStroke)} stroke-width="${fmt(edgeW)}" stroke-linecap="square"/></g>`
        );
      }
    }

    // 8. Carved Stone Pillars
    const pillarEls = [];
    const pillarR = tileSize * 0.34;
    const pillarStrokeW = Math.max(1.5, tileSize * 0.06);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (tiles[y][x] !== TILE_PILLAR) continue;
        const cx = (x + 0.5) * tileSize;
        const cy = (y + 0.5) * tileSize;
        pillarEls.push(
          `<circle cx="${fmt(cx + tileSize * 0.07)}" cy="${fmt(cy + tileSize * 0.07)}" r="${fmt(pillarR)}" ${fillAttrs(theme.shadowColor)}/>` +
            `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(pillarR)}" ${fillAttrs(theme.pillarFill)} ${strokeAttrs(theme.pillarStroke)} stroke-width="${fmt(pillarStrokeW)}"/>`
        );
      }
    }
    if (pillarEls.length > 0) {
      chunks.push(`<g id="layer-pillars">${pillarEls.join("")}</g>`);
    }

    // 9. Artifacts
    const artifactEls = [];
    const artifacts = dungeon.artifacts || [];
    for (const art of artifacts) {
      if (!dmView && art.dm_only) continue;
      const cx = (art.x + 0.5) * tileSize;
      const cy = (art.y + 0.5) * tileSize;
      const rot = art.rotation || 0;
      const transform = rot
        ? `translate(${fmt(cx)},${fmt(cy)}) rotate(${fmt(rot)})`
        : `translate(${fmt(cx)},${fmt(cy)})`;

      const parts = [
        `<g transform="${transform}">${renderArtifactSymbolSvg(art.type, tileSize * 0.94, themeKey)}</g>`,
      ];

      if (art.label && art.label.trim()) {
        const tagSize = Math.max(9, Math.round(tileSize * 0.3));
        parts.push(
          `<text x="${fmt(cx)}" y="${fmt(cy + tileSize * 0.42)}" font-family="sans-serif" font-weight="600" font-size="${tagSize}" text-anchor="middle" dominant-baseline="hanging" paint-order="stroke fill" stroke-linejoin="round" ${strokeAttrs(theme.labelHalo)} stroke-width="3" ${fillAttrs(theme.labelRoom)}>${escapeXml(art.label.trim())}</text>`
        );
      }

      if (dmView && art.note && art.note.trim()) {
        parts.push(
          `<circle cx="${fmt(cx + tileSize * 0.36)}" cy="${fmt(cy - tileSize * 0.36)}" r="${fmt(Math.max(2.6, tileSize * 0.095))}" fill="#e0a538" stroke="#18120a" stroke-width="1"/>`
        );
      }

      const idAttr = art.id ? ` data-artifact-id="${escapeXml(art.id)}"` : "";
      artifactEls.push(
        `<g data-artifact-type="${escapeXml(art.type)}"${idAttr}>${parts.join("")}</g>`
      );
    }
    if (artifactEls.length > 0) {
      chunks.push(`<g id="layer-artifacts">${artifactEls.join("")}</g>`);
    }

    // 10. Labels
    const labelEls = [];
    const labels = dungeon.labels || [];
    for (const lbl of labels) {
      if (!dmView && lbl.dm_only) continue;
      const rendered = renderLabelSvg(lbl, tileSize, theme);
      if (rendered) labelEls.push(rendered);
    }
    if (labelEls.length > 0) {
      chunks.push(`<g id="layer-labels">${labelEls.join("")}</g>`);
    }

    // 11. Cartouche title & 5-ft scale bar
    if (showScaleBar) {
      chunks.push(renderCartoucheSvg(dungeon, tileSize, theme, dmView));
    }

    chunks.push("</svg>");
    return chunks.join("\n");
  }

  const api = {
    renderDungeonToSVG,
    renderArtifactSymbolSvg,
  };

  global.DungeonSvgExporter = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
