// One softened gravity well per topic, with particles in local 3D coordinates.
// One shader block holds eight clouds (8 header floats + 7 per cloud).
// Each block has its own particle texture, all driven by the same clock.
const batchSize = 8;
const side = 36;
// One extra column holds the bulk displacement of each cloud. The gas
// and individual stars therefore respond to the same drag impulse.
const width = side * 2 + 1;
const height = side * batchSize;
const softening = 0.029;

function cloud(p) {
    let seed = p.seed * 1853 + 41;
    function random() {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    }

    const mass = 0.021 + 0.004 * Math.min(8, p.node.sessions);
    const grains = [];
    const count = 32 + Math.round(168 * p.strength);
    for (let i = 0; i < count; i++) {
        const r = 0.12 + 1.17 * random() ** 1.27;
        const a = random() * 2 * Math.PI;
        const z = 2 * random() - 1;
        const xy = Math.sqrt(1 - z * z);
        const cos = Math.cos(a),
            sin = Math.sin(a);
        // Random inclinations and eccentricities give a volume rather than a disc.
        const tilt = random() * 2 * Math.PI;
        const speed = r * Math.sqrt(mass / (r * r + softening) ** 1.5) * (0.53 + 0.58 * random());
        const east = speed * Math.cos(tilt);
        const north = speed * Math.sin(tilt);
        grains.push({
            x: r * cos * xy,
            y: r * sin * xy,
            z: r * z,
            vx: -sin * east - cos * z * north,
            vy: cos * east - sin * z * north,
            vz: xy * north,
            light: 0.16 + 0.84 * random() ** 3,
        });
    }
    return { id: p.node.id, seed: p.seed, strength: p.strength, mass, grains, dx: 0, dy: 0, vx: 0, vy: 0 };
}

function advance(c, dt) {
    // The whole cloud trails its star during a drag. Integrate the displaced
    // center separately so moving a topic cannot eject individual particles.
    c.vx -= (53 * c.dx + 9 * c.vx) * dt;
    c.vy -= (53 * c.dy + 9 * c.vy) * dt;
    c.dx += c.vx * dt;
    c.dy += c.vy * dt;
    for (const p of c.grains) {
        // Symplectic Euler under softened inverse-square gravity.
        const r2 = p.x * p.x + p.y * p.y + p.z * p.z + softening;
        const pull = (dt * c.mass) / (r2 * Math.sqrt(r2));
        p.vx -= p.x * pull;
        p.vy -= p.y * pull;
        p.vz -= p.z * pull;
        p.x += dt * p.vx;
        p.y += dt * p.vy;
        p.z += dt * p.vz;
    }
}

function project(c, k, pixels, eyeX, eyeY) {
    const header = (k * side * width + width - 1) * 4;
    pixels[header] = Math.round(128 + 127 * c.dx);
    pixels[header + 1] = Math.round(128 + 127 * c.dy);
    pixels[header + 3] = 255;
    for (const p of c.grains) {
        const depth = 1 / (1 - p.z * 0.25);
        const inertia = 0.64 + 0.3 * p.z;
        const x = side / 2 + 10 * depth * (p.x + c.dx * inertia - 0.31 * eyeX * p.z);
        const y = side / 2 + 10 * depth * (p.y + c.dy * inertia - 0.31 * eyeY * p.z);
        const ix = Math.floor(x),
            iy = Math.floor(y);
        if (ix < 0 || iy < 0 || ix >= side || iy >= side) continue;
        let at = ((k * side + iy) * width + ix * 2) * 4;
        const light = Math.floor(255 * p.light);
        if (pixels[at + 3]) {
            if (pixels[at + 7] < pixels[at + 3]) at += 4;
            if (light <= pixels[at + 3]) continue;
        }
        // Two sub-cell coordinates, depth and luminosity. Empty cells have zero alpha.
        pixels[at] = Math.round(255 * (x - ix));
        pixels[at + 1] = Math.round(255 * (y - iy));
        pixels[at + 2] = Math.max(0, Math.min(255, Math.round(128 + 80 * p.z)));
        pixels[at + 3] = light;
    }
}

function create(ctx) {
    const shaders = ctx.GetService("Shaders");
    const images = ctx.GetService("Images");
    const batches = [];
    const pixels = new Uint8Array(width * height * 4);
    const eye = { x: 0, y: 0, vx: 0, vy: 0 };
    let scene = { kind: "idle" };
    let clouds = [];
    let time = 0;
    let aim = { x: 0, y: 0 };
    const pointer = { x: 0, y: 0 };
    // Pointer movement affects the shader without rebuilding the map or its labels.
    function look(x, y) {
        pointer.x = x * 0.86;
        pointer.y = y * 0.86;
    }

    function pause() {
        if (scene.kind === "playing") task.cancel(scene.handle);
        scene = { kind: "idle" };
    }

    function stop() {
        pause();
        resize(0);
        clouds = [];
    }

    function upload() {
        for (const batch of batches) {
            if (!batch.image) continue;
            pixels.fill(0);
            for (let k = 0; k < batchSize && batch.start + k < clouds.length; k++) {
                project(clouds[batch.start + k], k, pixels, eye.x, eye.y);
            }
            images.UpdateRgba(batch.image, pixels, width, height);
        }
    }

    function play() {
        if (scene.kind === "playing" || !batches[0].uniformId) return;
        const run = { kind: "playing" };
        scene = run;
        run.handle = task.defer(async () => {
            while (scene === run) {
                const elapsed = await task.wait(1 / 30);
                if (scene !== run) return;
                // Bound catch-up after a slow frame or window suspension.
                const dt = Math.min(1 / 15, elapsed);
                time += dt;
                // A few microseconds of timer jitter should not double the
                // integration work. Subdivide only a genuinely long frame.
                const steps = dt > 1 / 24 ? 2 : 1;
                const h = dt / steps;
                for (let i = 0; i < steps; i++) {
                    eye.vx += ((aim.x + pointer.x - eye.x) * 82 - 14 * eye.vx) * h;
                    eye.vy += ((aim.y + pointer.y - eye.y) * 82 - 14 * eye.vy) * h;
                    eye.x += eye.vx * h;
                    eye.y += eye.vy * h;
                    for (const c of clouds) advance(c, h);
                }
                upload();
                for (const batch of batches) {
                    if (batch.uniformId) shaders.SetUniforms(batch.uniformId, [eye.x, batch.highlight, eye.y, time], 3);
                }
            }
        });
    }

    function resize(count) {
        while (batches.length > count) {
            const batch = batches.pop();
            if (batch.image) images.Release(batch.image);
            if (batch.uniformId) shaders.ReleaseUniforms(batch.uniformId);
        }
        while (batches.length < count) {
            batches.push({
                start: batches.length * batchSize,
                uniformId: shaders.Uniforms(new Array(64).fill(0)),
                image: images.CreateSurface(width, height),
            });
        }
    }

    function bind(points, target, playing) {
        aim = target;
        // Keep one pass for the sky even when the viewport is empty.
        resize(Math.max(1, Math.ceil(points.length / batchSize)));
        if (!playing || !points.length) pause();
        else play();
        const matches = (p, c) => c.id === p.node.id && c.seed === p.seed && c.strength === p.strength;
        if (points.length !== clouds.length || points.some((p, i) => !matches(p, clouds[i]))) {
            const previous = new Map(clouds.map((c) => [c.id, c]));
            clouds = points.map((p) => {
                const c = previous.get(p.node.id);
                return c && matches(p, c) ? c : cloud(p);
            });
            upload();
        }
        return batches.map((batch) => ({
            points: points.slice(batch.start, batch.start + batchSize),
            shader(values) {
                batch.highlight = values[4];
                values[3] = eye.x;
                values[5] = eye.y;
                values[6] = time;
                if (batch.uniformId) shaders.SetUniforms(batch.uniformId, values);
                return {
                    uniforms: values,
                    uniformId: batch.uniformId,
                    textures: batch.image ? [{ image: batch.image, fit: "stretch" }] : [],
                };
            },
        }));
    }

    function displace(id, dx, dy) {
        if (scene.kind !== "playing") return;
        const c = clouds.find((entry) => entry.id === id);
        if (!c) return;
        c.dx -= dx;
        c.dy -= dy;
        const limit = Math.max(1, Math.hypot(c.dx, c.dy) / 0.95);
        c.dx /= limit;
        c.dy /= limit;
    }
    return { stop, bind, displace, look };
}

module.exports = { create };
