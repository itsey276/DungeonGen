/* Overhead vector renderers for all 10 D&D dungeon artifacts. */

(function (global) {
  "use strict";

  function drawArtifactSymbol(ctx, type, size, opts) {
    const o = opts || {};
    const s = size;
    const half = s / 2;
    const isDark = o.theme === "dark";
    const isBlue = o.theme === "blueprint";

    const stroke = isBlue ? "#11385c" : isDark ? "#0d1017" : "#24190e";
    const wood = isBlue ? "#a6cde8" : isDark ? "#8d633d" : "#9c6b3b";
    const woodDark = isBlue ? "#6ea6cf" : isDark ? "#664326" : "#6b4423";
    const stone = isBlue ? "#d7ebf9" : isDark ? "#7d879b" : "#b9b09f";
    const stoneDark = isBlue ? "#8ab4d6" : isDark ? "#525b6e" : "#807766";
    const metal = isBlue ? "#36658c" : isDark ? "#9aa7bd" : "#5e656e";
    const brass = isBlue ? "#d9edf7" : "#d9a742";
    const hazard = "#d63b36";
    const secretColor = isBlue ? "#1d4f7a" : "#9b3bd9";

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const lw = Math.max(1.1, s * 0.055);
    ctx.lineWidth = lw;

    switch (type) {
      case "door": {
        // Stone jambs on left & right, wooden door leaf across center, subtle swing arc
        const barH = s * 0.24;
        // Swing arc (dashed)
        ctx.save();
        ctx.strokeStyle = isDark ? "rgba(220,228,245,0.35)" : "rgba(45,35,20,0.35)";
        ctx.setLineDash([s * 0.08, s * 0.08]);
        ctx.lineWidth = Math.max(0.9, lw * 0.75);
        ctx.beginPath();
        ctx.arc(-s * 0.34, 0, s * 0.64, 0, Math.PI * 0.45);
        ctx.stroke();
        ctx.restore();

        // Door leaf
        ctx.fillStyle = wood;
        ctx.strokeStyle = stroke;
        ctx.beginPath();
        ctx.rect(-s * 0.36, -barH / 2, s * 0.72, barH);
        ctx.fill();
        ctx.stroke();

        // Jamb brackets
        ctx.fillStyle = metal;
        ctx.fillRect(-s * 0.45, -barH * 0.85, s * 0.13, barH * 1.7);
        ctx.strokeRect(-s * 0.45, -barH * 0.85, s * 0.13, barH * 1.7);
        ctx.fillRect(s * 0.32, -barH * 0.85, s * 0.13, barH * 1.7);
        ctx.strokeRect(s * 0.32, -barH * 0.85, s * 0.13, barH * 1.7);

        // Brass doorknob
        ctx.fillStyle = brass;
        ctx.beginPath();
        ctx.arc(s * 0.2, 0, s * 0.065, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case "secret_door": {
        // Dashed concealed wall bar + bold circled "S"
        ctx.save();
        ctx.strokeStyle = secretColor;
        ctx.lineWidth = Math.max(1.3, lw * 1.1);
        ctx.setLineDash([s * 0.12, s * 0.09]);
        ctx.beginPath();
        ctx.moveTo(-s * 0.46, 0);
        ctx.lineTo(s * 0.46, 0);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = isDark ? "#231a30" : "#f7eefc";
        ctx.strokeStyle = secretColor;
        ctx.lineWidth = Math.max(1.4, lw * 1.15);
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = secretColor;
        ctx.font = `800 ${Math.round(s * 0.46)}px Georgia, serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("S", 0, s * 0.03);
        break;
      }

      case "trapdoor": {
        // Recessed timber hatch with plank seams, two strap hinges, and iron ring
        const box = s * 0.72;
        const r = box / 2;
        ctx.fillStyle = woodDark;
        ctx.strokeStyle = stroke;
        ctx.fillRect(-r, -r, box, box);
        ctx.strokeRect(-r, -r, box, box);

        // Inner wood panel
        const inner = box * 0.82;
        ctx.fillStyle = wood;
        ctx.fillRect(-inner / 2, -inner / 2, inner, inner);
        ctx.strokeRect(-inner / 2, -inner / 2, inner, inner);

        // Plank lines
        ctx.strokeStyle = woodDark;
        ctx.lineWidth = Math.max(0.8, lw * 0.7);
        for (const offset of [-inner / 6, inner / 6]) {
          ctx.beginPath();
          ctx.moveTo(-inner / 2, offset);
          ctx.lineTo(inner / 2, offset);
          ctx.stroke();
        }

        // Hinges on left edge
        ctx.fillStyle = metal;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = Math.max(0.9, lw * 0.75);
        ctx.fillRect(-r, -r * 0.65, s * 0.16, s * 0.12);
        ctx.strokeRect(-r, -r * 0.65, s * 0.16, s * 0.12);
        ctx.fillRect(-r, r * 0.65 - s * 0.12, s * 0.16, s * 0.12);
        ctx.strokeRect(-r, r * 0.65 - s * 0.12, s * 0.16, s * 0.12);

        // Pull ring on right side
        ctx.strokeStyle = metal;
        ctx.lineWidth = Math.max(1.3, lw);
        ctx.beginPath();
        ctx.arc(r * 0.42, 0, s * 0.11, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }

      case "chest": {
        // Overhead banded treasure chest with front brass clasp
        const w = s * 0.74;
        const h = s * 0.52;
        ctx.fillStyle = wood;
        ctx.strokeStyle = stroke;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeRect(-w / 2, -h / 2, w, h);

        // Lid highlight strip
        ctx.fillStyle = "rgba(255,255,255,0.16)";
        ctx.fillRect(-w / 2 + lw, -h * 0.15, w - lw * 2, h * 0.24);

        // Twin iron bands
        ctx.fillStyle = metal;
        const bw = w * 0.12;
        ctx.fillRect(-w * 0.34, -h / 2, bw, h);
        ctx.strokeRect(-w * 0.34, -h / 2, bw, h);
        ctx.fillRect(w * 0.34 - bw, -h / 2, bw, h);
        ctx.strokeRect(w * 0.34 - bw, -h / 2, bw, h);

        // Brass lockplate on front edge
        ctx.fillStyle = brass;
        ctx.fillRect(-s * 0.08, h / 2 - s * 0.12, s * 0.16, s * 0.14);
        ctx.strokeRect(-s * 0.08, h / 2 - s * 0.12, s * 0.16, s * 0.14);
        break;
      }

      case "bed": {
        // Overhead bedframe, linen pillow at top, folded blanket on lower half
        const w = s * 0.62;
        const h = s * 0.84;
        // Frame
        ctx.fillStyle = woodDark;
        ctx.strokeStyle = stroke;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeRect(-w / 2, -h / 2, w, h);

        // Sheet / mattress
        const pad = s * 0.055;
        ctx.fillStyle = isBlue ? "#eef6fc" : "#e8e0cf";
        ctx.fillRect(-w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2);

        // Pillow at head
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = isBlue ? "#6ea6cf" : "#8c8270";
        ctx.lineWidth = Math.max(0.8, lw * 0.7);
        ctx.fillRect(-w * 0.34, -h * 0.4, w * 0.68, h * 0.2);
        ctx.strokeRect(-w * 0.34, -h * 0.4, w * 0.68, h * 0.2);

        // Blanket on lower two-thirds
        ctx.fillStyle = isBlue ? "#5b92bd" : isDark ? "#7a3939" : "#9e433c";
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw * 0.8;
        ctx.fillRect(-w / 2 + pad, -h * 0.08, w - pad * 2, h * 0.52);
        ctx.strokeRect(-w / 2 + pad, -h * 0.08, w - pad * 2, h * 0.52);

        // Blanket fold lip
        ctx.fillStyle = isBlue ? "#cde3f5" : "#d8ccb6";
        ctx.fillRect(-w / 2 + pad, -h * 0.14, w - pad * 2, h * 0.08);
        break;
      }

      case "chair": {
        // Overhead wooden seat + sturdy backrest bar
        const w = s * 0.52;
        const h = s * 0.5;
        ctx.fillStyle = wood;
        ctx.strokeStyle = stroke;
        ctx.fillRect(-w / 2, -h / 2 + s * 0.05, w, h * 0.85);
        ctx.strokeRect(-w / 2, -h / 2 + s * 0.05, w, h * 0.85);

        // Backrest bar along top edge
        ctx.fillStyle = woodDark;
        ctx.fillRect(-w * 0.55, -h / 2 - s * 0.06, w * 1.1, s * 0.14);
        ctx.strokeRect(-w * 0.55, -h / 2 - s * 0.06, w * 1.1, s * 0.14);
        break;
      }

      case "table": {
        // Heavy rectangular overhead timber table with plank lines & corner pegs
        const w = s * 0.88;
        const h = s * 0.62;
        ctx.fillStyle = wood;
        ctx.strokeStyle = stroke;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeRect(-w / 2, -h / 2, w, h);

        // Inner bevel & planks
        ctx.strokeStyle = woodDark;
        ctx.lineWidth = Math.max(0.8, lw * 0.7);
        ctx.beginPath();
        ctx.moveTo(-w / 2 + lw, -h * 0.16);
        ctx.lineTo(w / 2 - lw, -h * 0.16);
        ctx.moveTo(-w / 2 + lw, h * 0.16);
        ctx.lineTo(w / 2 - lw, h * 0.16);
        ctx.stroke();

        // Corner pins
        ctx.fillStyle = woodDark;
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            ctx.beginPath();
            ctx.arc(sx * (w / 2 - s * 0.09), sy * (h / 2 - s * 0.09), s * 0.032, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }

      case "sarcophagus": {
        // Tapered hexagonal carved stone coffin with beveled lid & effigy cross
        const topW = s * 0.42;
        const midW = s * 0.58;
        const botW = s * 0.34;
        const hh = s * 0.44;

        ctx.fillStyle = stone;
        ctx.strokeStyle = stroke;
        ctx.beginPath();
        ctx.moveTo(-topW / 2, -hh);
        ctx.lineTo(topW / 2, -hh);
        ctx.lineTo(midW / 2, -hh * 0.32);
        ctx.lineTo(botW / 2, hh);
        ctx.lineTo(-botW / 2, hh);
        ctx.lineTo(-midW / 2, -hh * 0.32);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner beveled ridge
        ctx.strokeStyle = stoneDark;
        ctx.lineWidth = Math.max(0.9, lw * 0.8);
        ctx.beginPath();
        ctx.moveTo(-topW * 0.3, -hh * 0.72);
        ctx.lineTo(topW * 0.3, -hh * 0.72);
        ctx.lineTo(midW * 0.32, -hh * 0.25);
        ctx.lineTo(botW * 0.26, hh * 0.72);
        ctx.lineTo(-botW * 0.26, hh * 0.72);
        ctx.lineTo(-midW * 0.32, -hh * 0.25);
        ctx.closePath();
        ctx.stroke();

        // Carved cross/sword effigy on lid
        ctx.strokeStyle = stroke;
        ctx.lineWidth = Math.max(1.0, lw * 0.85);
        ctx.beginPath();
        ctx.moveTo(0, -hh * 0.55);
        ctx.lineTo(0, hh * 0.52);
        ctx.moveTo(-midW * 0.22, -hh * 0.18);
        ctx.lineTo(midW * 0.22, -hh * 0.18);
        ctx.stroke();
        break;
      }

      case "deadly_trap": {
        // Overhead spiked pressure plate / diamond warning glyph
        const r = s * 0.38;
        ctx.fillStyle = isDark ? "rgba(214, 59, 54, 0.26)" : "rgba(214, 59, 54, 0.18)";
        ctx.strokeStyle = hazard;
        ctx.lineWidth = Math.max(1.3, lw * 1.1);
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Corner spikes / X blades
        ctx.beginPath();
        ctx.moveTo(-r * 0.72, -r * 0.72);
        ctx.lineTo(r * 0.72, r * 0.72);
        ctx.moveTo(r * 0.72, -r * 0.72);
        ctx.lineTo(-r * 0.72, r * 0.72);
        ctx.stroke();

        // Center trigger circle
        ctx.fillStyle = hazard;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.11, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case "chains": {
        // Bolted anchor ring + curved iron chain links + twin shackles
        ctx.strokeStyle = isDark ? "#b8c4d9" : "#3a404a";
        ctx.fillStyle = metal;
        ctx.lineWidth = Math.max(1.3, lw * 1.05);

        // Wall anchor plate at top
        ctx.fillRect(-s * 0.14, -half + s * 0.08, s * 0.28, s * 0.11);
        ctx.strokeRect(-s * 0.14, -half + s * 0.08, s * 0.28, s * 0.11);

        // Left & right draped chain strands made of oval links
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
            ctx.save();
            ctx.translate(link.x, link.y);
            ctx.rotate(link.a);
            ctx.beginPath();
            ctx.ellipse(0, 0, s * 0.055, s * 0.095, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Twin iron manacles/shackles at bottom
        for (const sx of [-s * 0.22, s * 0.22]) {
          ctx.beginPath();
          ctx.arc(sx, s * 0.28, s * 0.11, 0.25 * Math.PI, 1.9 * Math.PI);
          ctx.stroke();
        }
        break;
      }

      default: {
        ctx.fillStyle = brass;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function renderIconToDataURL(type, size) {
    const dim = size || 36;
    const canvas = document.createElement("canvas");
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext("2d");
    ctx.translate(dim / 2, dim / 2);
    drawArtifactSymbol(ctx, type, dim * 0.88, { theme: "dark" });
    return canvas.toDataURL();
  }

  global.DungeonIcons = {
    drawArtifactSymbol,
    renderIconToDataURL,
  };
})(window);
