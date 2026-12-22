const ui = require("@opencode/ui");
const chamfer = require("./chamfer");
const palette = require("./palette");
const model = require("./model");
const retro = require("./retro");

// Match the map's axis, with labels always upright.
function direction(c, control, style) {
    const compact = c.frame.width < 535;
    const width = compact ? 82 : 215;
    return ui.row(
        {
            key: "tree-direction",
            ...style,
            w: width,
            pin: { left: 201, bottom: 18 },
            gap: 2,
        },
        [
            chamfer.plate(width, style.h, palette.surface + "F7", palette.border, 5),
            ...["vertical", "horizontal"].map((axis) => {
                const vertical = axis === "vertical";
                const w = compact ? 34 : vertical ? 91 : 110;
                const title = vertical ? "Vertical" : "Horizontal";
                const active = c.state.orientation === axis;
                const color = active ? palette.gold : palette.soft;
                const path = vertical
                    ? "M12 6V12 M4 17V12H20V17 M12 12V17 M9 2H15V6H9Z M2 17H6V21H2Z M10 17H14V21H10Z M18 17H22V21H18Z"
                    : "M6 12H12 M17 4H12V20H17 M12 12H17 M2 9H6V15H2Z M17 2H21V6H17Z M17 10H21V14H17Z M17 18H21V22H17Z";
                return control(
                    title + " tree",
                    () => c.send("orientation", axis),
                    {
                        role: "radio",
                        selected: active,
                        w,
                        fill: active ? palette.panel : undefined,
                        help: vertical ? "Vertical · top to bottom" : "Horizontal · left to right",
                    },
                    [
                        ui.canvas({
                            w: 17,
                            h: 17,
                            viewBox: [24, 24],
                            shapes: [{ kind: "path", d: path, stroke: color, strokeWidth: 1.8, join: "miter" }],
                        }),
                        !compact && retro.text(title, { size: 14, color, maxW: w - 27 }),
                    ].filter(Boolean)
                );
            }),
        ]
    );
}

function rail(c, auto) {
    const last = c.tree.by[c.state.scope].levels;
    const first = c.tree.native && c.state.scope === "root" ? 1 : 0;
    if (last <= first) return null;
    const range = last - first;
    const length = model.clamp(Math.round((c.frame.height * 0.44) / 3) * 3, 90, Math.min(438, c.frame.height - 165));
    const height = length + 24;
    const level = c.frame.level;
    const step = Math.round(level);
    const position = (value) => 12 + ((last - value) * length) / range;
    const read = (e) => model.clamp(last - ((e.y - 12) * range) / length, first, last);
    // Consecutive keystrokes start at the target even while the thumb travels.
    const target = model.depth(c.state, c.tree);
    const keys = { ArrowUp: target + 1, ArrowDown: target - 1, Home: first, End: last };
    const top = position(level);
    const shapes = [
        { kind: "rect", rect: [19, 12, 4, length], fill: palette.rail },
        { kind: "rect", rect: [19, top, 4, 12 + length - top], fill: palette.gold },
    ];
    const numbers = Array.from({ length: range + 1 }, (_, i) => last - i).map((n) => {
        const y = position(n);
        shapes.push({ kind: "circle", center: [21, y], radius: 3.5, fill: n <= level ? palette.gold : palette.muted });
        return ui.box({ pin: { top: y - 8, left: 35 }, w: 12, h: 16, center: true }, [
            retro.text(String(n), { size: 13, color: step === n ? palette.gold : palette.soft }),
        ]);
    });
    shapes.push(
        { kind: "circle", center: [21, top], radius: 11, fill: palette.gold + "29" },
        { kind: "circle", center: [21, top], radius: 7, fill: palette.frost }
    );
    return ui.col(
        {
            key: "tree-rail",
            pin: { right: c.width - c.frame.width + 12, top: Math.round((c.frame.height - height - 80) / 2) },
            w: 64,
            h: height + 80,
            align: "center",
            justify: "center",
            gap: 9,
            role: "group",
            focusable: false,
            onPress: () => {},
        },
        [
            chamfer.plate(64, height + 80, palette.surface + "F7", palette.border, 5),
            retro.text("Detail", { size: 14, color: palette.ink, maxW: 52 }),
            ui.frame(
                {
                    key: "tree-detail",
                    w: 60,
                    h: height,
                    label: "Tree detail, level " + step + " of " + last,
                    focusable: true,
                    keys: Object.keys(keys),
                    onKey: (e) => c.send("detail", model.clamp(keys[e.keyName], first, last)),
                },
                [
                    ...numbers,
                    // Rune's native slider is horizontal. A canvas captures the
                    // entire drag, including releases past either end of the rail.
                    ui.canvas({
                        key: "detail",
                        w: 60,
                        h: height,
                        shapes,
                        onPointerMove: (e) => {
                            if (e.buttons & 1) c.send("scrub", read(e));
                        },
                        onPointerUp: (e) => {
                            if (e.button === "left") c.send("detail", Math.round(read(e)));
                        },
                        onScroll: () => {},
                    }),
                ]
            ),
            auto,
        ]
    );
}

module.exports = { direction, rail };
