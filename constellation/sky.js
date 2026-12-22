const ui = require("@opencode/ui");
const palette = require("./palette");

// Fixed distant points stay still while the nearer particle layers move.
function sky(w, h, treeMode, shader) {
    const bounds = { pin: { left: 0, top: 0 }, w, h };
    const layers = [ui.box({ ...bounds, gradient: [palette.night, palette.space, palette.night], angle: 145 })];
    let seed = 13489;
    function random() {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    }
    function mist(x, y, size, c, strength) {
        const r = size * Math.min(w, h * 1.6);
        layers.push(
            ui.box({
                pin: { left: x * w - r, top: y * h - r },
                w: r * 2,
                h: r * 2,
                radial: r,
                gradient: [c + strength, c + "23", c + "00"],
            })
        );
    }

    if (treeMode) {
        mist(0.3, 0.41, 0.52, palette.navy, "59");
        mist(0.78, 0.52, 0.5, palette.umber, "34");
        const grid = [];
        for (let x = (w / 2) % 26; x < w; x += 26)
            for (let y = (h / 2) % 26; y < h; y += 26)
                grid.push({ kind: "rect", rect: [x, y, 1.35, 1.35], fill: palette.sky + "29" });
        for (let i = 0; i < grid.length; i += 420)
            layers.push(ui.canvas({ ...bounds, shapes: grid.slice(i, i + 420) }));
        return ui.box({ ...bounds, clip: true }, layers);
    }
    mist(0.67, 0.19, 0.62, palette.marine, "C4");
    mist(0.83, 0.28, 0.35, palette.azure, "7C");
    mist(0.52, 0.39, 0.27, palette.blue, "80");
    mist(0.48, 0.87, 0.49, palette.rust, "65");
    mist(0.18, 0.53, 0.23, palette.umber, "45");
    mist(0.84, 0.73, 0.31, palette.umber, "72");
    // The nebula shader supplies the distant lights in one pass. Keep the
    // canvas fallback within its 2,048-command budget, including halos.
    if (shader) return ui.box({ ...bounds, clip: true }, layers);
    const shapes = [];
    const tones = [palette.ice, palette.soft, palette.sand, palette.frost, palette.white];
    const count = Math.min(1900, Math.round(580 + (w * h) / 375));
    for (let i = 0; i < count && shapes.length <= 2045; i++) {
        const x = Math.round(random() * w);
        const y = Math.round(random() * h);
        const tint = tones[i % tones.length];
        // Most distant lights occupy a single pixel. Only a few have visible halos.
        const power = random() ** 4;
        if (power > 0.86) {
            const radius = 0.83 + 1.16 * ((power - 0.86) / 0.14) ** 3;
            const center = [x, y];
            shapes.push(
                { kind: "circle", center, radius: radius * 3.7, fill: tint + "0B" },
                { kind: "circle", center, radius: radius * 1.9, fill: tint + "2A" },
                { kind: "circle", center, radius, fill: tint + "DF" }
            );
            continue;
        }
        const alpha = Math.round(40 + power * 215).toString(16);
        const width = 0.74 + 0.63 * power;
        shapes.push({ kind: "rect", rect: [x, y, width, width], fill: tint + alpha });
    }
    layers.push(ui.canvas({ ...bounds, shapes }));
    return ui.box({ ...bounds, clip: true }, layers);
}
module.exports = { sky };
