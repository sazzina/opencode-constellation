const palette = require("./palette");
const ui = require("@opencode/ui");
const art = require("./art");
const model = require("./model");
const systems = require("./systems");
const sky = require("./sky");
const nav = require("./navigation");
const circuit = require("./circuit");
const retro = require("./retro");
const chamfer = require("./chamfer");
const organize = require("./organize");

function near(x, y, box) {
    return x >= box.x && y >= box.y && x <= box.x + box.w && y <= box.y + box.h;
}

function overlaps(a, b) {
    return a.x < b.x + b.w + 3 && b.x < a.x + a.w + 3 && a.y < b.y + b.h + 2 && b.y < a.y + a.h + 2;
}

function hit(frame, event, dragging) {
    const x = event.x,
        y = event.y;
    if (x > (frame.contentWidth ?? frame.width)) return null;
    let candidate = null,
        dist = Infinity;
    for (const p of frame.points) {
        if (p.hidden || p.opacity < 0.5) continue;
        if (p.label && near(x, y, p.label)) return p;
        const d = Math.hypot(x - p.x, y - p.y);
        const radius = dragging ? Math.min(44, Math.max(18, p.r + 7)) : Math.max(p.r + 5, 12);
        if (d <= radius && d < dist) {
            candidate = p;
            dist = d;
        }
        for (const child of p.satellites || []) {
            if (child.label && near(x, y, child.label)) return child;
            const distance = Math.hypot(x - child.x, y - child.y);
            if (distance < Math.max(dragging ? 18 : 14, child.r + 6) && distance < dist) {
                candidate = child;
                dist = distance;
            }
        }
    }
    return candidate;
}

function bridgeAt(frame, e) {
    if (e.x > (frame.contentWidth ?? frame.width)) return;
    for (const p of frame.points) {
        if (p.note && near(e.x, e.y, p.note)) return { a: p, b: p, links: [p.references[0].link] };
    }
    for (const edge of frame.bridges) {
        for (let i = 1; i < edge.line.length; i++) {
            const a = edge.line[i - 1],
                b = edge.line[i];
            const dx = b[0] - a[0],
                dy = b[1] - a[1];
            const t = model.clamp(((e.x - a[0]) * dx + (e.y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
            if (Math.hypot(e.x - a[0] - t * dx, e.y - a[1] - t * dy) < 10) return edge;
        }
    }
}

// Both directions sample the same timeline. Make room first, then
// trace the finished routes so a corner stays put as the line passes it.
function unfold(low, high, amount) {
    const settle = 0.26;
    const t = nav.ease(amount / settle);
    const blend = (a, b) => a + t * (b - a);
    for (const key of ["gap", "portStep", "step", "pitch", "indent"]) {
        high[key] = blend(low[key], high[key]);
    }
    if (!low.points[0].childCount) high.opening = t;
    let tiers = 0;
    for (const p of high.points) {
        const old = low.visible[p.node.id];
        if (!old) {
            // An inspector expansion can uncover multiple generations.
            p.tier = (p.parent.tier ?? -1) + 1;
            tiers = Math.max(tiers, p.tier + 1);
            continue;
        }
        p.x = blend(old.x, p.x);
        p.y = blend(old.y, p.y);
        p.r = blend(old.r, p.r);
        if (p.starts) {
            p.starts = p.starts.map((end, i) => (end == null ? end : blend(old.starts?.[i] ?? old.y, end)));
        }
    }
    const progress = ((amount - settle) / (1 - settle)) * tiers;
    const arrival = 0.79;
    for (const p of high.points) {
        if (p.tier === undefined) continue;
        const phase = progress - p.tier;
        p.draw = model.clamp(phase / arrival, 0, 1);
        p.opacity = nav.ease((phase - arrival) / (1 - arrival));
    }
    return high;
}

function branches(state, tree, width, height, level, detail) {
    if (detail.kind === "branch") {
        const layout = (expanded) =>
            circuit.layout(
                { ...state, branches: { ...state.branches, [detail.id]: expanded } },
                tree,
                width,
                height,
                level
            );
        const high = layout(true);
        const parent = high.visible[detail.id];
        if (parent) parent.expanded = state.branches[detail.id];
        return unfold(layout(false), high, detail.value);
    }
    const high = circuit.layout(state, tree, width, height, Math.ceil(level));
    if (Number.isInteger(level)) return high;
    const low = circuit.layout(state, tree, width, height, Math.floor(level));
    return unfold(low, high, level - Math.floor(level));
}

// Keep a visible chat in place. A nested star is only drawn while its host
// cloud is visible, so reveal an offscreen one in its parent's own cluster.
function locate(state, tree, id, width, height) {
    const node = tree.by[id];
    state.selected = id;
    const clusters = state.view === "clusters";
    const rest = { kind: "rest" };
    const path = node.path.slice(0, -1);
    const start = path.indexOf(state.scope);
    const inView = (point, right) => {
        const margin = Math.min(clusters ? 80 : 150, right / 4);
        return point.x >= margin && point.x <= right - margin && point.y >= 100 && point.y <= height - 160;
    };
    if (clusters && start >= 0 && node.parent !== state.scope) {
        const scene = nav.clusters(state, tree, width, height, rest, model.depth(state, tree));
        const star = scene.visible[node.path[start + 1]].satellites.find((s) => s.node.id === id);
        if (star && inView(star, width)) return;
    }
    if (clusters ? node.parent !== state.scope : start < 0) {
        if (clusters) state.cameras[state.scope] = { ...state.camera };
        state.scope = clusters ? node.parent : node.projectKey;
        state.camera = nav.home();
    }
    const depth = model.depth(state, tree);
    if (!clusters) {
        path.slice(path.indexOf(state.scope)).forEach((key, index) => {
            if (!(state.branches[key] ?? index < depth)) state.branches[key] = true;
        });
    }
    const scene = clusters
        ? nav.clusters(state, tree, width, height, rest, depth)
        : circuit.layout(state, tree, width, height, depth);
    const point = scene.visible[id];
    if (inView(point, scene.contentWidth ?? width)) return;
    state.camera.x += (point.x - scene.mid.x) / scene.scale;
    state.camera.y += (point.y - scene.mid.y) / scene.scale;
}

function layout(state, tree, width, height, flight, motion, detail) {
    const isTree = state.view === "tree";
    const level = detail.kind === "easing" || detail.kind === "scrubbing" ? detail.value : model.depth(state, tree);
    const frame = isTree
        ? branches(state, tree, width, height, level, detail)
        : nav.clusters(state, tree, width, height, flight, level);
    frame.level = level;
    frame.bridges = isTree || tree.native ? nav.bridges(state, tree, frame) : [];
    frame.related = tree.related;
    frame.motion = motion;
    frame.eye = { x: 0, y: 0 };
    frame.depth = 0;
    if (!isTree && motion) {
        const t = flight.kind === "rest" ? 1 : nav.ease(flight.progress);
        const previous = flight.kind === "rest" ? state.camera : flight.camera;
        const travel = flight.kind === "rest" ? 0 : flight.kind === "entering" ? t - 1 : 1 - t;
        const depth = tree.by[state.scope].path.length - 1 + travel;
        const x = previous.x + (state.camera.x - previous.x) * t;
        const y = previous.y + (state.camera.y - previous.y) * t;
        const zoom = previous.zoom + (state.camera.zoom - previous.zoom) * t;
        // Slower motion in the distance. Node centers stay on their click targets.
        frame.depth = depth + Math.log(zoom) * 0.38;
        frame.eye = {
            x: 0.5 * Math.tanh(x / 340) + 0.44 * Math.sin(frame.depth * 2.8),
            y: 0.5 * Math.tanh(y / 310) + 0.42 * Math.sin(frame.depth * 2.1),
        };
    }
    return frame;
}

function references(frame) {
    const labels = [],
        sorted = frame.points;
    const occupied = sorted.map((p) => p.label).filter(Boolean);
    // Secondary labels never displace a session title.
    for (const p of sorted) {
        if (!p.references || !p.label) continue;
        const first = p.references[0];
        const name = first.topic.name + (p.references.length > 1 ? " +" + (p.references.length - 1) : "");
        const w = Math.min(196, retro.width(name, 8, { tag: true }) + 30);
        const box = {
            x: p.major ? p.x + p.r + 14 : p.label.x,
            y: p.major ? p.y - 10 : p.label.y + p.label.h + 4,
            w,
            h: 19,
        };
        if (box.x + w > frame.contentWidth || box.y + box.h > frame.height || occupied.some((o) => overlaps(o, box)))
            continue;
        occupied.push(box);
        p.note = box;
        labels.push(
            ui.row(
                {
                    key: "reference-" + p.node.id,
                    opacity: (p.opacity ?? 1) ** 2,
                    w,
                    h: box.h,
                    pin: { left: box.x, top: box.y },
                    align: "center",
                    gap: 5,
                    px: 6,
                },
                [
                    chamfer.plate(w, box.h, palette.night + "DF", palette.gold + "45", 3),
                    art.symbol("network", 13, palette.gold),
                    frame.write("ref-" + p.node.id, name, {
                        color: palette.gold,
                        maxW: w - 30,
                        size: 8,
                        tag: true,
                    }),
                ]
            )
        );
    }
    return labels;
}

function render(view, frame, state, selected, hover, send) {
    const w = frame.width,
        h = frame.height;
    const bounds = { pin: { left: 0, top: 0 }, w, h };
    const treeMode = state.view === "tree";
    const width = treeMode ? w : frame.skyWidth;
    const background = view.Memo("sky", width + "x" + h + state.view, () => sky.sky(width, h, treeMode, frame.shader));
    const layers = [!treeMode && frame.shader ? systems.clouds(frame, background, hover, state.particles) : background];
    if (treeMode) {
        if (!frame.native && frame.bridges.length)
            layers.push(ui.canvas({ ...bounds, shapes: art.strands(frame.bridges, frame.points) }));
        layers.push(circuit.render(frame, state, selected, hover));
        if (state.links) layers.push(...references(frame));
    } else {
        layers.push(systems.render(frame, state, hover));
    }
    if (!frame.points.some((p) => !p.hidden))
        layers.push(
            ui.row({ ...bounds, center: true }, [
                retro.text(
                    frame.native
                        ? frame.loading
                            ? "Loading conversations…"
                            : "No conversations yet. Start a session in OpenCode."
                        : "Add a topic in the inspector to begin.",
                    { size: 16, color: palette.soft, maxW: w - 48, wrap: true }
                ),
            ])
        );
    if (frame.native) {
        layers.push(organize.handles(frame, state));
        if (frame.bridges.length) layers.splice(1, 0, ...organize.connections(frame, hover, treeMode));
    }
    if (frame.drop) layers.push(...organize.preview(frame, treeMode));
    layers.push(
        ui.canvas(
            {
                ...bounds,
                key: "star-map",
                shapes: [],
                label: "Conversation map",
                onPointerDown: (e) => send("down", e),
                onPointerMove: (e) => send("move", e),
                onPointerUp: (e) => send("up", e),
                onScroll: (e) => send("wheel", e),
            },
            // Canvas pointer-up omits Rune's cancellation flag. Capture primary
            // gestures here so Escape and focus loss cannot commit a drop.
            [ui.box({ ...bounds, key: "map-drag", onDrag: (e) => send(e.cancelled ? "cancel-drag" : e.phase, e) })]
        )
    );
    return ui.box({ key: "map", w, h, clip: true, fill: palette.space }, layers);
}

module.exports = { layout, locate, render, hit, bridgeAt };
