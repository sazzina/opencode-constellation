const ui = require("@opencode/ui");
const { identity } = require("./native");
const palette = require("./palette");

const duration = 2400;

// A subagent call identifies its tool at input start and its child only on
// success. Progress precedes prompt admission, so it cannot confirm a send.
function create(ctx, refresh, created) {
    const Server = ctx.GetService("Server");
    const Servers = ctx.GetService("Servers");
    const System = ctx.GetService("System");
    let state = { kind: "closed" };
    const signals = [];

    function step(event) {
        if (event.kind === "watch") {
            const old = state;
            state = event.server
                ? { kind: "watching", server: event.server, calls: new Set(), flights: [] }
                : { kind: "closed" };
            return old;
        }
        if (state.kind !== "watching") return;
        if (event.kind === "expire") {
            state.flights = state.flights.filter((flight) => flight !== event.flight);
            return;
        }
        const { serverId, type, data } = event;
        if (serverId !== state.server || !data?.sessionID) return;
        if (type === "session.created") return data.parentID ? { kind: "child", serverId, data } : undefined;
        const reply = type === "session.inbox.enqueued";
        if (reply) {
            if (data.item?.type !== "synthetic" || data.item.payload?.metadata?.source !== "subagent") return;
        } else {
            if (!data.id || !data.assistantMessageID) return;
            const key = JSON.stringify([data.sessionID, data.assistantMessageID, data.id]);
            if (type === "session.tool.input.started") {
                if (data.name !== "subagent") return;
                state.calls.add(key);
                if (state.calls.size > 64) state.calls.delete(state.calls.values().next().value);
                return;
            }
            if (!state.calls.delete(key) || type !== "session.tool.success") return;
        }
        const child = reply ? data.item.payload.metadata.childID : data.metadata?.sessionID;
        if (typeof child !== "string" || !child || child === data.sessionID) return;
        const flight = {
            parent: identity(serverId, data.sessionID),
            child: identity(serverId, child),
            reply,
            start: event.now,
        };
        state.flights.push(flight);
        return { kind: "send", flight, dropped: state.flights.length > 8 ? state.flights.shift() : null };
    }

    function receive(event) {
        if (!Server.IsLive() || event.serverId !== Servers.Current()) return;
        const effect = step({ ...event, now: System.Now() });
        if (!effect) return;
        if (effect.kind === "child") return created(effect.serverId, effect.data);
        if (effect.dropped) task.cancel(effect.dropped.timer);
        // Static indicators and off-screen endpoints also expire without a frame loop.
        effect.flight.timer = task.delay(duration / 1000, () => {
            step({ kind: "expire", flight: effect.flight });
            refresh();
        });
        refresh();
    }

    function watch(server) {
        if (state.server === server) return;
        const old = step({ kind: "watch", server });
        if (old.kind === "watching") {
            for (const flight of old.flights) task.cancel(flight.timer);
            for (const connection of old.connections) connection.Disconnect();
        }
        if (!server) return;
        // The host pins each OnEvent signal for the VM lifetime. Reuse them across visits.
        if (!signals.length) {
            for (const type of [
                "session.created",
                "session.tool.input.started",
                "session.tool.success",
                "session.tool.failed",
                "session.inbox.enqueued",
            ]) signals.push(Server.OnEvent(type));
        }
        state.connections = signals.map((signal) => signal.Connect(receive));
    }

    function attach(frame, settings, server) {
        if (state.kind !== "watching" || state.server !== server || !state.flights.length) return;
        const tree = settings.view === "tree";
        const moving = frame.motion && (tree || settings.particles);
        const stars = new Map();
        function include(p) {
            if (!p.node.native || p.hidden || (p.opacity ?? 1) < 0.5) return;
            if (p.x < 0 || p.y < 0 || p.x > (frame.contentWidth ?? frame.width) || p.y > frame.height) return;
            stars.set(p.node.id, p);
        }
        for (const p of frame.points) {
            include(p);
            if (!tree && p.labelOpacity >= 0.5) for (const star of p.satellites) include(star);
        }
        const shapes = [];
        const now = System.Now();
        for (const flight of state.flights) {
            const parent = stars.get(flight.parent);
            const child = stars.get(flight.child);
            if (!parent || !child || child.node.native.parentId !== parent.node.native.id) continue;
            const age = (now - flight.start) / duration;
            if (age < 0 || age >= 1) continue;
            const from = flight.reply ? child : parent;
            const to = flight.reply ? parent : child;
            draw(shapes, from, to, tree, moving ? age : null, flight.reply ? palette.gold : palette.ice);
        }
        if (!shapes.length) return;
        frame.transmitting = moving;
        frame.traffic = ui.canvas({ pin: { left: 0, top: 0 }, w: frame.width, h: frame.height, shapes });
    }
    return { watch, attach };
}

// The normal flips with direction, separating overlapping requests and replies.
function draw(shapes, from, to, tree, age, color) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 5) return;
    const bend = Math.min(tree ? 44 : 22, length * 0.19);
    const at = (t, offset = 0) => {
        const arc = (4 * t * (1 - t) * bend + offset) / length;
        return [from.x + dx * t - dy * arc, from.y + dy * t + dx * arc];
    };
    const fade = age === null ? 1 : Math.min(1, age * 10, (1 - age) * 7);
    const tint = (c, alpha) => c + Math.round(alpha * fade * 255).toString(16).padStart(2, "0");
    const dot = (center, radius, fill) => shapes.push({ kind: "circle", center, radius, fill });
    if (tree) {
        const points = Array.from({ length: 25 }, (_, i) => at(i / 24));
        shapes.push(
            { kind: "polyline", points, color: tint(color, 0.18), width: 6 },
            { kind: "polyline", points, color: tint(color, 0.88), width: 1.3 }
        );
    } else {
        const count = Math.min(78, Math.max(22, Math.round(length / 2)));
        for (let i = 0; i < count; i++) {
            const phase = (i * 0.618034) % 1;
            const t = age === null ? phase : (phase + age * 1.4) % 1;
            const spread = Math.min(5, length * 0.06) * Math.sin(t * Math.PI);
            const sparkle = (1 + Math.cos(i * 13 + (age ?? 0) * 36)) / 2;
            const p = at(t, spread * Math.sin(i * 23 + t * 5));
            dot(p, 0.48 + sparkle * 0.68, tint(i % 3 ? color : palette.frost, 0.28 + sparkle * 0.72));
            if (sparkle > 0.89) dot(p, 2.6, tint(color, 0.21));
        }
    }
    for (let i = 0; i < 3; i++) {
        const t = age === null ? 0.68 - i * 0.14 : age * 1.42 - i * 0.21;
        if (t < 0 || t > 1) continue;
        const p = at(t);
        const r = (tree ? 3 : 1.8) * (1 - i * 0.2);
        dot(p, r * 2.5, tint(color, 0.22));
        dot(p, r, tint(palette.white, 1));
    }
}

module.exports = { create };
