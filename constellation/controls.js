const palette = require("./palette");
const ui = require("@opencode/ui");
const art = require("./art");
const chamfer = require("./chamfer");
const retro = require("./retro");
const { ink, soft } = palette;

function text(name, size, color, maxW) {
    return retro.text(name, { size, color, maxW });
}

function paragraph(value, size, color, maxW) {
    const limit = Math.max(1, Math.floor(maxW / retro.width("M", size)));
    const lines = [];
    for (let line of value.split("\n")) {
        while (line.length > limit) {
            const end = line.lastIndexOf(" ", limit);
            const cut = end > 0 ? end : limit;
            lines.push(line.slice(0, cut));
            line = line.slice(cut).trimStart();
        }
        if (line) lines.push(line);
    }
    return ui.col(
        { gap: 4 },
        lines.map((line) => text(line, size, color, maxW))
    );
}

function caption(name) {
    return retro.text(name, { size: 13, color: soft });
}

// Part of the tag, so the marker moves with it and doesn't steal pointer input.
const current = {
    width: 116,
    height: 18,
    render(w, name) {
        return ui.row(
            {
                key: "current-session",
                label: "You are here: " + name,
                pin: { left: 0, top: 0 },
                w,
                h: current.height,
                center: true,
                gap: 4,
            },
            [
                chamfer.plate(w, current.height, palette.gold, null, 3),
                art.symbol("target", 14, palette.night),
                text("You are here", 13, palette.night),
            ]
        );
    },
};

function space() {
    return ui.spacer({ grow: 1 });
}
function divider(w) {
    return ui.box({ w, h: 1, fill: palette.border });
}
function separator() {
    return ui.box({ w: 1, h: 20, fill: palette.rail });
}

function control(label, press, props, children) {
    const plated = typeof props.w === "number" && (props.fill || props.border);
    const h = props.h || 32;
    const button = ui.row(
        {
            key: label,
            label,
            role: "button",
            focusable: true,
            onPress: press,
            h,
            center: true,
            gap: 7,
            hover: palette.hover,
            press: palette.rail,
            ...props,
            fill: plated ? undefined : props.fill,
            border: plated ? undefined : props.border,
        },
        children
    );
    if (!plated) return button;
    // Keep Rune's hover, press and focus feedback in front of the backplate.
    return ui.box({ key: label, w: props.w, h }, [
        chamfer.plate(props.w, h, props.fill, props.border, h <= 32 ? 3 : 4),
        button,
    ]);
}

function icon(name, label, press, color) {
    return control(label, press, { w: 32, help: label }, [art.symbol(name, 17, color || palette.soft)]);
}

function row(title, annotation, left, click, key) {
    return control(
        key,
        click,
        { w: "full", h: annotation ? 50 : 40, px: 7, gap: 10, justify: "start", align: "center" },
        [
            left,
            ui.col(
                { grow: 1, minW: 0, gap: 3 },
                [text(title, 14, ink, 204), annotation && text(annotation, 13, soft, 204)].filter(Boolean)
            ),
            art.symbol("chevron-right", 14, palette.muted),
        ]
    );
}

module.exports = { text, paragraph, caption, current, space, divider, separator, control, icon, row };
