const ui = require("@opencode/ui");

function plate(w, h, fill, border, cut = 4, strokeWidth = 1) {
    const d = border ? strokeWidth / 2 : 0;
    const x = w - d;
    const y = h - d;
    const c = Math.min(cut, w / 2 - d, h / 2 - d);
    const shape = {
        kind: "polygon",
        points: [
            [d + c, d],
            [x - c, d],
            [x, d + c],
            [x, y - c],
            [x - c, y],
            [d + c, y],
            [d, y - c],
            [d, d + c],
        ],
        fill,
    };
    if (border) {
        shape.stroke = border;
        shape.strokeWidth = strokeWidth;
        shape.join = "miter";
    }
    return ui.canvas({ pin: { left: 0, top: 0 }, w, h, shapes: [shape] });
}

module.exports = { plate };
