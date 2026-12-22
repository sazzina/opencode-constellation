const palette = require("./palette");
const ui = require("@opencode/ui");
const art = require("./art");
const retro = require("./retro");
const chamfer = require("./chamfer");
const { current } = require("./controls");

function halo(x, y, r, color, alpha) {
    return ui.box({
        pin: { left: x - r, top: y - r },
        w: r * 2,
        h: r * 2,
        radial: r,
        gradient: [color + alpha, color + "22", color + "00"],
    });
}

function inView(p, frame) {
    return p.x > -2 * p.r && p.y > -2 * p.r && p.x < frame.width + 2 * p.r && p.y < frame.height + 2 * p.r;
}

// The shader's outer edge is 1.75 times its largest radius multiplier (1.17).
function cloudBounds(points, frame) {
    const left = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x - 2.1 * p.r))));
    const top = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y - 2.1 * p.r))));
    const right = Math.min(frame.width, Math.ceil(Math.max(...points.map((p) => p.x + 2.1 * p.r))));
    const bottom = Math.min(frame.height, Math.ceil(Math.max(...points.map((p) => p.y + 2.1 * p.r))));
    return { pin: { left, top }, w: right - left, h: bottom - top };
}

function clouds(frame, background, hover, particles) {
    const visible = frame.points.filter((p) => inView(p, frame));
    const batches = frame.gravity.bind(visible, frame.eye, frame.motion && particles);
    const sky = { pin: { left: 0, top: 0 }, w: frame.skyWidth, h: frame.height };
    const layers = batches.map((batch, index) => {
        // Paint the sky once. Later passes cover only their clouds' bounding box.
        const bounds = index ? cloudBounds(batch.points, frame) : sky;
        const hot = batch.points.findIndex((p) => p.node.id === hover);
        const count = batch.points.length;
        const uniforms = [bounds.w, bounds.h, index ? -count : count, 0, hot, 0, 0, frame.depth];
        for (const p of batch.points) {
            p.shaderFlare = true;
            const packed = p.seed * 256 + Math.round(p.strength * 255);
            const x = p.x - bounds.pin.left;
            const y = p.y - bounds.pin.top;
            uniforms.push(x, y, p.r, parseInt(p.node.color.slice(1), 16), p.opacity, p.starOpacity, packed);
        }
        return ui.shader(
            { key: "nebula-" + index, ...bounds, shader: frame.shader, ...batch.shader(uniforms) },
            [index ? ui.box({ w: bounds.w, h: bounds.h, fill: "#FFFFFF00" }) : background]
        );
    });
    return ui.box(sky, layers);
}

function secondary(layers, shapes, x, y, r, c, strength) {
    layers.push(halo(x, y, 5.4 * r, c, strength > 0.75 ? "BF" : "81"));
    if (strength > 0.83) {
        art.starlight(shapes, x, y, r * 0.59, c);
    }
    const alpha = Math.round(92 + strength * 163).toString(16);
    shapes.push({ kind: "circle", center: [x, y], radius: r * 0.66, fill: palette.white + alpha });
}

// Small nested stars and the shader-free fallback use a stationary field.
function dust(shapes, p, radius, count) {
    let seed = p.seed * 1853 + 41;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
        const angle = random() * 2 * Math.PI;
        const distance = radius * (0.15 + 0.85 * random() ** 1.6);
        shapes.push({
            kind: "circle",
            center: [p.x + distance * Math.cos(angle), p.y + distance * Math.sin(angle)],
            radius: 0.45 + 0.7 * random() ** 2,
            fill: palette.frost + (random() > 0.65 ? "BD" : "72"),
        });
    }
}

// Reserve primary labels before placing previews. Hover changes the ink and
// border only. It never changes which primary titles have room on the map.
function overlaps(a, b) {
    return a.x < b.x + b.w + 4 && b.x < a.x + a.w + 4 && a.y < b.y + b.h + 4 && b.y < a.y + a.h + 4;
}

function plate(box, color, hot, minor) {
    return chamfer.plate(
        box.w,
        box.h,
        palette.night + (hot ? "ED" : minor ? "D4" : "C9"),
        (hot ? palette.gold : color) + (hot ? "AD" : minor ? "35" : "43"),
        minor ? 3 : 4
    );
}

function caption(p, frame, state, hot, occupied) {
    const { node, x, y, r } = p;
    const here = node.id === frame.current;
    const pinned = state.pins[node.id];
    const session = node.type === "Session";
    const branch = node.children.length > 0;
    const compact = p.dense || frame.width < 900;
    const size = compact ? 8 : session && node.name.length > 24 ? 10 : 12;
    const icon = compact ? 15 : 18;
    const pad = icon + 28 + (pinned ? 20 : 0) + (node.native || node.onlySession ? 20 : 0);
    const limit = p.dense ? Math.max(116, Math.min(312, p.column - 24)) : Math.min(frame.width * 0.6, 338);
    const textWidth = retro.width(node.name, size, { tag: true });
    const count = node.sessions - Number(session);
    const summary = session
        ? count + (count === 1 ? " descendant" : " descendants")
        : count + (count === 1 ? " session" : " sessions");
    const w = Math.min(
        limit,
        Math.max(here ? current.width : 102, textWidth + pad + 3, branch ? retro.width(summary, 14) + 16 : 0)
    );
    const wrap = textWidth > w - pad;
    const h = (compact ? 31 : 36) + (wrap ? size + 3 : 0) + (branch ? 16 : 0) + (here ? current.height : 0);
    const box = p.dragLabel ?? {
        x: Math.round(Math.max(5, Math.min(frame.width - w - 5, x - w / 2))),
        y: Math.round(y + Math.min(r * (branch ? 0.9 : 0.67), frame.height * 0.18) + 8),
        w,
        h,
    };
    if (!p.dragLabel && ((here && box.y + h > frame.height - 70) || occupied.some((o) => overlaps(o, box)))) {
        // A manually placed chat can land on another tag. Try just below
        // that tag before switching to the opposite side of the star.
        if (!here && state.clusterOffsets[node.id]) {
            const hits = occupied.filter((o) => overlaps(o, box));
            box.y = Math.max(...hits.map((o) => o.y + o.h + 5));
        }
        if (here || box.y + h > frame.height || occupied.some((o) => overlaps(o, box))) {
            const above = Math.round(y - Math.min(r, frame.height * 0.18) - h - 9);
            if (!here || above >= 46) box.y = above;
        }
        if (!here && (box.y < 46 || occupied.some((o) => overlaps(o, box)))) return;
    }
    occupied.push(box);
    p.label = box;
    const ink = hot ? palette.gold : palette.frost;
    return ui.col(
        {
            key: "caption-" + node.id,
            pin: { left: box.x, top: box.y },
            w,
            h,
            pt: here ? current.height : 0,
            align: "center",
            justify: "center",
            gap: 2,
            opacity: p.labelOpacity,
        },
        [
            plate(box, node.color, hot, false),
            here && current.render(w, node.name),
            ui.row(
                { align: "center", gap: 7 },
                [
                    art.symbol(session ? "speech-bubble" : node.icon, icon, node.color),
                    frame.write("title-" + node.id, node.name, {
                        maxW: w - pad,
                        wrap,
                        size,
                        tag: true,
                        color: ink,
                    }),
                    pinned && art.symbol("pin", 13, node.color),
                    (node.native || node.onlySession) && art.symbol("arrow-up-right", 14, hot ? ink : palette.soft),
                ].filter(Boolean)
            ),
            branch &&
                frame.write("count-" + node.id, summary, {
                    maxW: w - 12,
                    size: 14,
                    cursor: false,
                    color: palette.soft,
                }),
        ].filter(Boolean)
    );
}

function satelliteLabel(frame, s, p, occupied, pad) {
    if (s.dragLabel) return s.dragLabel;
    // Keep the label on its original side when a star crosses its parent.
    const side = s.layer === 2 ? s.side : s.x >= p.x ? 1 : -1;
    const above = s.above ? -1 : 1;
    const here = s.node.id === frame.current;
    const width = retro.width(s.node.name, 8, { tag: true }) + pad;
    const h = 23 + (here ? current.height : 0);
    const gap = Math.max(11, s.r + 6);
    const limits = s.layer === 2 ? [222, 154, 110] : [184, 137, 99];
    for (const limit of limits) {
        const w = Math.max(here ? current.width : 0, Math.min(limit, width));
        const positions = [
            [s.x + side * (w / 2 + gap), s.y],
            [s.x, s.y + above * (h / 2 + gap)],
            [s.x + side * w * 0.35, s.y + above * (h / 2 + gap)],
            [s.x, s.y - above * (h / 2 + gap)],
            [s.x - side * (w / 2 + gap), s.y],
            [s.x + side * (w / 2 + 6), s.y + above * 24],
            [s.x + side * (w / 2 + 6), s.y - above * 24],
            [s.x - side * (w / 2 + 12), s.y - above * 26],
            [s.x, s.y + above * 44],
        ];
        for (const [x, y] of positions) {
            const box = { x: Math.round(x - w / 2), y: Math.round(y - h / 2), w, h };
            if (
                box.x < 4 ||
                box.x + w > frame.width - 4 ||
                box.y < 45 ||
                box.y + h > frame.height - 7 ||
                occupied.some((o) => overlaps(o, box))
            )
                continue;
            return box;
        }
        if (width <= limits[limits.length - 1]) break;
    }
    if (here) {
        const w = current.width;
        const x = Math.max(4, Math.min(frame.width - w - 4, s.x - w / 2));
        return { x, y: s.y < frame.mid.y ? s.y + gap : s.y - gap - h, w, h };
    }
}

function render(frame, state, hover) {
    const bounds = { pin: { left: 0, top: 0 }, w: frame.width, h: frame.height };
    const layers = [],
        labels = [],
        occupied = [],
        nested = [];
    const points = frame.points.filter((p) => p.dragLabel || inView(p, frame));
    const active = frame.visible[frame.current];
    if (active) points.sort((a, b) => Number(b === active) - Number(a === active));
    let dragged;
    // Reserve all visible stars first. A visible star must still open its
    // own conversation when its caption doesn't fit.
    for (const p of points) {
        if (p.labelOpacity < 0.01) continue;
        occupied.push({ x: p.x - 12, y: p.y - 12, w: 24, h: 24 });
        for (const s of p.satellites) {
            if (!s.dragLabel && (s.x < 0 || s.x > frame.width || s.y < 0 || s.y > frame.height)) continue;
            occupied.push({ x: s.x - 5, y: s.y - 5, w: 10, h: 10 });
            if (p.labelOpacity > 0.85) nested.push({ p, s });
        }
    }
    for (const p of points) {
        if (p.labelOpacity < 0.01) continue;
        const hot = p === active || hover === p.node.id || state.selected === p.node.id;
        const tag = caption(p, frame, state, hot, occupied);
        if (p.dragLabel) dragged = tag;
        else if (tag) labels.push(tag);
    }
    // Reserve a label for the current chat before the other nested stars.
    const priority = ({ s }) => (s.node.id === frame.current ? 0 : s.layer);
    nested.sort((a, b) => priority(a) - priority(b));
    for (const { p, s } of nested) {
        const here = s.node.id === frame.current;
        const hot = here || !!s.dragLabel || hover === s.node.id || state.selected === s.node.id;
        if (!hot && (labels.length >= 38 || (s.layer > 2 && p.r < 68 && state.layers === "auto"))) continue;
        const pad = s.node.native ? 32 : 14;
        const box = satelliteLabel(frame, s, p, occupied, pad);
        if (!box) continue;
        s.label = box;
        occupied.push(box);
        const tag = ui.row(
            {
                key: "child-" + s.node.id,
                pin: { left: box.x, top: box.y },
                w: box.w,
                h: box.h,
                pt: here ? current.height : 0,
                gap: 5,
                center: true,
                opacity: p.labelOpacity,
            },
            [
                plate(box, p.node.color, hot, true),
                here && current.render(box.w, s.node.name),
                frame.write("child-" + s.node.id, s.node.name, {
                    size: 8,
                    tag: true,
                    color: hot ? palette.gold : s.layer === 2 ? palette.ink : palette.soft,
                    maxW: box.w - pad,
                }),
                s.node.native && art.symbol("arrow-up-right", 12, hot ? palette.gold : palette.soft),
            ].filter(Boolean)
        );
        if (s.dragLabel) dragged = tag;
        else labels.push(tag);
    }
    if (dragged) labels.push(dragged);
    for (const p of points) {
        const { x, y, r, node } = p;
        const c = node.color;
        const shapes = [],
            glows = [];
        if (p === active) {
            shapes.push({
                kind: "circle",
                center: [x, y],
                radius: Math.min(24, Math.max(12, r * 0.18)),
                stroke: palette.gold,
                strokeWidth: 2,
            });
        }
        if (!p.shaderFlare) {
            const power = 0.55 + p.strength;
            glows.push(halo(x, y, r * 1.18, c, Math.round(108 * power).toString(16)));
            dust(shapes, p, r * 1.16, Math.round(16 + p.strength * 104));
            secondary(glows, shapes, x, y, Math.max(3, r * 0.061) * power, c, Math.min(1, power));
        }
        for (const s of p.satellites) {
            const hot = s.node.id === frame.current || s.node.id === hover || s.node.id === state.selected;
            const color = hot ? palette.gold : c;
            if (s.node.children.length) {
                const radius = Math.max(18, s.span * 1.42);
                glows.push(halo(s.x, s.y, radius, color, Math.round(90 + 100 * s.strength).toString(16)));
                dust(shapes, s, radius, Math.round(20 * s.strength));
                shapes.push({ kind: "circle", center: [s.x, s.y], radius: s.r * 1.45, fill: color + "60" });
            }
            if (s.layer === 2 || hot || s.node.children.length)
                secondary(
                    glows,
                    shapes,
                    s.x,
                    s.y,
                    s.r * (s.node.children.length ? 1.32 : 1),
                    color,
                    hot ? 1 : Math.min(1, 0.5 + s.strength)
                );
            else {
                shapes.push(
                    { kind: "circle", center: [s.x, s.y], radius: s.r * 2.4, fill: c + "24" },
                    { kind: "circle", center: [s.x, s.y], radius: s.r * 0.73, fill: palette.frost }
                );
            }
            if (hot)
                shapes.push({
                    kind: "circle",
                    center: [s.x, s.y],
                    radius: s.r + 4,
                    stroke: palette.gold,
                    strokeWidth: 1,
                });
        }
        if (shapes.length || glows.length) {
            layers.push(
                ui.box({ ...bounds, key: "stars-" + node.id, opacity: p.opacity }, [
                    ...glows,
                    ui.canvas({ ...bounds, shapes }),
                ])
            );
        }
    }
    if (frame.traffic) layers.push(frame.traffic);
    return ui.box(bounds, [...layers, ...labels]);
}

module.exports = { render, clouds };
