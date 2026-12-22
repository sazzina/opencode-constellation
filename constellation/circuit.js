const ui = require("@opencode/ui");
const palette = require("./palette");
const art = require("./art");
const retro = require("./retro");
const chamfer = require("./chamfer");
const { current } = require("./controls");
const { traceTo } = require("./flow");

// Pack each project into the first free strip wide enough for its visible
// conversations. There are no connections between projects.
function pack(roots, horizontal, width, height) {
    const spans = roots.map((root) => (horizontal ? root.columns : 1));
    const total = spans.reduce((a, b) => a + b, 0);
    const columns = Math.max(1, Math.min(Math.floor((width - 48) / 285), total));
    const pitch = Math.max(218, Math.min(438, (width - 48) / columns));
    const start = (width - columns * pitch) / 2 + 22;
    const heights = new Array(columns).fill(0);
    const slots = roots.map((root, i) => {
        const span = Math.min(columns, spans[i]);
        const rows = horizontal ? root.leaves : root.rows;
        let row = Infinity,
            column = 0;
        for (let x = 0; x + span <= columns; x++) {
            let y = heights[x];
            for (let j = 1; j < span; j++) y = Math.max(y, heights[x + j]);
            if (y < row) {
                row = y;
                column = x;
            }
        }
        heights.fill(row + rows, column, column + span);
        return { x: start + column * pitch, row: row + (horizontal ? rows / 2 : 0.5) };
    });
    const rows = Math.max(1, ...heights);
    const stride = Math.max(68, Math.min(118, (height - 132) / rows));
    const top = Math.max(64, (height - rows * stride) / 2);
    return { pitch, stride, slots: slots.map(({ x, row }) => ({ x, y: top + row * stride })) };
}

function layout(state, tree, width, height, level) {
    const horizontal = state.orientation === "horizontal";
    const forest = tree.native && state.scope === "root";
    const contentWidth = Math.max(1, width - 84);
    const mid = { x: contentWidth / 2, y: height / 2 };
    const camera = state.camera;
    const compact = contentWidth < 1050 || height < 585;
    const scale = camera.zoom * Math.min(contentWidth / 1220, height / 730);
    const points = [];
    const visible = {};
    let levels = 0;
    function measure(node, depth) {
        levels = Math.max(levels, depth);
        const expanded = (forest && !depth) || (state.branches[node.id] ?? depth < level);
        const children = expanded ? node.children.map((child) => measure(child, depth + 1)) : [];
        return {
            node,
            depth,
            expanded,
            children,
            weight: children.length
                ? children.reduce((sum, child) => sum + child.weight, node.native && depth ? 1 : 0)
                : Math.max(1, node.sessions),
            columns: 1 + children.reduce((max, child) => Math.max(max, child.columns), 0),
            rows: 1 + children.reduce((sum, child) => sum + child.rows, 0),
            leaves: children.length ? children.reduce((sum, child) => sum + child.leaves, 0) : 1,
        };
    }
    const head = measure(tree.by[state.scope], 0);
    const grid = forest ? pack(head.children, horizontal, contentWidth, height) : null;
    const count = head.children.length;
    const rows = head.children.reduce((max, branch) => Math.max(max, branch.rows - 1), 0);
    const sessions = head.children.every((branch) => branch.node.type === "Session");
    // The vertical layout gives each top-level branch a column. The horizontal
    // layout puts each depth in a column and centers parents on their leaves.
    const margin = compact ? 18 : 48;
    const titleWidth = Math.min(compact ? 218 : 278, contentWidth * 0.27);
    const endWidth = Math.min(levels < 3 ? 345 : 285, contentWidth * 0.26);
    const pitch =
        grid?.pitch ??
        (horizontal
            ? Math.max(172, Math.min(530, (contentWidth - titleWidth - endWidth) / Math.max(1, levels)))
            : Math.max(
                  compact ? 155 : 206,
                  Math.min((contentWidth - margin * 2) / (count || 1), count < 4 ? 385 : 310)
              ));
    const left = count ? Math.max(titleWidth, (contentWidth + titleWidth - endWidth - levels * pitch) / 2) : mid.x;
    const leaves = head.leaves + Math.max(0, count - 1) * 0.46;
    const inset = Math.min(134, Math.max(48, height - leaves * 24));
    const stride = grid?.stride ?? Math.max(19.5, Math.min(108, (height - inset) / leaves));
    const indent = Math.min(36, pitch * 0.148);
    const rowHeight =
        grid?.stride ??
        Math.max(
            31,
            Math.min(
                98,
                (height - (compact ? 202 : 240)) / (rows + 2),
                (height - (compact ? 266 : 312)) / Math.max(1, rows)
            )
        );
    const space = Math.min(height - 85, rowHeight * rows + 225);
    const top = count ? Math.max(compact && state.scope === "root" ? 93 : 110, (height - space) / 2 - 12) : mid.y;
    const fork = top + Math.max(compact ? 98 : 123, Math.min(228, height - top - 140 - rowHeight * rows));
    const factor = Math.max(0.63, Math.min(1.24, Math.sqrt(scale)));
    // A port for each session while the display can resolve them. On dense
    // maps scale all bundles together, keeping the exact counts in the labels.
    const largest = head.children.reduce((n, child) => Math.max(n, child.weight), 1);
    const ports = !forest && count > 0 && head.weight > 7;
    const origin = top - (ports ? 16 : 0);
    const tiers = Math.max(1, Math.floor(count / 2) - 1);
    const step = Math.min(0.22, 0.3 / tiers);
    const available = forest
        ? 26 * factor
        : horizontal
          ? Math.min(28 * factor, pitch * camera.zoom * step * 0.85)
          : count < 4
            ? Math.min(37 * factor, (fork - origin) * camera.zoom * 0.3)
            : Math.min(27 * factor, (fork - origin) * camera.zoom * step - 3);
    const capacity = Math.max(2, 1 + Math.floor(available / 2.6));
    const density = Math.min(1, (capacity - 1) / Math.max(1, largest - 1));
    const tracks = (weight) => 1 + Math.round((weight - 1) * density);
    const gap = Math.min(4.8 * factor, Math.max(2.6, available / Math.max(1, tracks(largest) - 1)));

    function place(branch, parent, x, y, index, slot) {
        const { node, depth, expanded, weight } = branch;
        const lanes = parent ? tracks(weight) : forest || ports || !count ? 0 : weight;
        const delta = (parent && state.offsets[node.id]) || { x: 0, y: 0 };
        const major = depth < 2 && (node.type !== "Session" || !depth || (forest && node.children.length > 0));
        const radius =
            (depth === 0 ? 22 : major ? (forest ? 14 : 17) : node.type === "Session" && depth > 1 ? 4 : 6.4) * factor;
        const r = Math.max(radius, ((lanes - 1) * gap) / 2 + 2);
        const p = {
            node,
            parent,
            hidden: forest && !depth,
            depth,
            expanded,
            major,
            r,
            lanes,
            slot,
            index,
            ports: !parent && ports,
            x: mid.x + (x - mid.x) * camera.zoom + (delta.x - camera.x) * scale,
            y: mid.y + (y - mid.y) * camera.zoom + (delta.y - camera.y) * scale,
            childCount: branch.children.length,
        };
        points.push(p);
        visible[node.id] = p;
        if (p.hidden) {
            for (const [i, child] of branch.children.entries()) {
                const slot = grid.slots[i];
                place(child, p, slot.x, slot.y, i, 0);
            }
            return p;
        }
        let cursor = horizontal ? y - ((depth ? branch.leaves : leaves) * stride) / 2 : y + rowHeight;
        // Lay out the fan left to right. Further down, the first child
        // exits on the right, leaving the remaining traces unobstructed.
        let before = 0;
        const ends = [];
        for (const [i, child] of branch.children.entries()) {
            const ordinal = depth && !horizontal ? weight - before - child.weight : before;
            const span = lanes - tracks(child.weight);
            const port = depth ? Math.round((ordinal * span) / Math.max(1, weight - child.weight)) : before;
            if (horizontal) {
                place(child, p, x + pitch, cursor + (child.leaves * stride) / 2, i, port);
                cursor += (child.leaves + (depth ? 0 : 0.46)) * stride;
                before += child.weight;
                continue;
            }
            const start = mid.x + (i - (count - 1) / 2) * pitch - (sessions ? 0 : Math.min(61, pitch * 0.25));
            const childPoint = place(child, p, depth ? x + indent : start, depth ? cursor : fork, i, port);
            // When a large branch fills the available width, start the next
            // set of terminals below the previous fork instead of overdrawing it.
            if (depth && weight > lanes) {
                childPoint.starts = [];
                for (let j = 0; j < childPoint.lanes; j++) {
                    childPoint.starts.push(ends[port + j]);
                    ends[port + j] = childPoint.y;
                }
            }
            before += child.weight;
            cursor += child.rows * rowHeight;
        }
        return p;
    }
    if (forest) place(head, null, mid.x, mid.y, 0, 0);
    else if (horizontal) place(head, null, left, mid.y - (height < 760 ? 19 : 9), 0, 0);
    else place(head, null, mid.x, origin, 0, 0);
    return {
        width,
        forest,
        horizontal,
        contentWidth,
        height,
        mid,
        scale,
        compact,
        points,
        visible,
        gap,
        portStep: tracks(largest) + 1.8,
        step,
        pitch: pitch * camera.zoom,
        indent: indent * camera.zoom,
    };
}

// For a 45° corner the miter moves by tan(22.5°) times the lane offset.
// Offsetting both corners keeps the same gap on every straight and diagonal.
const miter = Math.SQRT2 - 1;

function trace(p, frame, lane) {
    const a = p.parent;
    if (!frame.horizontal) return route(p, frame, lane, a.x, a.y, p.x, p.y);
    // Traces leave the right edge of their parent's title plate. Bend in
    // the free space between columns rather than crossing the text.
    const start = a.depth && a.label ? Math.min(a.label.x + a.label.w, Math.max(a.x, p.x - p.r)) : a.x;
    return route(p, frame, lane, a.y, start, p.y, p.x).map(([x, y]) => [y, x]);
}

function route(p, frame, lane, ax, ay, px, py) {
    const a = p.parent;
    const gap = frame.gap;
    const offset = (lane - (p.lanes - 1) / 2) * gap;
    const relative = p.index - (a.childCount - 1) / 2;
    const from = ax + (a.ports ? relative * frame.portStep : p.slot + (p.lanes - a.lanes) / 2) * gap;
    const dx = px - from,
        dy = py - ay;
    const sx = Math.sign(dx),
        sy = Math.sign(dy);
    const height = Math.abs(dy);
    const reach = Math.abs(dx);
    const turn = sx * sy * offset;
    const x0 = from + offset;
    if (p.depth > 1 && !frame.horizontal) {
        const start = p.starts?.[lane] ?? ay;
        const bend = Math.min(reach, Math.abs(py - start) * 0.53, 23 * frame.scale);
        return [
            [x0, start],
            [x0, py - sy * bend - turn * miter],
            [from + sx * bend + offset * miter, py - turn],
            [px, py - turn],
        ];
    }
    // The two 45° corners meet at one diagonal on short runs. Blend the
    // bend position over the crossover so moving branches never snap.
    const order = Math.min(p.index, a.childCount - 1 - p.index);
    const limit = height * (frame.horizontal ? 0.66 : 0.5);
    const length = Math.min(limit, reach);
    const left = length * (frame.horizontal ? 0.5 : 0.375);
    const right = length - left;
    const spread = Math.min(frame.portStep * gap, height * frame.step);
    const tier = Math.min(height * 0.6, height * (frame.horizontal ? 0.4 : 0.3) + order * spread);
    const center = Math.max(left, Math.min(height * 0.6 - length / 2 + left, height - right - p.r - gap));
    const blend = Math.min(1, Math.max(0, (reach - limit * 0.75) / Math.max(1, limit * 0.85)));
    const y = ay + sy * (center + (tier - center) * blend);
    if (reach <= limit)
        return [
            [x0, ay],
            [x0, y - sy * left - turn * miter],
            [px + offset, y + sy * right - turn * miter],
            [px + offset, py],
        ];
    return [
        [x0, ay],
        [x0, y - sy * left - turn * miter],
        [from + sx * left + offset * miter, y - turn],
        [px - sx * right + offset * miter, y - turn],
        [px + offset, y + sy * right - turn * miter],
        [px + offset, py],
    ];
}

function circle(x, y, r, fill, stroke, strokeWidth) {
    const dot = { kind: "circle", center: [x, y], radius: r, fill };
    if (stroke) {
        dot.stroke = stroke;
        dot.strokeWidth = strokeWidth;
    }
    return dot;
}

function fade(color, opacity, alpha = 255) {
    if (opacity >= 1 && alpha === 255) return color;
    return (
        color +
        Math.round(opacity * alpha)
            .toString(16)
            .padStart(2, "0")
    );
}

function render(frame, state, selected, hover) {
    const branches = [];
    const bounds = { pin: { left: 0, top: 0 }, w: frame.width, h: frame.height };
    const shapes = [],
        labels = [],
        layers = [];
    const hovered = frame.visible[hover];
    const focusPoint = hovered && (hovered.opacity ?? 1) >= 0.5 ? hovered : frame.visible[selected.id];
    // Follow only the ports feeding the highlighted conversation or topic.
    const focus = new Map();
    let first = 0;
    for (let p = focusPoint; p; p = p.parent) {
        focus.set(p, first);
        first += p.slot;
    }
    const active = (p) => p.node.id === frame.current || p.node.id === hover || p.node.id === state.selected;
    const lit = (p) => focus.has(p);
    const tint = (p) => (lit(p) ? palette.gold : p.node.color);
    const visible = (p) =>
        !p.hidden && p.x >= -20 && p.x <= frame.contentWidth + 20 && p.y >= -20 && p.y <= frame.height + 20;
    // In overview the root is a single emblem. During the first detail
    // step its title moves to the outlet as the individual ports appear.
    const opening = frame.opening ?? (frame.points[0].childCount ? 1 : 0);
    const dots = [];
    const occupied = [];
    for (const p of frame.points) {
        const opacity = p.ports ? 1 - opening : (p.opacity ?? 1);
        if (!visible(p) || opacity < 0.01) continue;
        const c = tint(p),
            r = p.r;
        const hot = active(p);
        const { x, y } = p;
        if (p.major || hot) {
            for (const m of [2.35, 1.84, 1.49]) dots.push(circle(x, y, r * m, fade(c, opacity, 0x07)));
            dots.push(circle(x, y, r + 4, palette.night + "00", fade(c, opacity, hot ? 0x63 : 0x35), 1));
        }
        dots.push(circle(x, y, r, fade(palette.night, opacity), fade(c, opacity), hot ? 2 : 1.55));
        if (p.major) {
            const d = Math.max(1, Math.round(r * 1.13));
            labels.push(
                ui.box({ pin: { left: x - r, top: y - r }, w: r * 2, h: r * 2, center: true, opacity }, [
                    art.symbol(p.node.icon, d, c),
                ])
            );
        } else if (hot || p.node.type !== "Session") {
            dots.push(circle(x, y, r * 0.39, fade(c, opacity)));
        }
        if (opacity > 0.95 && !p.ports) occupied.push({ x: x - r, y: y - r, w: r * 2, h: r * 2 });
    }
    const priority = (p) => {
        if (p.dragLabel) return Infinity;
        if (p.node.id === frame.current) return -2;
        return p.node.id === state.selected ? -1 : p.depth;
    };
    const marked = frame.visible[frame.current];
    for (const p of frame.points.slice().sort((a, b) => priority(a) - priority(b))) {
        // The terminal lights up just before the title fades in.
        const opacity = (p.opacity ?? 1) ** 2;
        if ((!p.dragLabel && !visible(p)) || opacity < 0.025) continue;
        const n = p.node;
        const here = n.id === frame.current;
        const pinned = state.pins[n.id];
        const hot = active(p);
        const root = !p.parent;
        const session = n.type === "Session";
        const terminal = session && p.depth === 1 && !frame.forest && !p.childCount;
        const size = root ? (frame.compact ? 10 : 12) : p.major || terminal ? 10 : 8;
        const overhead = (pinned ? 21 : 2) + (p.ports ? 32 * opening : 0);
        const small = frame.horizontal && frame.height < 760 ? 18 : 22;
        const start = p.x + p.r + (p.major ? 13 : 10);
        const centered = frame.horizontal ? root && !p.childCount : root || terminal;
        const left = frame.horizontal && root && !centered;
        const edge = frame.contentWidth - 8;
        const available = frame.forest
            ? frame.pitch -
              p.r -
              42 -
              (frame.horizontal ? (p.childCount ? frame.pitch * 0.18 : 0) : (p.depth - 1) * frame.indent)
            : frame.horizontal
              ? p.childCount
                  ? frame.pitch * (frame.compact ? 0.8 : 0.74) - p.r - 12
                  : Math.min(370, edge - start)
              : frame.pitch - (p.depth - 1) * frame.indent - p.r - 23;
        const right = p.x - (p.ports ? 13 : p.r + 12);
        const limit = root ? (left ? Math.min(350, right - 6) : 350) : Math.max(55, available);
        const room = root || centered ? edge - 6 : Math.max(55, edge - start);
        const count =
            !p.major || root
                ? ""
                : n.native
                  ? n.sessions - 1 + (n.sessions === 2 ? " descendant" : " descendants")
                  : n.onlySession
                    ? "Open session"
                    : n.sessions + (n.sessions === 1 ? " session" : " sessions");
        const title = retro.width(n.name, size, { tag: true });
        const width = Math.min(room, limit, Math.max(58, retro.width(count, 14) + 16, title + 16 + overhead));
        const w = p.dragLabel?.w ?? (here ? Math.max(current.width, width) : width);
        if (w < 48) continue;
        const wrap = frame.forest && title > w - overhead - 14;
        const height = frame.forest ? (p.major ? 40 : 26) + (wrap ? size + 3 : 0) : root ? 32 : p.major ? 42 : small;
        const h = height + (here ? current.height : 0);
        const anchor = left ? p.x - w / 2 + (right - p.x - w / 2) * opening : centered ? p.x - w / 2 : start;
        const x = p.dragLabel?.x ?? Math.max(6, Math.min(edge - w, anchor));
        const above = p.y - p.r - h - 12;
        const y = p.dragLabel
            ? p.dragLabel.y
            : root
              ? above + opening * (left ? p.y - h / 2 - above : p.ports ? p.r - 1 : 0)
              : centered
                ? p.y + p.r + 8
                : p.y - h / 2;
        if (!p.dragLabel && (y < 0 || y + h > frame.height)) continue;
        const box = { x, y, w, h: p.ports && !frame.horizontal ? h + 19 : h };
        const blocks = (o) => x < o.x + o.w + 1 && o.x < x + w + 1 && y < o.y + o.h + 1 && o.y < y + h + 1;
        const placed = p.dragLabel || (n.native && state.offsets[n.id]);
        if (!p.dragLabel && marked?.label && blocks(marked.label)) continue;
        if (!placed && !here && n.id !== state.selected && occupied.some(blocks)) continue;
        p.label = box;
        occupied.push(box);
        const color =
            hot && !root ? palette.gold : p.major ? palette.frost : session && !terminal ? palette.soft : palette.ink;
        const name = ui.row(
            { gap: p.ports ? 10 * opening : 5, align: "center" },
            [
                p.ports &&
                    ui.box({ w: 22 * opening, h: 22, opacity: opening, center: true }, [
                        art.symbol(n.icon, 22, palette.gold),
                    ]),
                frame.write("title-" + n.id, n.name, {
                    size,
                    tag: true,
                    wrap,
                    color,
                    maxW: w - overhead - 14,
                }),
                pinned && art.symbol("pin", 13, color),
            ].filter(Boolean)
        );
        labels.push(
            ui.col(
                {
                    key: "label-" + n.id,
                    opacity,
                    pin: { left: x, top: y },
                    w,
                    h,
                    pt: here ? current.height : 0,
                    gap: 1,
                    align: root || centered || frame.forest ? "center" : "start",
                    px: 7,
                    justify: "center",
                },
                [
                    chamfer.plate(
                        w,
                        h,
                        palette.night + (hot ? "EE" : "C9"),
                        (hot ? palette.gold : n.color) + (hot ? "8A" : "35"),
                        p.major ? 4 : 3
                    ),
                    here && current.render(w, n.name),
                    name,
                    count &&
                        frame.write("count-" + n.id, count, {
                            color: palette.soft,
                            size: 14,
                            maxW: w - 14,
                            cursor: false,
                        }),
                ].filter(Boolean)
            )
        );
    }
    for (const p of frame.points) {
        const draw = p.draw ?? 1;
        if (!p.parent || p.parent.hidden || draw <= 0) continue;
        const a = p.parent;
        if (
            Math.max(a.y, p.y) < 0 ||
            Math.min(a.y, p.y) > frame.height ||
            Math.max(a.x, p.x) < 0 ||
            Math.min(a.x, p.x) > frame.contentWidth
        )
            continue;
        const lanes = [];
        for (let lane = 0; lane < p.lanes; lane++) {
            const points = trace(p, frame, lane);
            if (draw < 1) traceTo(points, draw);
            const base = focus.get(p);
            const strong = base !== undefined && lane >= base && lane < base + focusPoint.lanes;
            const c = strong ? palette.gold : p.node.color;
            // Keep a dark channel between parallel traces even at the densest zoom.
            const size = Math.min(frame.gap * 0.62, strong ? 2.75 : p.major ? 2.15 : 1.9);
            function wire(width, alpha) {
                shapes.push({ kind: "polyline", points, color: fade(c, 1, alpha), width });
            }
            wire(size + 3, strong ? 0x25 : 0x0a);
            wire(size, strong ? 0xff : lit(p) ? 0x68 : p.major ? 0xc0 : 0xaa);
            if (a.ports || p.starts?.[lane] !== undefined) {
                shapes.push(circle(points[0][0], points[0][1], frame.gap * 0.3, palette.night, c, 1));
            }
            if (frame.flow && draw === 1 && (p.opacity ?? 1) === 1) {
                lanes.push({ points, color: c, strong });
            }
            if (draw < 1) {
                const [x, y] = points[points.length - 1];
                const glow = Math.min(1, draw * 12, (1 - draw) * 12);
                shapes.push(
                    circle(x, y, size * 3, fade(c, glow, 0x1f)),
                    circle(x, y, size * 1.6, fade(c, glow, 0x60)),
                    circle(x, y, size * 0.86, fade(palette.frost, glow))
                );
            }
        }
        if (lanes.length) branches.push({ depth: frame.forest ? p.depth - 1 : p.depth, lanes });
    }
    for (let i = 0; i < shapes.length; i += 360)
        layers.push(ui.canvas({ ...bounds, key: "traces-" + i, shapes: shapes.slice(i, i + 360) }));
    if (branches.length) layers.push(frame.flow.layer(frame, branches, bounds));
    if (frame.traffic) layers.push(frame.traffic);
    for (let i = 0; i < dots.length; i += 360)
        layers.push(ui.canvas({ ...bounds, key: "nodes-" + i, shapes: dots.slice(i, i + 360) }));
    return ui.box({ ...bounds, w: frame.contentWidth, clip: true }, [...layers, ...labels]);
}

module.exports = { layout, render };
