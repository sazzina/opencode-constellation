const palette = require("./palette");
const ui = require("@opencode/ui");

// Fixed vector landmarks in a 24-point square, shared by the map and inspector.
const symbols = {
    clusters:
        "M9 3L10.6 8.4L16 10L10.6 11.6L9 17L7.4 11.6L2 10L7.4 8.4Z M18 13L19 16L22 17L19 18L18 21L17 18L14 17L17 16Z M18 3V7 M16 5H20",
    tree: "M12 21V3 M12 10L5 6 M12 14L20 9 M12 18L5 14 M5 6V3 M20 9V5 M5 14L2 14",
    arrange: "M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M17.5 13L18.8 16.2L22 17.5L18.8 18.8L17.5 22L16.2 18.8L13 17.5L16.2 16.2Z",
    play: "M6 3L21 12L6 21Z",
    pause: "M7 4V20H9V4Z M15 4V20H17V4Z",
    root: "M6 18L2 21L3 15A9 9 0 1 1 7 19Z M7 11H8 M11 11H12 M15 11H16",
    design: "M12 2L22 12L12 22L2 12Z M12 2V22 M2 12H22",
    writing: "M5 5L19 9L21 14L14 21L9 19Z M5 5L11 11 M11 12A1.5 1.5 0 1 0 14 12A1.5 1.5 0 1 0 11 12 M15 22L22 15",
    robot: "M12 3V7 M10 3H14 M5 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18V9Q3 7 5 7Z M8 12V14 M16 12V14 M10 17H14 M1 12V15 M23 12V15",
    slam: "M12 2A10 10 0 1 0 22 12 M12 6A6 6 0 1 0 18 12 M12 12L20 4 M11 12A1 1 0 1 0 13 12A1 1 0 1 0 11 12",
    vision: "M1.5 12Q12 -3 22.5 12Q12 27 1.5 12Z M8.5 12A3.5 3.5 0 1 0 15.5 12A3.5 3.5 0 1 0 8.5 12",
    electric:
        "M6 4.5H18Q19.5 4.5 19.5 6V18Q19.5 19.5 18 19.5H6Q4.5 19.5 4.5 18V6Q4.5 4.5 6 4.5Z M9 9H15V15H9Z M8 1V4 M12 1V4 M16 1V4 M8 20V23 M12 20V23 M16 20V23 M1 8H4 M1 12H4 M1 16H4 M20 8H23 M20 12H23 M20 16H23",
    motion: "M5 6L13 4L19 9L15 16 M4 7L9 13L6 20H2 M18 10L12 12L10 19H15 M3 4L1 7 M6 2H11",
    control: "M1 12H5L8 4L12 20L16 8L18 12H23",
    pin: "M8 3H16L15 5V10L19 14V15H5V14L9 10V5Z M12 15V22",
    star: "M12 1L13.4 9.5L21.5 6.5L15 12L21.5 17.5L13.4 14.5L12 23L10.6 14.5L2.5 17.5L9 12L2.5 6.5L10.6 9.5Z",
    target: "M9 4H4V9 M15 4H20V9 M4 15V20H9 M20 15V20H15 M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12",
    network:
        "M8 6L16 10 M8 18L16 14 M4 5A2.5 2.5 0 1 0 9 5A2.5 2.5 0 1 0 4 5 M4 19A2.5 2.5 0 1 0 9 19A2.5 2.5 0 1 0 4 19 M16 12A3 3 0 1 0 22 12A3 3 0 1 0 16 12",
};

function symbol(name, size, color) {
    if (!symbols[name]) return ui.icon(name, { size, color });
    return ui.canvas({
        w: size,
        h: size,
        viewBox: [24, 24],
        shapes: [{ kind: "path", d: symbols[name], stroke: color, strokeWidth: 1.8, cap: "round", join: "round" }],
    });
}

function dot(x, y, radius, fill) {
    return { kind: "circle", center: [x, y], radius, fill };
}

function logo() {
    const c = palette.ice;
    return ui.canvas({
        w: 32,
        h: 32,
        shapes: [
            {
                kind: "polyline",
                points: [
                    [4, 18],
                    [12, 6],
                    [28, 10],
                    [20, 26],
                    [4, 18],
                    [28, 10],
                ],
                color: palette.mist,
                width: 1.45,
            },
            dot(12, 6, 3.2, c),
            dot(4, 18, 3.4, palette.frost),
            dot(28, 10, 3, c),
            dot(20, 26, 2.8, palette.gold),
        ],
    });
}

// Measured on the blue (746,130) and warm (831,233) stars in the photo.
// Their cores are about 20 px across. The long spikes get very faint at
// 90 px and disappear around 140 px. The horizontal pair fades much sooner.
function profiles(cool) {
    const light = cool ? palette.blueLight : palette.warmLight;
    const outer = cool ? palette.blueRay : palette.warmRay;

    // Mirror the light profile across the star. An inner white spine and a
    // translucent skirt fall off separately, including at the sides of a ray.
    function profile(samples) {
        const stops = samples.map(([t, c]) => ({ offset: 0.5 + t * 0.5, color: c }));
        const mirrored = stops
            .slice(1)
            .reverse()
            .map((s) => ({ offset: 1 - s.offset, color: s.color }));
        return mirrored.concat(stops);
    }
    const spine = profile([
        [0, palette.white],
        [0.075, light + "DB"],
        [0.18, light + "64"],
        [0.4, outer + "52"],
        [0.66, outer + "25"],
        [1, outer + "00"],
    ]);
    const scatter = profile([
        [0, palette.white + "82"],
        [0.23, light + "39"],
        [0.47, outer + "17"],
        [1, outer + "00"],
    ]);
    return { spine, scatter };
}

const rays = [
    [0, 1, 14.6],
    [0.866, 0.5, 13.8],
    [-0.866, 0.5, 13.8],
    [1, 0, 4.8],
];
const blue = profiles(true);
const warm = profiles(false);

function starlight(shapes, x, y, r, color) {
    const distant = r < 2;
    const scale = Math.min(1, r / 7.5);
    const { spine, scatter } = color === palette.ice || color === palette.mist ? blue : warm;
    for (const [u, v, span] of rays) {
        const length = span * r * (0.38 + 0.52 * scale);
        const width = Math.max(0.59, r * (u === 1 ? 0.07 : 0.123));
        function ray(len, w, stops) {
            const from = [x - u * len, y - v * len];
            const to = [x + u * len, y + v * len];
            shapes.push({
                kind: "polygon",
                points: [from, [x - v * w, y + u * w], to, [x + v * w, y - u * w]],
                gradient: { kind: "linear", from, to, stops },
            });
        }
        if (!distant) ray(length * 0.82, width * 3.5, scatter);
        ray(length, width, spine);
    }
    if (distant) shapes.push(dot(x, y, r * 0.8, palette.white + "DE"));
}

// Nest translucent ribbons. Endpoint spread is roughly five times the waist.
// The centerline doubles as the hit target for link inspection.
function strands(bridges, pointsOnMap) {
    const shapes = [];
    for (const edge of bridges) {
        const a = edge.a,
            b = edge.b;
        const dx = b.x - a.x,
            dy = b.y - a.y;
        const length = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / length,
            ny = dx / length;
        // Only deflect a direct link if another waypoint or its label blocks it.
        const blocked = pointsOnMap.some((p) => {
            if (p === a || p === b) return false;
            const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length);
            return t > 0 && t < 1 && Math.abs((p.x - a.x) * nx + (p.y - a.y) * ny) < p.r + 16;
        });
        const bend = blocked ? -Math.sign(dx || 1) * Math.min(length * 0.21, 40) : 0;
        const points = [];
        for (let j = 0; j <= 20; j++) {
            const t = j / 20,
                shift = 4 * t * (1 - t) * bend;
            points.push([a.x + t * dx + nx * shift, a.y + t * dy + ny * shift]);
        }
        edge.line = points;
        for (let i = 0; i < 7; i++) {
            const extent = Math.min(30, length / 6) * (1 - i * 0.13);
            const sides = [[], []];
            for (let j = 0; j < points.length; j++) {
                const half = extent * (0.18 + 0.82 * Math.pow((j - 10) / 10, 2));
                const tip = Math.pow(Math.abs(j - 10) / 10, 10) * extent * (j < 10 ? -0.58 : 0.58);
                const x = points[j][0] + (tip * dx) / length,
                    y = points[j][1] + (tip * dy) / length;
                sides[0].push([x + half * nx, y + half * ny]);
                sides[1].push([x - half * nx, y - half * ny]);
            }
            const alpha = edge.highlight
                ? ["05", "06", "08", "0A", "0C", "0D", "10"]
                : ["03", "04", "05", "06", "07", "08", "08"];
            shapes.push({
                kind: "polygon",
                points: sides[0].concat(sides[1].reverse()),
                fill: (edge.highlight ? palette.ice : palette.gold) + alpha[i],
            });
        }
    }
    return shapes;
}

module.exports = { symbol, starlight, logo, strands };
