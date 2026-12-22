const palette = require("./palette");
const ui = require("@opencode/ui");
const art = require("./art");
const retro = require("./retro");
const chamfer = require("./chamfer");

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

function clouds(frame, background, hover, particles) {
    // Eight header floats + seven per cluster fit a single 64-float block.
    const points = frame.points
        .filter((p) => inView(p, frame))
        .sort((a, b) => b.opacity - a.opacity)
        .slice(0, 8);
    const uniforms = [
        frame.skyWidth,
        frame.height,
        points.length,
        frame.eye.x,
        points.findIndex((p) => p.node.id === hover),
        frame.eye.y,
        0, // Filled with the simulation time, including when paused.
        frame.depth,
    ];
    for (const p of points) {
        p.shaderFlare = true;
        uniforms.push(p.x, p.y, p.r, parseInt(p.node.color.slice(1), 16), p.opacity, p.starOpacity, p.seed);
    }
    return ui.shader(
        {
            key: "nebula",
            w: frame.skyWidth,
            h: frame.height,
            shader: frame.shader,
            uniforms,
            ...frame.gravity.bind(points, uniforms, frame.motion && particles),
        },
        [background]
    );
}

function secondary(layers, shapes, x, y, r, c, strength) {
    layers.push(halo(x, y, 5.4 * r, c, strength > 0.75 ? "BF" : "81"));
    if (strength > 0.83) {
        art.starlight(shapes, x, y, r * 0.59, c);
    }
    const alpha = Math.round(92 + strength * 163).toString(16);
    shapes.push({ kind: "circle", center: [x, y], radius: r * 0.66, fill: palette.white + alpha });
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

function caption(p, frame, pinned, hot, occupied) {
    const { node, x, y, r } = p;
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
    const w = Math.min(limit, Math.max(102, textWidth + pad + 3, branch ? retro.width(summary, 14) + 16 : 0));
    const wrap = textWidth > w - pad;
    const h = (compact ? 31 : 36) + (wrap ? size + 3 : 0) + (branch ? 16 : 0);
    const box = {
        x: Math.round(Math.max(5, Math.min(frame.width - w - 5, x - w / 2))),
        y: Math.round(y + Math.min(r * (branch ? 0.9 : 0.67), frame.height * 0.18) + 8),
        w,
        h,
    };
    if (occupied.some((o) => overlaps(o, box))) {
        box.y = Math.round(y - Math.min(r, frame.height * 0.18) - h - 9);
        if (box.y < 46 || occupied.some((o) => overlaps(o, box))) return;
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
            align: "center",
            justify: "center",
            gap: 2,
            opacity: p.labelOpacity,
        },
        [
            plate(box, node.color, hot, false),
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

function preview(frame, s, p, hot, occupied) {
    const link = !!s.node.native;
    const side = s.x >= p.x ? 1 : -1;
    const above = s.above ? -1 : 1;
    const pad = link ? 32 : 14;
    const width = retro.width(s.node.name, 8, { tag: true }) + pad;
    const h = 23;
    const gap = Math.max(11, s.r + 6);
    const limits = s.layer === 2 ? [222, 154, 110] : [184, 137, 99];
    for (const limit of limits) {
        const w = Math.min(limit, width);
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
            s.label = box;
            occupied.push(box);
            return ui.row(
                {
                    key: "child-" + s.node.id,
                    pin: { left: box.x, top: box.y },
                    w,
                    h,
                    gap: 5,
                    center: true,
                    opacity: p.labelOpacity,
                },
                [
                    plate(box, p.node.color, hot, true),
                    frame.write("child-" + s.node.id, s.node.name, {
                        size: 8,
                        tag: true,
                        color: hot ? palette.gold : s.layer === 2 ? palette.ink : palette.soft,
                        maxW: w - pad,
                    }),
                    link && art.symbol("arrow-up-right", 12, hot ? palette.gold : palette.soft),
                ].filter(Boolean)
            );
        }
        if (width <= limits[limits.length - 1]) break;
    }
}

function render(frame, state, hover) {
    const bounds = { pin: { left: 0, top: 0 }, w: frame.width, h: frame.height };
    const layers = [],
        labels = [],
        occupied = [],
        nested = [];
    const points = frame.points.filter((p) => inView(p, frame));
    // Reserve all visible stars first. A visible star must still open its
    // own conversation when its caption doesn't fit.
    for (const p of points) {
        if (p.labelOpacity < 0.01) continue;
        occupied.push({ x: p.x - 12, y: p.y - 12, w: 24, h: 24 });
        for (const s of p.satellites) {
            if (s.x < 0 || s.x > frame.width || s.y < 0 || s.y > frame.height) continue;
            occupied.push({ x: s.x - 5, y: s.y - 5, w: 10, h: 10 });
            if (p.labelOpacity > 0.85) nested.push({ p, s });
        }
    }
    for (const p of points) {
        if (p.labelOpacity < 0.01) continue;
        const tag = caption(
            p,
            frame,
            state.pins[p.node.id],
            hover === p.node.id || state.selected === p.node.id,
            occupied
        );
        if (tag) labels.push(tag);
    }
    // Keep primary plates stable. Give the next generation first choice
    // of space, then fit quieter labels next to the smaller stars.
    nested.sort((a, b) => a.s.layer - b.s.layer);
    for (const { p, s } of nested) {
        const hot = hover === s.node.id || state.selected === s.node.id;
        if (!hot && (labels.length >= 38 || (s.layer > 2 && p.r < 68 && state.layers === "auto"))) continue;
        const tag = preview(frame, s, p, hot, occupied);
        if (tag) labels.push(tag);
    }
    for (const p of points) {
        const { x, y, r, node } = p;
        const c = node.color;
        const shapes = [],
            glows = [];
        if (!p.shaderFlare) {
            glows.push(halo(x, y, r * 1.18, c, "71"));
            secondary(glows, shapes, x, y, Math.max(3, r * 0.061), c, 0.64 + (p.seed % 4) * 0.12);
        }
        for (const s of p.satellites) {
            const hot = s.node.id === hover || s.node.id === state.selected;
            const color = hot ? palette.gold : c;
            if (s.node.children.length) {
                glows.push(halo(s.x, s.y, Math.max(18, s.span * 1.42), color, "83"));
                shapes.push({ kind: "circle", center: [s.x, s.y], radius: s.r * 1.45, fill: color + "60" });
            }
            if (s.layer === 2 || hot)
                secondary(
                    glows,
                    shapes,
                    s.x,
                    s.y,
                    s.r * (s.node.children.length ? 1.32 : 1),
                    color,
                    hot ? 1 : s.strength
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
