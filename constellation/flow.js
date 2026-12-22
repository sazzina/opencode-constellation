const ui = require("@opencode/ui");

// Cumulative distances keep a constant speed through each miter.
function measure(points) {
    const distances = [0];
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
            b = points[i];
        distances.push(distances[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    return { points, distances, length: distances[distances.length - 1] };
}

function at(path, distance) {
    const { points, distances } = path;
    let i = 1;
    while (i < points.length - 1 && distances[i] < distance) i++;
    const a = points[i - 1],
        b = points[i];
    const t = (distance - distances[i - 1]) / (distances[i] - distances[i - 1] || 1);
    return { xy: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], i };
}

function traceTo(points, progress) {
    const path = measure(points);
    const tip = at(path, path.length * progress);
    points.length = tip.i + 1;
    points[tip.i] = tip.xy;
}

// One block of 64 floats fits six pulses. Each stores its head, the
// last two bends and the tail. Trim at a third bend instead of cutting across.
function pulse(values, path, progress, fade) {
    const head = path.length * progress;
    const end = Math.max(0, head - (path.strong ? 53 : 42));
    const tip = at(path, head);
    values.push(...tip.xy);
    let i = tip.i - 1;
    let bend = tip.xy;
    for (let k = 0; k < 2; k++) {
        if (path.distances[i] > end) bend = path.points[i--];
        values.push(...bend);
    }
    values.push(...at(path, Math.max(end, path.distances[i])).xy, path.color, fade * (path.strong ? 1.22 : 1));
}

function stream(values, branches, slots, time, period) {
    const count = Math.min(branches.length, slots);
    for (let i = 0; i < count; i++) {
        const clock = time / (period + i * 193) + ((0.17 + i * 0.618) % 1);
        const cycle = Math.floor(clock);
        const first = Math.floor((i * branches.length) / count);
        const span = Math.floor(((i + 1) * branches.length) / count) - first;
        const branch = branches[first + (cycle % span)];
        const path = branch[(i + Math.floor(cycle / span)) % branch.length];
        const progress = (clock - cycle) / 0.85;
        if (progress >= 1 || path.length < 12) continue;
        const fade = Math.min(1, progress * 10, (1 - progress) * 8);
        pulse(values, path, progress, fade);
    }
}

function create(shaders) {
    const shader = shaders.Load("glimmer.wgsl");
    const uniformId = shader && shaders.Uniforms(new Array(64).fill(0));
    if (!uniformId) return;

    function layer(frame, branches, bounds) {
        const main = [],
            tips = [];
        for (const branch of branches) {
            const paths = branch.lanes.map(({ points, color, strong }) => ({
                ...measure(points),
                color: parseInt(color.slice(1), 16),
                strong,
            }));
            (branch.depth === 1 ? main : tips).push(paths);
        }
        const slots = Math.min(main.length, Math.max(3, 6 - tips.length));
        frame.glow = (time) => {
            const values = [frame.width, frame.height, 0, 0];
            stream(values, main, slots, time, 2950);
            stream(values, tips, 6 - slots, time, 1640);
            values[2] = (values.length - 4) / 10;
            shaders.SetUniforms(uniformId, values);
        };
        return ui.shader({ ...bounds, key: "flow", shader, uniformId, pending: "hidden" }, [
            ui.box({ w: frame.width, h: frame.height, fill: "#FFFFFF00" }),
        ]);
    }
    return { layer };
}

module.exports = { create, traceTo };
