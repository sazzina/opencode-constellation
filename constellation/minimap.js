const ui = require("@opencode/ui");
const palette = require("./palette");
const model = require("./model");
const nav = require("./navigation");
const { identity } = require("./native");
const retro = require("./retro");
const art = require("./art");
const chamfer = require("./chamfer");
const storage = require("./storage");

const panel = "#383838";
const field = "#242424";

function dot(center, radius, fill) {
    return { kind: "circle", center, radius, fill };
}

// Keep a contiguous slice around the route, even in projects with hundreds of roots.
function neighborhood(parent, current, limit) {
    const start = model.clamp(
        parent.children.indexOf(current) - Math.floor(limit / 2),
        0,
        Math.max(0, parent.children.length - limit)
    );
    return parent.children.slice(start, start + limit);
}

function clusters(shapes, mark, parents, current, state, w, h) {
    const parent = parents[0];
    const children = neighborhood(parent, current, w < 145 ? 2 : h < 80 ? 4 : 6);
    const by = { [parent.id]: { ...parent, children } };
    const frame = nav.clusters(
        { scope: parent.id, camera: nav.home(), clusterOffsets: state.clusterOffsets },
        { by },
        1300,
        780,
        { kind: "rest" },
        2
    );
    // Include manually moved stars even when they lie outside the default camera.
    const xs = frame.points.map((p) => p.x);
    const ys = frame.points.map((p) => p.y);
    const left = Math.min(120, ...xs);
    const top = Math.min(100, ...ys);
    // Give the parent a separate lane so it can't be mistaken for a sibling.
    const lane = parent.native ? parents.length * 28 : 0;
    if (lane) parents.forEach((node, i) => mark(node, [lane - 14 - i * 28, h / 2], 4, palette.ice));
    const inset = h >= 80 ? 22 : 15;
    const x = (v) => lane + inset + ((v - left) * (w - lane - 2 * inset)) / (Math.max(1180, ...xs) - left);
    const y = (v) => inset + ((v - top) * (h - 2 * inset)) / (Math.max(620, ...ys) - top);
    for (const p of frame.points) {
        const center = [x(p.x), y(p.y)];
        const branch = p.node.children.length > 0;
        shapes.push(dot(center, branch ? inset : inset * 0.6, palette.sky + "33"));
        mark(p.node, center, 4, p.node.color);
        const stars = p.satellites.slice(0, h > 60 ? 6 : 4);
        stars.forEach((star, i) => {
            const angle = -Math.PI / 2 + (i * Math.PI * 2) / stars.length;
            const orbit = inset - 3;
            mark(star.node, [center[0] + orbit * Math.cos(angle), center[1] + orbit * Math.sin(angle)], 2.8, palette.ice);
        });
    }
    const point = frame.visible[current.id];
    return [x(point.x), y(point.y)];
}

function branch(shapes, mark, parents, current, state, w, h) {
    const parent = parents[0];
    const horizontal = state.orientation === "horizontal";
    const span = horizontal ? h : w;
    const length = horizontal ? w : h;
    const point = (across, depth) => (horizontal ? [depth, across] : [across, depth]);
    const depth = 10 + (parents.length - 1) * 21;
    const origin = point(span / 2, depth);
    const mid = (length + depth - 10) / 2;
    const limit = Math.max(1, Math.floor(span / 20));
    const siblings = neighborhood(parent, current, limit);
    const gap = Math.min(42, (span - 20) / Math.max(1, siblings.length - 1));
    const lane = (i) => span / 2 + (i - (siblings.length - 1) / 2) * gap;
    const active = lane(siblings.indexOf(current));
    const wire = (points, color) => shapes.push({ kind: "polyline", points, color, width: 1 });
    const bend = (depth + mid) / 2;
    if (parents.length > 1) wire([point(span / 2, 10), origin], palette.mist);
    siblings.forEach((node, i) => {
        const end = point(lane(i), mid);
        wire([origin, point(span / 2, bend), point(lane(i), bend), end], palette.sky);
        mark(node, end, 4, palette.mist);
    });
    wire([origin, point(span / 2, bend), point(active, bend), point(active, mid)], palette.gold);
    parents.forEach((node, i) => mark(node, point(span / 2, depth - i * 21), 4, palette.ice));
    const count = Math.min(current.children.length, limit, 6);
    const step = Math.min(30, (span - 20) / Math.max(1, count - 1));
    const spread = (count - 1) * step;
    const start = model.clamp(active - spread / 2, 10, span - 10 - spread);
    for (let i = 0; i < count; i++) {
        const child = start + i * step;
        const end = point(child, length - 10);
        wire([point(active, mid), point(child, length - 15), end], palette.sky);
        mark(current.children[i], end, 4, palette.ice);
    }
    return point(active, mid);
}

function placement(layout, props, anchor) {
    const side = !layout.Narrow() && layout.RegionOpen(props.sessionId) ? layout.SideWidth() : 0;
    const compact = props.width - side < 1240;
    const width = compact ? 169 : 239;
    const height = compact ? 121 : 208;
    // Keep the same relative position when the window or conversation pane resizes.
    const travelX = Math.max(0, props.width - side - width - 16);
    const travelY = Math.max(0, props.height - height - 60);
    const x = anchor ? travelX * anchor.x : Math.min(8, travelX);
    const y = anchor ? travelY * anchor.y : Math.min(compact ? 118 : 16, travelY);
    return { compact, width, height, right: side + 8 + x, bottom: 8 + y, x, y, travelX, travelY };
}

// Keep hit areas in screen points even when zoomed out. Split shared space
// between close neighbors, including the current session and project marker.
function hitArea(point, points, radius, w, h) {
    const { x, y } = point;
    const size = radius * 2;
    let left = model.clamp(x - radius, 0, w - size);
    let top = model.clamp(y - radius, 0, h - size);
    let right = left + size;
    let bottom = top + size;
    for (const other of points) {
        if (other === point) continue;
        const dx = other.x - x;
        const dy = other.y - y;
        if (Math.abs(dx) >= Math.abs(dy)) {
            if (dx < 0) left = Math.max(left, x + dx / 2);
            if (dx > 0) right = Math.min(right, x + dx / 2);
        } else if (dy < 0) top = Math.max(top, y + dy / 2);
        else bottom = Math.min(bottom, y + dy / 2);
    }
    return { pin: { left, top }, w: right - left, h: bottom - top };
}

function render(tree, current, state, position, sessionButton, scale) {
    const { compact, width, height } = position;
    const pad = compact ? 9 : 13;
    const w = width - 2 * pad;
    const h = compact ? 60 : 108;
    const parent = tree.by[current.parent];
    const parents = [parent];
    const levels = scale <= 0.7 ? 3 : scale <= 0.9 ? 2 : 1;
    while (parents.length < levels) {
        const next = tree.by[parents[parents.length - 1].parent];
        if (!next || next.id === "root") break;
        parents.push(next);
    }
    const shapes = [];
    const points = [];
    function mark(node, center, radius, fill) {
        points.push({ node, x: center[0] * scale, y: center[1] * scale });
        if (node === current) return;
        if (node === parent && node.native) {
            const [x, y] = center;
            shapes.push(dot(center, 10, palette.sky + "44"));
            shapes.push({
                kind: "polygon",
                points: [[x, y - 6], [x + 6, y], [x, y + 6], [x - 6, y]],
                fill: palette.mist,
                stroke: palette.white,
                strokeWidth: 1,
            });
        } else shapes.push(dot(center, radius, fill));
    }
    const layout = state.view === "tree" ? branch : clusters;
    const widthInMap = w / scale;
    const heightInMap = h / scale;
    const marker = layout(shapes, mark, parents, current, state, widthInMap, heightInMap);
    shapes.push({ ...dot(marker, compact ? 6 : 9, field), stroke: palette.gold, strokeWidth: 1.5 });
    shapes.push(dot(marker, 4, palette.gold));
    const path = current.path.slice(1).map((id) => tree.by[id].name).join(" › ");
    const map = ui.box({ w, h, fill: field, radius: 6, clip: true, label: path, help: path + " · Scroll to zoom" }, [
        ui.box(
            {
                pin: { left: (w - widthInMap) / 2, top: (h - heightInMap) / 2 },
                w: widthInMap,
                h: heightInMap,
                scale,
            },
            [ui.canvas({ w: widthInMap, h: heightInMap, shapes })]
        ),
        ...points.filter(({ node }) => node.native && node !== current).map((point) =>
            ui.box({
                ...sessionButton(point.node),
                ...hitArea(point, points, point.node === parent ? 22 : 18, w, h),
                key: point.node.id,
                help: (point.node === parent ? "Parent: " : "") + point.node.name,
                radius: 8,
            })
        ),
    ]);
    const title = ui.row({ w, mb: compact ? 6 : 9, align: "center" }, [
        retro.text("Constellation", { size: compact ? 14 : 18, color: palette.white, glow: true }),
        ui.spacer({ grow: 1 }),
        retro.text(Math.round(scale * 100) + "%", { size: 12, color: palette.soft }),
        art.symbol("arrow-up-right", 17, palette.mist),
    ]);
    const label = parent.native ? "Parent: " + parent.name : "Project: " + parent.name;
    const location = ui.col({}, [
        ui.row({ ...(parent.native ? sessionButton(parent) : {}), w, h: compact ? 20 : 26, align: "center" }, [
            retro.text(label, { size: compact ? 13 : 15, color: parent.native ? palette.mist : palette.soft, maxW: w }),
        ]),
        !compact && retro.text(current.name, { size: 17, color: palette.gold, maxW: w }),
    ].filter(Boolean));
    return ui.col(
        { w: width, h: height, pad },
        [chamfer.plate(width, height, panel, palette.white, 7, 3), title, map, location].filter(Boolean)
    );
}

function register(ctx, native, snapshot, toggle, openSession, warn) {
    const Sessions = ctx.GetService("Sessions");
    const Layout = ctx.GetService("Layout");
    const signal = ctx.CreateSignal();
    const animation = ctx.CreateSignal();
    const movement = ctx.CreateSignal();
    const App = ctx.GetService("App");
    const System = ctx.GetService("System");
    let zoom = { kind: "rest" };
    let scale = 1;
    let drag = { kind: "idle" };
    let position;
    let anchor;
    let enabled = true;
    const preference = storage.create(
        App,
        "minimap.json",
        (value) => {
            // Earlier versions saved just the switch's boolean value.
            enabled = (value?.enabled ?? value) !== false;
            if (Number.isFinite(value?.anchor?.x) && Number.isFinite(value.anchor.y)) {
                anchor = { x: model.clamp(value.anchor.x, 0, 1), y: model.clamp(value.anchor.y, 0, 1) };
            }
            signal.Fire();
        },
        warn
    );
    preference.load();
    ctx.AddSlot({
        id: "map",
        at: "titlebar.end",
        render() {
            signal.Version();
            return ui.row({ align: "center", gap: 8 }, [
                ui.switch({
                    key: "minimap-switch",
                    label: "Show Constellation minimap",
                    help: enabled ? "Hide minimap" : "Show minimap",
                    checked: enabled,
                    onChange(event) {
                        enabled = event.checked;
                        preference.save({ enabled, anchor });
                        signal.Fire();
                    },
                }),
                ui.iconButton({
                    key: "map",
                    icon: "branch-out",
                    color: palette.ice,
                    label: "Constellation",
                    help: "Constellation",
                    keybind: "constellation.toggle",
                    onPress: () => toggle(),
                }),
            ]);
        },
    });

    function sessionButton(node) {
        return {
            role: "button",
            focusable: true,
            label: "Open " + node.name,
            help: node.name,
            hover: "#FFFFFF35",
            press: "#FFFFFF55",
            onPress: () => openSession(node),
            onDrag: move,
        };
    }

    function move(event) {
        if (event.phase === "down") {
            drag = { kind: "pressed", start: position };
            return;
        }
        if (drag.kind === "idle") return;
        if (event.cancelled) {
            drag = { kind: "idle" };
            movement.Fire();
            return;
        }
        if (drag.kind === "pressed" && Math.hypot(event.dx, event.dy) <= 4) {
            if (event.phase === "up") drag = { kind: "idle" };
            return;
        }
        const start = drag.start;
        const point = {
            x: model.clamp((start.x - event.dx) / Math.max(1, start.travelX), 0, 1),
            y: model.clamp((start.y - event.dy) / Math.max(1, start.travelY), 0, 1),
        };
        if (event.phase === "up") {
            anchor = point;
            drag = { kind: "idle" };
            preference.save({ enabled, anchor });
        } else drag = { kind: "moving", start, point };
        movement.Fire();
    }

    function draw(view, props) {
        const version = signal.Version();
        if (!enabled || !props.width || !props.sessionId) return null;
        const map = snapshot();
        if (!map) return null;
        const session = Sessions.Routed();
        if (session?.id !== props.sessionId) return null;
        // Float beside the composer when the transcript has enough margin.
        // In smaller panes, use the compact map above the composer instead.
        movement.Version();
        // The buttons are memoized, so read the latest bounds at pointer-down.
        position = placement(Layout, props, drag.kind === "moving" ? drag.point : anchor);
        const id = identity(session.serverId, session.id);
        const content = view.Memo("minimap", [id, session.parentId, position.compact, version, scale].join("-"), () => {
            const entry = map.entry;
            const indexed = map.tree?.by[id];
            const missing = session.parentId && !map.tree?.by[indexed?.parent]?.native;
            if (indexed && !missing) return render(map.tree, indexed, entry.state, position, sessionButton, scale);

            // Direct navigation can precede the first map visit or its latest index.
            const source = !missing && entry.nodes.some((n) => n.id === id)
                ? entry
                : { key: "native", nodes: native.project(session, entry.nodes) };
            const state = model.restore(entry.pending ?? entry.state, source);
            const tree = model.build(state, source);
            return render(tree, tree.by[id], state, position, sessionButton, scale);
        });
        return ui.canvas(
            {
                key: "constellation-minimap",
                shapes: [],
                onScroll(event) {
                    if (!event.dy || drag.kind !== "idle") return;
                    const next = model.clamp(scale * Math.exp(model.clamp(event.dy * 0.004, -0.25, 0.25)), 0.55, 1.5);
                    if (next === scale) return;
                    scale = next;
                    movement.Fire();
                },
                pin: { bottom: position.bottom, right: position.right },
                w: position.width,
                h: position.height,
            },
            [
                ui.box(
                    {
                        key: "minimap-card",
                        label: "Open Constellation · " + (session.title || session.id),
                        help: "Find this chat on the map · Click another dot to switch · Scroll to zoom · Drag to move",
                        role: "button",
                        focusable: true,
                        onPress: () => toggle({ id, width: props.width, height: props.height }),
                        onDrag: move,
                        w: position.width,
                        h: position.height,
                    },
                    [content]
                ),
            ]
        );
    }
    ctx.AddSlot({ id: "minimap", at: "window.overlay", render: draw });

    // Scale a single copy of the full workspace so the return journey shows
    // the map shrinking, without enlarging the small card's text.
    function transition(open, finish) {
        signal.Fire();
        animation.Fire();
        const from = zoom.kind === "rest" ? Number(!open) : zoom.value;
        if (zoom.kind !== "rest") task.cancel(zoom.handle);
        if (!enabled || App.ReducedMotion() || !Sessions.Routed() || from === Number(open)) {
            zoom = { kind: "rest" };
            return finish();
        }
        const start = System.Now();
        const run = { kind: open ? "opening" : "closing", value: from };
        zoom = run;
        run.handle = task.defer(async () => {
            while (zoom === run) {
                await task.wait(1 / 60);
                if (zoom !== run) return;
                const t = model.clamp((System.Now() - start) / 285, 0, 1);
                run.value = from + (Number(open) - from) * t * t * (3 - 2 * t);
                if (t === 1) {
                    zoom = { kind: "rest" };
                    animation.Fire();
                    return finish();
                }
                animation.Fire();
            }
        });
    }

    function wrap(props, content) {
        const { width, height } = props;
        const transform = {};
        if (zoom.kind !== "rest") {
            const target = placement(Layout, props, anchor);
            const remaining = 1 - zoom.value;
            const scale = Math.min(target.width / width, target.height / height);
            transform.scale = 1 - remaining * (1 - scale);
            transform.offset = {
                x: remaining * ((width - target.width) / 2 - target.right),
                y: remaining * ((height - target.height) / 2 - target.bottom),
            };
            transform.opacity = 0.4 + 0.6 * zoom.value;
        }
        return ui.box({ key: "map-zoom", w: width, h: height, ...transform }, [content]);
    }
    return {
        transition,
        wrap,
        refresh: () => signal.Fire(),
        visible(open) {
            animation.Version();
            return open || zoom.kind === "closing";
        },
    };
}

module.exports = { register };
