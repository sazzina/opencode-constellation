const ui = require("@opencode/ui");
const model = require("./model");
const palette = require("./palette");
const retro = require("./retro");
const chamfer = require("./chamfer");

function points(frame) {
    return frame.points.flatMap((p) => (p.satellites?.length ? [p, ...p.satellites] : p));
}

function handles(frame, state) {
    const width = frame.contentWidth ?? frame.width;
    const shapes = [];
    frame.handles = [];
    for (const p of points(frame)) {
        if (!p.node.native || p.hidden || p.opacity < 0.5) continue;
        const box = p.label && p.label.x >= 0 ? p.label : null;
        const x = box ? box.x + 2 : p.x - Math.min(p.r, 14) - 8;
        const y = box ? box.y + box.h / 2 : p.y - 6;
        if (x < 0 || y < 0 || x > width || y > frame.height) continue;
        p.handle = { x, y };
        frame.handles.push({ x, y, point: p });
        if (frame.drop?.handle && frame.drop.node.id === p.node.id) continue;
        if (frame.overview?.colors) {
            const tint = frame.overview.colors.get(p.node.id) ?? palette.muted;
            shapes.push({
                kind: "circle",
                center: [x, y],
                radius: 7.5,
                fill: tint + "25",
                stroke: tint,
                strokeWidth: tint === palette.muted ? 1 : 2,
            });
        }
        const color = state.pins[p.node.id] ? palette.muted : palette.ice;
        shapes.push({
            kind: "circle",
            center: [x, y],
            radius: 5,
            fill: frame.related(p.node).length ? palette.azure : palette.space,
            stroke: color,
            strokeWidth: 2,
        });
    }
    return ui.canvas({ pin: { left: 0, top: 0 }, w: frame.width, h: frame.height, shapes });
}

function arc(a, b, bend) {
    return Array.from({ length: 21 }, (_, i) => {
        const t = i / 20;
        return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 4 * t * (1 - t) * bend];
    });
}

// Shade just the strip around this arc. The canvas also covers hosts without
// shaders and the first frame while the GPU pipeline is being prepared.
function strand(frame, key, a, b, bend, hot) {
    const left = Math.max(0, Math.floor(Math.min(a.x, b.x) - 32));
    const top = Math.max(0, Math.floor(Math.min(a.y, b.y) - bend - 32));
    const w = Math.min(frame.width, Math.ceil(Math.max(a.x, b.x) + 32)) - left;
    const h = Math.min(frame.height, Math.ceil(Math.max(a.y, b.y) + 32)) - top;
    if (w <= 0 || h <= 0) return;
    const bounds = { pin: { left, top }, w, h };
    const start = { x: a.x - left, y: a.y - top };
    const end = { x: b.x - left, y: b.y - top };
    const path = arc(start, end, bend);
    const shapes = [16, 10, 6, 3, 1.5].map((width, i) => ({
        kind: "polyline",
        points: path,
        width,
        color: (hot ? palette.ice : palette.mist) + ["04", "08", "0C", "11", "16"][i],
    }));
    for (const tip of [path.slice(0, 5), path.slice(-5)]) {
        shapes.push({ kind: "polyline", points: tip, width: 9, color: palette.ice + "0B" });
    }
    if (!frame.filament) return ui.canvas({ ...bounds, shapes });
    return ui.shader(
        {
            ...bounds,
            key,
            shader: frame.filament,
            uniforms: [w, h, start.x, start.y, end.x, end.y, bend, Number(hot)],
        },
        [ui.canvas({ w, h, shapes })]
    );
}

function connections(frame, hover, treeMode) {
    const layers = [];
    const shapes = [];
    for (const [index, edge] of frame.bridges.entries()) {
        const a = edge.a.handle ?? edge.a;
        const b = edge.b.handle ?? edge.b;
        const hot = edge.highlight || edge.a.node.id === hover || edge.b.node.id === hover;
        const bend = Math.min(64, Math.hypot(a.x - b.x, a.y - b.y) * 0.18);
        edge.line = arc(a, b, bend);
        if (!treeMode) {
            const layer = strand(frame, "strand-" + index, a, b, bend, hot);
            if (layer) layers.push(layer);
            continue;
        }
        shapes.push({
            kind: "polyline",
            points: edge.line,
            width: hot ? 3 : 2,
            color: hot ? palette.ice : palette.mist + "D9",
            dash: [6, 5],
        });
    }
    if (shapes.length) layers.push(ui.canvas({ pin: { left: 0, top: 0 }, w: frame.width, h: frame.height, shapes }));
    return layers;
}

function handleAt(frame, e) {
    return frame.handles?.find((h) => Math.hypot(h.x - e.x, h.y - e.y) <= 7);
}

function inside(box, e) {
    return e.x >= box.x && e.x <= box.x + box.w && e.y >= box.y && e.y <= box.y + box.h;
}

// The first fan of a focused vertical tree runs left-to-right. The project
// overview, deeper branches and horizontal trees stack siblings top-to-bottom.
function gaps(frame, tree, state, node) {
    const across = !frame.forest && !frame.horizontal && node.parent === state.scope;
    const axis = across ? "x" : "y";
    const siblings = tree.by[node.parent].children;
    const from = siblings.indexOf(node);
    const slots = [];
    for (let i = 0; i <= siblings.length; i++) {
        const to = i > from ? i - 1 : i;
        if (to === from || state.pins[siblings[to].id]) continue;
        const a = frame.visible[siblings[i - 1]?.id];
        const b = frame.visible[siblings[i]?.id];
        if (!a && !b) continue;
        const pos = a && b ? (a[axis] + b[axis]) / 2 : a ? a[axis] + 30 : b[axis] - 30;
        const x = across ? pos : (b ?? a).x;
        const y = across ? (b ?? a).y - 22 : pos;
        const w = across ? 20 : 88;
        const h = across ? 52 : 18;
        slots.push({ x: x - w / 2, y: y - h / 2, w, h, across, to });
    }
    return slots;
}

function target(frame, tree, state, node, e, hit, handle) {
    const width = frame.contentWidth ?? frame.width;
    const project = handle && node.moved && { x: width / 2 - 120, y: 12, w: 240, h: 38 };
    const slots =
        !handle && state.view === "tree" && node.parent !== "root" && node.id !== state.scope
            ? gaps(frame, tree, state, node)
            : [];
    const base = { x: e.x, y: e.y, node, project, slots, handle };
    if (state.pins[node.id]) {
        return { ...base, project: null, slots: [], kind: "blocked", text: "Unpin this conversation first" };
    }
    if (!inside({ x: 0, y: 0, w: width, h: frame.height }, e)) {
        return { ...base, kind: "blocked", text: "Drop inside the map" };
    }
    if (!handle) {
        const slot = slots.find((s) => inside(s, e));
        if (slot) return { ...base, kind: "order", slot, text: "Move to position " + (slot.to + 1) };
        return { ...base, kind: "move" };
    }
    const returning = project && inside(project, e);
    const point = returning ? null : hit;
    const destination = returning ? tree.by[node.projectKey] : tree.by[point?.node.id];
    if (!destination || destination === node) return { ...base, kind: "cancel", text: "Release to cancel" };
    const parent = destination.onlySession ?? destination;
    if (parent.type === "Project" && parent.id !== node.projectKey) {
        return { ...base, kind: "choose", point, projectID: parent.id, text: "Choose a chat in " + parent.name };
    }
    if (model.canConnect(node, parent)) {
        if (tree.related(node).includes(parent)) {
            return { ...base, kind: "blocked", point, text: "Already connected" };
        }
        return { ...base, kind: "connect", point, other: parent, text: "Connect to " + parent.name };
    }
    const problem = model.linkProblem(state, node, parent);
    if (problem) return { ...base, kind: "blocked", point, text: problem };
    const text = parent.native ? "Nest under " + parent.name : "Return to " + parent.name;
    return { ...base, kind: "link", point, parent, text };
}

// Translate the freshly laid out frame, leaving the stored coordinates alone
// until release. Keep the original grab point even when crossing another label.
function movePreview(frame, gesture, state) {
    const drop = frame.drop;
    if (drop?.kind !== "move" && drop?.kind !== "order") return;
    const dx = drop.x - gesture.x;
    const dy = drop.y - gesture.y;
    const moving = new Set();
    for (const p of points(frame)) {
        const id = p.node.id;
        if (state.pins[id] || (id !== drop.node.id && !moving.has(p.node.parent))) continue;
        moving.add(id);
        p.x += dx;
        p.y += dy;
        if (id !== drop.node.id || !gesture.label) continue;
        const box = gesture.label;
        p.dragLabel = { ...box, x: box.x + dx, y: box.y + dy };
    }
}

// Capture the other tags before the moving branch can obscure any of them.
function obstacles(frame, state, node) {
    if (state.view !== "tree") return [];
    return frame.points
        .filter((p) => p.label && (!p.node.path.includes(node.id) || state.pins[p.node.id]))
        .map((p) => p.label);
}

// Dropping a tag directly on another one would leave the lower tag
// unreadable. Settle in the nearest free row in the same column.
function settleY(gesture, dx, dy, height) {
    const box = gesture.label;
    if (!box || !gesture.obstacles.length) return dy;
    const x = box.x + dx;
    const y = box.y + dy;
    const rows = gesture.obstacles.filter((b) => x < b.x + b.w && b.x < x + box.w);
    const free = (top) => rows.every((b) => top >= b.y + b.h + 4 || top + box.h + 4 <= b.y);
    if (free(y)) return dy;
    const closest = rows
        .flatMap((b) => [b.y - box.h - 4, b.y + b.h + 4])
        .sort((a, b) => Math.abs(a - y) - Math.abs(b - y))
        .find((top) => top >= 0 && top + box.h <= height && free(top));
    return (closest ?? y) - box.y;
}

function preview(frame, treeMode) {
    const drop = frame.drop;
    const cross = drop.kind === "connect" || drop.kind === "choose";
    const color =
        drop.kind === "blocked"
            ? "#FF9285"
            : drop.kind === "link" || drop.kind === "order"
              ? palette.gold
              : palette.ice;
    const handle = drop.handle && frame.handles.find((h) => h.point.node.id === drop.node.id);
    const shapes = [];
    const cloud = handle && cross && !treeMode;
    if (handle && !cloud) {
        shapes.push({
            kind: "polyline",
            points: [
                [handle.x, handle.y],
                [drop.x, drop.y],
            ],
            color,
            width: 2,
            ...(cross ? { dash: [6, 5] } : {}),
        });
    }
    for (const s of drop.slots) {
        const x = s.x + s.w / 2;
        const y = s.y + s.h / 2;
        const points = s.across
            ? [
                  [x, s.y],
                  [x, s.y + s.h],
              ]
            : [
                  [s.x, y],
                  [s.x + s.w, y],
              ];
        const active = s === drop.slot;
        shapes.push({
            kind: "polyline",
            points,
            color: active ? palette.gold : palette.ice + "99",
            width: active ? 5 : 2,
        });
    }
    if (drop.point) {
        const p = drop.point;
        shapes.push({
            kind: "circle",
            center: [p.x, p.y],
            radius: model.clamp(p.r + 6, 12, 26),
            fill: color + "42",
            stroke: color,
            strokeWidth: 2,
        });
        const b = p.label;
        if (b)
            shapes.push({
                kind: "rect",
                rect: [b.x, b.y, b.w, b.h],
                fill: color + "25",
                stroke: color,
                strokeWidth: 2,
            });
    }
    if (drop.handle) {
        shapes.push({
            kind: "circle",
            center: [drop.x, drop.y],
            radius: 5,
            fill: frame.related(drop.node).length ? palette.azure : palette.space,
            stroke: color,
            strokeWidth: 2,
        });
    }
    const overlay = ui.canvas({ pin: { left: 0, top: 0 }, w: frame.width, h: frame.height, shapes });
    if (drop.kind === "move") return shapes.length ? [overlay] : [];
    const width = frame.contentWidth ?? frame.width;
    const w = Math.min(width - 12, 320, retro.width(drop.text, 14) + 24);
    const left = model.clamp(drop.x - w / 2, 6, width - w - 6);
    const top = model.clamp(drop.y > 80 ? drop.y - 56 : drop.y + 26, 6, frame.height - 38);
    const project = drop.project;
    return [
        cloud && strand(frame, "strand-preview", handle, drop, 0, true),
        overlay,
        project &&
            ui.row({ pin: { left: project.x, top: project.y }, w: project.w, h: project.h, center: true }, [
                chamfer.plate(
                    project.w,
                    project.h,
                    palette.panel,
                    drop.kind === "link" && !drop.point ? palette.gold : palette.ice
                ),
                retro.text("Drop here to return to project", { size: 14, color: palette.frost }),
            ]),
        ui.row({ pin: { left, top }, w, h: 32, center: true }, [
            chamfer.plate(w, 32, palette.night, color),
            retro.text(drop.text, { size: 14, color, maxW: w - 16 }),
        ]),
    ].filter(Boolean);
}

// One undo entry per window. Values in these maps are replaced, never edited
// in place. A cancelled gesture never reaches this snapshot or the store.
function snapshot(state) {
    return {
        membership: { ...state.membership },
        connections: state.connections,
        connectionIDs: { ...state.connectionIDs },
        order: { ...state.order },
        branches: { ...state.branches },
        offsets: { ...state.offsets },
        clusterOffsets: { ...state.clusterOffsets },
        starOffsets: { ...state.starOffsets },
    };
}

function apply(drop, gesture, frame, tree, state, stamp) {
    const node = drop.node;
    if (drop.kind === "connect") return model.connection(state, node, drop.other, true, stamp);
    if (drop.kind === "disconnect") return model.connection(state, node, drop.other, false);
    if (drop.kind === "link") {
        if (!model.link(state, node, drop.parent)) return false;
        // Search can target a conversation inside a collapsed branch.
        if (state.view === "tree" && drop.parent.native) {
            for (const id of drop.parent.path.slice(1)) state.branches[id] = true;
        }
        return true;
    }
    if (drop.kind === "order") {
        const siblings = tree.by[node.parent].children.map((n) => n.id);
        const movable = siblings.filter((id) => !state.pins[id]);
        const to = movable.indexOf(siblings[drop.slot.to]);
        movable.splice(movable.indexOf(node.id), 1);
        movable.splice(to, 0, node.id);
        let index = 0;
        state.order[node.parent] = siblings.map((id) => (state.pins[id] ? id : movable[index++]));
        model.alignBranch(state, node, tree.by[node.parent]);
        return true;
    }
    if (drop.kind !== "move") return false;
    const dx = drop.x - gesture.x;
    const dy = drop.y - gesture.y;
    if (state.view === "clusters") {
        const offsets = gesture.embedded ? state.starOffsets : state.clusterOffsets;
        model.shift(offsets, node.id, dx / frame.scale, dy / frame.scale);
        return true;
    }
    model.shiftBranch(state, node, dx / frame.scale, settleY(gesture, dx, dy, frame.height) / frame.scale);
    return true;
}

// Repacking a row or cloud can move pinned neighbors even though their own
// offsets did not change. Compensate in the current map's coordinate space.
function keepPins(before, after, state) {
    const previous = new Map(points(before).map((p) => [p.node.id, p]));
    const changes = new Map();
    for (const p of points(after)) {
        const id = p.node.id;
        const parent = p.embedded && changes.get(p.node.parent);
        const old = previous.get(id);
        if (!old || !state.pins[id]) {
            if (parent) changes.set(id, parent);
            continue;
        }
        const x = (old.x - p.x) / after.scale;
        const y = (old.y - p.y) / after.scale;
        const offsets = state.view === "tree" ? state.offsets : p.embedded ? state.starOffsets : state.clusterOffsets;
        if (x || y || parent) model.shift(offsets, id, x - (parent?.x ?? 0), y - (parent?.y ?? 0));
        changes.set(id, { x, y });
    }
}

module.exports = { handles, handleAt, connections, target, movePreview, obstacles, preview, snapshot, apply, keepPins };
