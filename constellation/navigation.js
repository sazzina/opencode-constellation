// Every branch has a local coordinate system. Crossing into a new cluster
// resets the scale so repeated zooms never accumulate huge world coordinates.
const places = [
    [0.185, 0.322, 1.12],
    [0.65, 0.236, 0.94],
    [0.438, 0.493, 1.12],
    [0.812, 0.63, 1.05],
    [0.244, 0.735, 0.86],
    [0.58, 0.79, 0.82],
];

function home() {
    return { x: 0, y: 0, zoom: 1 };
}
function mix(a, b, t) {
    return a + (b - a) * t;
}
function ease(t) {
    const f = Math.min(1, Math.max(0, t));
    return f * f * (3 - 2 * f);
}

function seed(node) {
    let value = 7;
    for (let i = 0; i < node.id.length; i++) value = (value * 31 + node.id.charCodeAt(i)) % 8191;
    return value + 10;
}

// Use the whole branch, including hidden generations. The curve keeps small
// differences visible without letting a large project wash out its neighbors.
function richness(node) {
    const count = node.sessions - Number(node.type === "Session");
    return 1 - 1 / Math.sqrt(1 + count / 2);
}

// Satellites use the same arrangement as the full-size field they expand into.
function slot(parent, i) {
    const count = parent.children.length;
    if (count === 1) return [0.5, 0.48, 1.1];
    if (count === 2)
        return [
            [0.289, 0.39, 1.15],
            [0.704, 0.56, 0.96],
        ][i];
    if (count === 3)
        return [
            [0.205, 0.4, 1.07],
            [0.54, 0.639, 0.99],
            [0.774, 0.278, 1.18],
        ][i];
    if (count === 4)
        return [
            [0.21, 0.31, 1.06],
            [0.74, 0.255, 0.93],
            [0.41, 0.674, 1.16],
            [0.82, 0.66, 0.93],
        ][i];
    return places[i] || [0.5, 0.5, 1];
}

// Nested stars have a real session and a hit target at every visible scale.
// Their cloud radius shrinks faster than their luminous core, keeping small
// branches legible and the next zoom anchored on its actual star.
function embedded(node, parent, i, state, scale) {
    const count = parent.node.children.length;
    let [u, v] = count === 1 ? [0.77, 0.235] : count === 2 ? (i ? [0.755, 0.59] : [0.25, 0.32]) : slot(parent.node, i);
    if (parent.embedded && count <= 2) {
        // Grow out toward empty space, away from the ancestor core.
        u = 0.5 + (i ? -0.12 : 0.29) * parent.side;
        v = parent.above ? 0.16 + i * 0.16 : 0.84 - i * 0.16;
    }
    if (count > 6) {
        const cols = Math.ceil(Math.sqrt(Math.min(16, count) * 1.35));
        const rows = Math.ceil(Math.min(16, count) / cols);
        u = ((i % cols) + 0.5) / cols;
        v = (Math.floor(i / cols) + 0.5) / rows;
    }
    // Keep the parent's core clear, including the central cell of odd grids.
    if (Math.hypot(u - 0.5, v - 0.5) < 0.14) {
        u += u > 0.5 ? 0.14 : -0.14;
        v -= 0.14;
    }
    const id = seed(node);
    const strength = richness(node);
    const span = parent.span;
    const layer = parent.layer + 1;
    const delta = state.starOffsets?.[node.id];
    return {
        node,
        seed: id,
        layer,
        embedded: true,
        above: v < 0.5,
        side: u < 0.5 ? -1 : 1,
        x: parent.x + (u - 0.5) * span * 2.65 + (delta?.x ?? 0) * scale,
        y: parent.y + (v - 0.5) * span * 2.05 + (delta?.y ?? 0) * scale,
        span: span * (count < 3 ? 0.47 : count < 6 ? 0.37 : 0.27),
        r: Math.max(2.05, (3.7 + 3.5 * strength) * Math.min(1.5, Math.sqrt(span / 104))),
        strength,
    };
}

function satellites(point, layers, state, scale) {
    const stars = [];
    // Breadth first, so a deep first branch doesn't crowd out its siblings.
    for (let i = -1; i < stars.length && stars.length < 64; i++) {
        const parent = i === -1 ? point : stars[i];
        if (parent.layer >= layers) break;
        if (parent.span < 11) continue;
        const count = Math.min(parent.node.children.length, 16, 64 - stars.length);
        for (let j = 0; j < count; j++) {
            const star = embedded(parent.node.children[j], parent, j, state, scale);
            if (
                !state.starOffsets?.[star.node.id] &&
                (Math.hypot(star.x - point.x, star.y - point.y) < 14 ||
                    stars.some((p) => Math.abs(star.x - p.x) < 10 && Math.abs(star.y - p.y) < 10))
            )
                continue;
            stars.push(star);
        }
    }
    return stars;
}

function galaxy(state, tree, width, height, scope, camera, layers) {
    const scale = Math.max(0.3, Math.min(width / 1300, (height - 48) / 730)) * camera.zoom;
    const mid = { x: width / 2, y: height / 2 - 15 };
    const points = [],
        visible = {};
    const root = tree.by[scope];
    const count = root.children.length;
    const dense = count > 6;
    const cols = dense ? Math.min(6, Math.max(2, Math.floor(width / 218)), Math.ceil(Math.sqrt(count * 1.25))) : 1;
    const rows = Math.ceil(count / cols);
    const rowHeight = Math.max(155, (height - 126) / Math.max(1, Math.min(4, rows)));
    for (const [i, node] of root.children.entries()) {
        const [x, y, r] = slot(root, i);
        const branch = node.children.length > 0;
        const n = seed(node);
        const dx = dense ? (((i % cols) + 0.5 + 0.043 * Math.sin(n)) / cols - 0.5) * width : (x - 0.5) * width;
        const dy = dense
            ? 60 + rowHeight * (Math.floor(i / cols) + 0.38 + 0.047 * Math.cos(n)) - mid.y
            : (y - 0.5) * (height - 76) - 12;
        const radius = dense
            ? Math.min(rowHeight * 0.43, (width / cols) * 0.32) * camera.zoom * (branch ? 1.13 : 0.8)
            : 95 * r * scale * (count === 1 ? 1.58 : 1) * (branch ? 1.2 : 0.87);
        const delta = state.clusterOffsets[node.id] || { x: 0, y: 0 };
        const point = {
            x: mid.x + dx * camera.zoom + (delta.x - camera.x) * scale,
            y: mid.y + dy * camera.zoom + (delta.y - camera.y) * scale,
            r: Math.max(18, radius),
            span: Math.max(18, radius),
            column: dense ? (width / cols) * camera.zoom : width,
            layer: 1,
            node,
            dense,
            strength: richness(node),
            seed: scope === "root" ? i + 1 : seed(node),
            opacity: 1,
            labelOpacity: 1,
            starOpacity: 1,
        };
        point.satellites =
            point.x > -2 * point.r &&
            point.y > -2 * point.r &&
            point.x < width + 2 * point.r &&
            point.y < height + 2 * point.r
                ? satellites(point, layers, state, scale)
                : [];
        points.push(point);
        visible[node.id] = point;
    }
    return { width, height, mid, scale, points, visible, bridges: [], dense };
}

// Project the two adjacent scales into the same frame. On the way out
// we run this transform backwards, returning to the previous pan and zoom.
function clusters(state, tree, width, height, flight, layers) {
    const result = galaxy(state, tree, width, height, state.scope, state.camera, layers);
    if (flight.kind === "rest") return result;
    const previous = galaxy(state, tree, width, height, flight.from, flight.camera, layers);
    const inward = flight.kind === "entering";
    const outer = inward ? previous : result,
        inner = inward ? result : previous;
    const chosen = outer.visible[inward ? state.scope : flight.from];
    if (!chosen) return result;
    const t = inward ? flight.progress : 1 - flight.progress;
    const amount = ease(t);
    const start = { x: chosen.x, y: chosen.y };
    const center = { x: mix(start.x, inner.mid.x, amount), y: mix(start.y, inner.mid.y, amount) };
    const mag = Math.pow(Math.max(2, Math.min(7, width / (chosen.r * 2.18))), amount);
    const origins = inner.points.map((p, i) => embedded(p.node, chosen, i, state, outer.scale));
    function project(p) {
        p.x = center.x + (p.x - start.x) * mag;
        p.y = center.y + (p.y - start.y) * mag;
        p.r *= mag;
    }
    for (const p of outer.points) {
        project(p);
        p.opacity = 1 - ease((t - 0.22) / 0.52);
        p.labelOpacity = 1 - ease(t / 0.28);
        p.starOpacity = 1 - ease((t - 0.1) / 0.45);
        for (const s of p.satellites) {
            project(s);
            s.r /= Math.sqrt(mag);
        }
    }
    for (const [i, p] of inner.points.entries()) {
        const origin = origins[i];
        project(origin);
        const k = ease((t - 0.25) / 0.75);
        const dx = mix(origin.x, p.x, k) - p.x,
            dy = mix(origin.y, p.y, k) - p.y;
        const ratio = mix(0.12, 1, amount);
        for (const s of p.satellites) {
            s.x = p.x + dx + (s.x - p.x) * ratio;
            s.y = p.y + dy + (s.y - p.y) * ratio;
            s.r *= ratio;
        }
        p.x += dx;
        p.y += dy;
        p.r *= ratio;
        p.opacity = ease((t - 0.14) / 0.57);
        p.starOpacity = ease((t - 0.18) / 0.32);
        p.labelOpacity = ease((t - 0.59) / 0.33);
    }
    return { ...result, points: [...outer.points, ...inner.points].filter((p) => p.opacity > 0.001) };
}

function bridges(state, tree, frame) {
    if (!tree.links.length || (!tree.native && !state.links)) return [];
    const grouped = [];
    const stars = new Map();
    if (state.view === "clusters") {
        for (const p of frame.points) {
            for (const star of p.satellites) stars.set(star.node.id, star);
        }
    }
    function resolve(n) {
        for (let i = n.path.length - 1; i > 0; i--) {
            const p = frame.visible[n.path[i]] ?? stars.get(n.path[i]);
            if (p && (p.opacity ?? 1) >= 0.5) return p;
        }
        return null;
    }
    for (const link of tree.links) {
        const a = resolve(link.from),
            b = resolve(link.to);
        if (a === b) continue;
        if (!a || !b) {
            if (tree.native) continue;
            // A destination outside this tree gets a short annotation at its
            // visible endpoint. Opening it shows the same evidence as the strand.
            const visible = a || b;
            const other = a ? link.to : link.from;
            if (!visible.references) visible.references = [];
            visible.references.push({ link, topic: tree.by[other.parent] });
            continue;
        }
        const prev = grouped.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
        if (prev) prev.links.push(link);
        else
            grouped.push({
                a,
                b,
                links: [link],
                highlight: a.node.id === state.selected || b.node.id === state.selected,
            });
    }
    return grouped;
}

module.exports = { home, ease, clusters, bridges };
