const ui = require("@opencode/ui");

// Rune's text control uses host fonts. Draw the two bundled faces from their
// outlines, preserving each font's own baseline, spacing and cursor height.
const pixel = { glyphs: require("./press"), em: 8, advance: 8, baseline: 8, cap: 7 };
const reading = { glyphs: require("./tech"), em: 16, advance: 8.64, baseline: 13.44, cap: 11.2 };

function width(value, size, { tag = false } = {}) {
    const face = tag ? pixel : reading;
    return (Array.from(value).length * size * face.advance) / face.em;
}

function split(chars, limit, wrap) {
    const lines = [];
    if (wrap && chars.length > limit) {
        const space = chars.lastIndexOf(" ", limit);
        const end = space > 0 ? space : limit;
        lines.push(chars.slice(0, end));
        chars = chars.slice(space > 0 ? end + 1 : end);
    }
    if (chars.length > limit) chars = chars.slice(0, limit - 1).concat("…");
    lines.push(chars);
    return lines;
}

// The camera can move every frame, but each caption's glyphs stay the
// same. Cache small 2x surfaces per window, well below Rune's 32-image
// limit. Only font paths and palette colors enter the SVG, never raw text.
function captions(images) {
    const cache = new Map();
    const used = new Set();

    function get(face, line, color, w, h) {
        const key = [face === pixel ? "tag" : "text", h, color, line.join("")].join(":");
        if (!cache.has(key)) {
            if (cache.size >= 24) return;
            const path = outlines(face, line, line.length).join("");
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(2 * w)}" height="${2 * h}"
                viewBox="0 0 ${face.advance * line.length} ${face.em}" preserveAspectRatio="none">
                <path fill="${color}" d="${path}"/></svg>`;
            const image = images.FromSvg(svg);
            if (!image) return;
            cache.set(key, image);
        }
        const image = cache.get(key);
        const status = images.State(image).status;
        if (status !== "failed") used.add(key);
        if (status === "loaded") return image;
    }

    function sweep() {
        for (const [key, image] of cache) {
            if (used.has(key)) continue;
            images.Release(image);
            cache.delete(key);
        }
        used.clear();
    }
    return { get, sweep };
}

// Keep individual canvas paths below the host's 32 KiB limit. Use the
// same spacing for cached captions and the immediate vector fallback.
function outlines(face, line, count) {
    const paths = [];
    let d = "";
    for (let i = 0; i < count; i++) {
        const glyph = face.glyphs[line[i]];
        if (!glyph) continue;
        if (d.length + glyph.length > 32000) {
            paths.push(d);
            d = "";
        }
        d += "M" + Math.round(face.advance * i * 100) / 100 + " " + face.baseline + glyph;
    }
    if (d) paths.push(d);
    return paths;
}

function reveal(props, face, step, shown, caret, color) {
    const { w, h: size } = props;
    const pen = step * shown;
    // Reveal a clipped part of the finished line, so the cursor doesn't
    // allocate a new texture for each successive character.
    return ui.box(
        { w, h: size },
        [
            shown > 0 && ui.box({ w: pen, h: size, clip: true }, [ui.image({ ...props, pin: { left: 0, top: 0 } })]),
            caret &&
                ui.box({
                    pin: { left: pen, top: ((face.baseline - face.cap) * size) / face.em },
                    w: step * 0.86,
                    h: (face.cap * size) / face.em,
                    fill: color,
                }),
        ].filter(Boolean)
    );
}

function text(value, { size, color, maxW, wrap, progress = 1, cursor = true, tag = false, cache, glow = false }) {
    const face = tag ? pixel : reading;
    const step = (size * face.advance) / face.em;
    const chars = Array.from(value);
    const lines = split(chars, Math.max(1, Math.floor((maxW ?? 80 * step) / step)), wrap);
    const native = chars.some((ch) => face.glyphs[ch] === undefined);
    const total = lines.reduce((n, line) => n + line.length, 0);
    let remaining = Math.floor(total * progress);
    const nodes = lines.map((line) => {
        // Reserve the complete line from the first frame so neither the
        // centered backplate nor the next row moves with the cursor.
        const w = Math.max(1, line.length * step);
        const shown = Math.min(line.length, Math.max(0, remaining));
        const caret = cursor && remaining >= 0 && shown < line.length;
        remaining -= line.length;
        if (native) {
            const title = line.slice(0, shown).join("") + (caret ? "█" : "");
            return ui.box({ w, h: size + 2, clip: true }, [
                ui.text(title, { color, size, mono: true, truncate: true, noWrap: true, maxW: w }),
            ]);
        }
        const image = cache?.get(face, line, color, w, size);
        const label = line.join("");
        if (image) {
            const props = { w, h: size, label, image, fit: "fill" };
            return shown === line.length ? ui.image(props) : reveal(props, face, step, shown, caret, color);
        }
        const shapes = outlines(face, line, shown).map((d) => ({ kind: "path", d, fill: color }));
        if (glow) {
            const halo = shapes.flatMap(({ d }) => [
                { kind: "path", d, stroke: "#FFFFFF12", strokeWidth: 5, join: "round" },
                { kind: "path", d, stroke: "#FFFFFF22", strokeWidth: 2.4, join: "round" },
            ]);
            shapes.unshift(...halo);
        }
        if (caret)
            shapes.push({
                kind: "rect",
                rect: [face.advance * shown, face.baseline - face.cap, face.advance * 0.86, face.cap],
                fill: color,
            });
        return ui.canvas({
            w,
            h: size,
            label,
            viewBox: [line.length * face.advance, face.em],
            crisp: tag && size % face.em === 0,
            shapes,
        });
    });
    return nodes.length === 1 ? nodes[0] : ui.col({ gap: 3, align: "center" }, nodes);
}

module.exports = { width, text, captions };
