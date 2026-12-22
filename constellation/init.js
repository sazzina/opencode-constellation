const plugin = require("@opencode/plugin");
const model = require("./model");
const nav = require("./navigation");
const map = require("./map");
const workspace = require("./workspace");
const storage = require("./storage");
const organize = require("./organize");
const context = require("./context");
const sharing = require("./sharing");
const review = require("./review");

module.exports = plugin.defineWindow((ctx) => {
    const App = ctx.GetService("App");
    const signal = ctx.CreateSignal();
    const search = ctx.CreateEditor("");
    const edit = ctx.CreateEditor("");
    let memory;
    const cache = {};
    const startup = App.Arg("constellation");
    let open = ["open", "sessions", "topics"].includes(startup);
    const replies = require("./child-reply").register(
        ctx,
        () => open,
        () => cache.native?.nodes || []
    );
    let inspector = false;
    let arrival = { kind: "browse" };
    let flight = { kind: "rest" };
    let detail = { kind: "rest" };
    const Servers = ctx.GetService("Servers");
    const System = ctx.GetService("System");
    const Shaders = ctx.GetService("Shaders");
    const motion = require("./motion").create(ctx, refresh);
    let shader, gravity, flow, filament;
    App.VisibilityChanged.Connect((visible) => {
        motion.step(visible ? "show" : "hide");
        if (!visible) gravity?.stop();
        else if (open) refresh();
    });
    let mode = { kind: "browse" };
    let gesture = { kind: "idle" };
    let undo = { kind: "empty" };
    let hover = null,
        warning = "",
        frame,
        results = [];
    let source, state, tree;
    const native = require("./native").create(ctx);
    const traffic = require("./traffic").create(ctx, refresh, (server, data) => {
        const child = native.fromServer({ ...data, id: data.sessionID }, server);
        if (!child || tree.by[child.id] || !tree.by[child.parent]?.native) return;
        child.projectKey = tree.by[child.parent].projectKey;
        source.nodes.push(child);
        rebuild();
        refresh();
    });
    const minimap = require("./minimap").register(
        ctx,
        native,
        () => (open ? null : { entry: getSource("native"), tree: source?.key === "native" ? tree : null }),
        toggle,
        openSession,
        warn
    );

    function refresh() {
        signal.Fire();
    }

    ctx.BindHotState(
        () => ({ open, inspector, key: source && source.key }),
        (previous) => {
            if (!previous) return;
            open = previous.open;
            inspector = previous.inspector;
            if (open && previous.key) activate(previous.key);
        }
    );

    function warn(message) {
        warning = message;
        refresh();
    }

    function stopDetail() {
        if (detail.kind === "easing" || detail.kind === "branch") task.cancel(detail.handle);
        detail = { kind: "rest" };
    }

    function reveal(from, to, id) {
        stopDetail();
        if (from === to || App.ReducedMotion()) return;
        const duration = 165 + 380 * Math.abs(to - from);
        const start = System.Now();
        const tween = id ? { kind: "branch", id, value: from } : { kind: "easing", value: from };
        detail = tween;
        tween.handle = task.spawn(async () => {
            while (detail === tween) {
                await task.wait(1 / 90);
                if (detail !== tween) return;
                const elapsed = Math.max(0, System.Now() - start);
                if (elapsed >= duration) detail = { kind: "rest" };
                else tween.value = from + (to - from) * (elapsed / duration);
                refresh();
            }
        });
    }

    function settle() {
        stopDetail();
        if (flight.kind === "rest") return;
        task.cancel(flight.handle);
        flight = { kind: "rest" };
        source.store.save(state);
    }

    function travel(kind, from, camera) {
        if (App.ReducedMotion() || state.view !== "clusters") return;
        const start = System.Now();
        flight = { kind, from, camera, progress: 0 };
        flight.handle = task.spawn(async () => {
            while (flight.progress < 1) {
                await task.wait(1 / 90);
                flight.progress = model.clamp((System.Now() - start) / 740, 0, 1);
                refresh();
            }
            flight = { kind: "rest" };
            source.store.save(state);
            refresh();
        });
    }

    // Inspector rows can outlive many animation frames. Give a replacement
    // tree its own identity, including refreshes with the same session count.
    let revision = 0;
    function rebuild() {
        tree = model.build(state, source);
        tree.revision = ++revision;
    }

    function wantsInspector() {
        return state.selected !== state.scope;
    }

    function headerHeight(width) {
        return width < 880 ? 56 : 64;
    }

    // A minimap click can precede both the saved layout and the full server
    // index. Reapply the landing position only until the user starts navigating.
    function restoreView() {
        rebuild();
        if (arrival.kind === "locate" && tree.by[arrival.id]) {
            inspector = false;
            map.locate(state, tree, arrival.id, arrival.width, arrival.height - headerHeight(arrival.width) - 1);
            return;
        }
        inspector = wantsInspector();
    }

    // The desktop's first index can contain only root sessions. Fetch the
    // complete hierarchy once on open/refresh, never from the animation loop.
    function loadIndex(entry) {
        const request = { kind: "loading", server: Servers.Current() };
        entry.index = request;
        task.defer(async () => {
            const nodes = await native.load();
            if (!open || source !== entry || entry.index !== request) return;
            if (request.server !== Servers.Current()) {
                activate("native");
                return refresh();
            }
            settle();
            entry.index = { kind: nodes ? "ready" : "offline", server: request.server };
            entry.nodes = nodes ?? native.project();
            state = entry.state = model.restore(entry.pending ?? state, entry);
            delete entry.pending;
            restoreView();
            hover = null;
            // The index can finish between mouse-down and mouse-up. Only
            // carry a press across the refresh if its target still exists.
            const pressed = gesture.kind === "pressed" && tree.by[gesture.node?.id];
            gesture = pressed ? { ...gesture, node: pressed } : { kind: "idle" };
            if (!nodes) warning = "Could not load all branches. Showing sessions known to this window.";
            refresh();
        });
    }

    function createChild(parent, title) {
        if (!native.canCreate(parent)) return warn("Connect to the conversation’s server to create a child.");
        const action = { kind: "creating", parent: parent.id };
        mode = action;
        edit.Blur();
        refresh();
        task.spawn(async () => {
            const child = await native.child(parent, title);
            if (mode !== action) return;
            mode = { kind: "browse" };
            if (!child) return warn("Could not confirm the new child. Refresh sessions before trying again.");
            if (!tree.by[child.id]) source.nodes.push(child);
            rebuild();
            openSession(tree.by[child.id]);
        });
    }

    // Sharing has its own file. A layout save (including a partial session
    // index) must never overwrite a privacy choice or an unrelated note.
    function contextFile() {
        return native.live() ? "context-v1.json" : "sample-context-v1.json";
    }

    function openContext(node, section = "settings") {
        const project = tree.by[node.projectKey ?? node.id];
        if (!tree.native || !project.parent || (native.live() && Servers.Current() !== "local")) return;
        if (!memory) memory = review.create(ctx, refresh, warn, send);
        const file = contextFile();
        const request = { kind: "context-loading", id: node.id };
        mode = request;
        refresh();
        task.spawn(async () => {
            try {
                const raw = await App.ReadDataFileAsync(file);
                const pending = await review.pending(App, native.live()).catch(() => null);
                if (mode !== request) return;
                const config = context.settings(raw == null ? null : JSON.parse(raw));
                source.suggestions = pending ?? [];
                mode = {
                    kind: "context",
                    id: node.id,
                    project: project.id,
                    config,
                    file,
                    original: raw,
                    page: { kind: section },
                    revision: ++revision,
                    removals: [],
                    pending: (pending ?? []).filter((item) => review.relevant(item, node, tree)),
                };
                if (!pending) warn("Could not read pending suggestions.");
                edit.SetText(context.note(config, node) ?? "");
                refresh();
            } catch {
                if (mode !== request) return;
                mode = { kind: "browse" };
                warn("Could not read AI context settings.");
            }
        });
    }

    function saveContext(node) {
        if (mode.kind !== "context" || mode.id !== node.id || mode.project !== (node.projectKey ?? node.id)) return;
        if (mode.page.kind === "write") return warn("Approve or discard this draft first.");
        const text = edit.Text().trim();
        if (text.length > context.limit) return warn("Shorten the note to " + context.limit + " characters.");
        const draft = mode;
        const entry = source;
        const config = draft.config;
        config.names[draft.project] = tree.by[draft.project].name;
        config.projects[draft.project] = context.scope(config, draft.project);
        if (text) config.notes[node.id] = { project: draft.project, text };
        else delete config.notes[node.id];
        const request = { kind: "context-saving", id: node.id };
        mode = request;
        edit.Blur();
        refresh();
        task.spawn(async () => {
            const latest = await App.ReadDataFileAsync(draft.file).catch(() => false);
            if (latest !== draft.original) {
                if (mode === request) {
                    mode = draft;
                    warn("Settings changed. Cancel and reopen AI context before saving.");
                }
                return;
            }
            const result = await App.WriteDataFileAsync(draft.file, JSON.stringify(config)).catch(() => null);
            if (result?.ok) {
                entry.sharing = config;
                for (const file of draft.removals) {
                    const deleted = await App.DeleteDataFileAsync(file).catch(() => false);
                    if (deleted) entry.suggestions = entry.suggestions.filter((item) => item.file !== file);
                    else warn("Saved, but a suggestion could not be removed.");
                }
            }
            if (mode !== request) return;
            if (!result?.ok) {
                mode = draft;
                return warn("Could not save AI context. Previous sharing settings still apply.");
            }
            mode = { kind: "browse" };
            refresh();
        });
    }

    // Reading the saved view for a conversation doesn't start shaders or a server scan.
    function getSource(key) {
        if (!cache[key]) {
            const sample =
                key === "robotics" ? require("./robotics") : key === "sample" ? require("./conversations") : null;
            const icons = {
                sample: { slam: "robot", vision: "design", electric: "code", motion: "writing", control: "flask" },
                robotics: { root: "robot" },
            };
            const entry = {
                key,
                icons: icons[key],
                nodes: sample ? sample.project() : [],
                links: sample ? sample.links : [],
                state: model.initial(),
            };
            const file =
                key === "native" ? (native.live() ? "native-v3.json" : "opencode-sample-v3.json") : key + "-v2.json";
            entry.store = storage.create(
                App,
                file,
                (data) => {
                    if (!entry.nodes.length || (entry.index?.kind === "loading" && entry.nodes.length === 1)) {
                        entry.pending = data;
                        minimap.refresh();
                        return;
                    }
                    entry.state = model.restore(data, entry);
                    if (key === "native") minimap.refresh();
                    if (source !== entry) return;
                    state = entry.state;
                    restoreView();
                    refresh();
                },
                warn
            );
            cache[key] = entry;
            entry.store.load();
        }
        return cache[key];
    }

    function activate(key) {
        settle();
        undo = { kind: "empty" };
        // Fictional topic maps have no session IDs and belong only in the offline demo.
        if (native.live()) key = "native";
        if (shader === undefined) {
            shader = Shaders.Load("nebula.wgsl");
            filament = Shaders.Load("filament.wgsl");
            if (shader) gravity = require("./gravity").create(ctx);
            flow = require("./flow").create(Shaders);
        }
        source = getSource(key);
        if (key === "native" && (!native.live() || Servers.Current() === "local")) {
            const entry = source;
            task.spawn(async () => {
                try {
                    const raw = await App.ReadDataFileAsync(contextFile());
                    entry.sharing = context.settings(raw == null ? null : JSON.parse(raw));
                    entry.suggestions = await review.pending(App, native.live()).catch(() => []);
                    refresh();
                } catch {
                    entry.sharing = null;
                    warn("Could not read AI context settings.");
                }
            });
        }
        traffic.watch(key === "native" && native.live() ? Servers.Current() : null);
        if (key === "native") {
            if (native.live()) {
                if (!source.index || source.index.server !== Servers.Current()) {
                    source.nodes = native.empty();
                    source.pending = source.pending ?? source.state;
                    source.state = model.initial();
                }
                loadIndex(source);
            } else {
                const starter = !source.nodes.length && startup === "open";
                source.nodes = native.project();
                if (starter) source.state.membership = require("./sample").layout(source.nodes);
                source.state = model.restore(source.pending ?? source.state, source);
                delete source.pending;
            }
        }
        state = source.state;
        restoreView();
        warning = "";
        mode = { kind: "browse" };
        gesture = { kind: "idle" };
        hover = null;
        search.SetText("");
    }

    function defaultSource() {
        return startup === "topics" ? "sample" : "native";
    }

    function toggle(target) {
        open = !open;
        replies.refresh();
        if (open) {
            arrival = target ? { kind: "locate", ...target } : { kind: "browse" };
            if (target || source?.key === "native") activate("native");
            else if (!source) activate(defaultSource());
        }
        if (!open) {
            traffic.watch(null);
            settle();
            search.Blur();
            edit.Blur();
            memory?.blur();
            mode = { kind: "browse" };
            gesture = { kind: "idle" };
        }
        minimap.transition(open, () => {
            if (!open) {
                motion.close();
                gravity?.stop();
            }
        });
        refresh();
    }

    function zoom(factor, x, y) {
        const cam = state.camera;
        if (state.view === "clusters") {
            if (factor < 1 && state.scope !== "root" && cam.zoom * factor < 0.68) return up();
            if (factor > 1 && cam.zoom * factor > 1.62 && frame.points.length) {
                const distance = (p) => Math.hypot(x - p.x, y - p.y);
                const nearest = frame.points.reduce((a, b) => (distance(a) < distance(b) ? a : b));
                if (nearest.node.children.length && distance(nearest) < Math.max(nearest.r * 2, frame.width * 0.24))
                    return focus(nearest.node.id);
            }
        }
        const z = model.clamp(cam.zoom * factor, 0.28, 5);
        const k = (1 - cam.zoom / z) / frame.scale;
        cam.x += (x - frame.mid.x) * k;
        cam.y += (y - frame.mid.y) * k;
        cam.zoom = z;
    }

    function up() {
        const n = tree.by[state.scope];
        focus(state.selected !== state.scope ? n.id : n.parent || "root");
    }

    // A session activation is distinct from selection for pinning, moving
    // or centering. Only nodes with a verified OpenCode identity can route.
    function openSession(node) {
        if (!native.open(node)) {
            if (!open) return ctx.GetService("Toast").Info("Session unavailable", "Refresh sessions in Constellation.");
            search.SetText("");
            search.Blur();
            return warn("This session is unavailable. Refresh the session list.");
        }
        replies.opened(node);
        if (!open) return;
        search.SetText("");
        hover = null;
        toggle();
    }

    function focus(id) {
        settle();
        const n = tree.by[id];
        if (!n) return;
        const before = state.scope,
            previous = state.camera;
        const next = n.children.length || id === "root" ? id : n.parent;
        const entering = tree.by[next].parent === before;
        const leaving = tree.by[before].parent === next;
        mode = { kind: "browse" };
        hover = null;
        search.SetText("");
        search.Blur();
        if (state.view === "clusters") state.cameras[before] = { ...previous };
        state.scope = next;
        state.selected = id;
        state.camera =
            next === before
                ? previous
                : leaving && state.view === "clusters" && state.cameras[next]
                  ? { ...state.cameras[next] }
                  : nav.home();
        delete state.branches[next];
        if (state.view === "tree" && id !== next) state.branches[next] = true;
        inspector = wantsInspector();
        if (entering || leaving) travel(entering ? "entering" : "leaving", before, previous);
    }

    function fit(layout = frame) {
        const cam = state.camera;
        const points = layout.points.filter((p) => !p.hidden);
        if (!points.length) {
            state.camera = nav.home();
            return;
        }
        const margin = state.view === "tree" ? 0 : 1;
        const xs = points.map((p) => p.x),
            ys = points.map((p) => p.y);
        const radius = margin * Math.max(...points.map((p) => p.r));
        const left = Math.min(...xs) - radius,
            right = Math.max(...xs) + radius;
        const top = Math.min(...ys) - radius,
            bottom = Math.max(...ys) + radius;
        const ratio = Math.min(
            ((layout.contentWidth ?? layout.width) - 230) / (right - left || 1),
            (layout.height - 165) / (bottom - top || 1)
        );
        state.camera = {
            x: cam.x + ((left + right) / 2 - layout.mid.x) / layout.scale,
            y: cam.y + ((top + bottom) / 2 - layout.mid.y) / layout.scale,
            zoom: model.clamp(cam.zoom * ratio, 0.28, 1),
        };
    }

    function arrange() {
        settle();
        undo = { kind: "empty" };
        hover = null;
        const clusters = state.view === "clusters";
        const offsets = clusters ? state.clusterOffsets : state.offsets;
        // Tree drags also displace collapsed descendants. Each cluster
        // level has its own layout, separate from its embedded stars.
        for (const id of Object.keys(offsets)) {
            const node = tree.by[id];
            if (!node || state.pins[id] || id === state.scope) continue;
            if (clusters ? node.parent === state.scope : node.path.includes(state.scope)) delete offsets[id];
        }
        if (clusters) {
            for (const p of frame.points) {
                for (const star of p.satellites) {
                    if (!state.pins[star.node.id]) delete state.starOffsets[star.node.id];
                }
            }
        }
        const layout = () => map.layout(state, tree, frame.width, frame.height, flight, false, detail);
        if (clusters && Object.keys(state.pins).length) organize.keepPins(frame, layout(), state);
        state.camera = nav.home();
        const arranged = layout();
        fit(arranged);
        // Auto detail can collapse a large tree after fitting. Center the
        // resulting rows without zooming back into the previous detail level.
        if (!clusters && model.depth(state, tree) !== arranged.level) {
            fit(layout());
            state.camera.zoom = Math.min(model.treeDetailZoom - 0.01, state.camera.zoom);
        }
    }

    function dropSession(kind, e) {
        const node = tree.by[gesture.node.id];
        if (!node) {
            gesture = { kind: "idle" };
            return refresh();
        }
        const linking = gesture.kind === "link-session";
        const hit = linking ? (organize.handleAt(frame, e)?.point ?? map.hit(frame, e, true)) : null;
        const drop = organize.target(frame, tree, state, node, e, hit, linking);
        if (kind === "move") {
            gesture.drop = drop;
            return refresh();
        }
        const drag = gesture;
        gesture = { kind: "idle" };
        hover = null;
        if (drop.kind === "cancel") return refresh();
        if (drop.kind === "choose") return chooseTarget(node, drop.projectID);
        if (drop.kind === "blocked") return warn(drop.text);
        applyDrop(drop, drag);
    }

    function chooseTarget(node, project) {
        if (state.pins[node.id]) return warn("Unpin this conversation first");
        state.selected = node.id;
        inspector = true;
        mode = { kind: "choose-topic", project };
        edit.SetText("");
        hover = null;
        refresh();
    }

    function applyDrop(drop, drag) {
        const previous = organize.snapshot(state);
        const scope = state.scope;
        const camera = state.camera;
        const selected = state.selected;
        if (!organize.apply(drop, drag, frame, tree, state, System.Now())) return refresh();
        if (drop.kind === "connect" && (!native.live() || Servers.Current() === "local")) {
            state.selected = drop.node.id;
            inspector = true;
        }
        if (drop.kind !== "move") rebuild();
        const layoutChanged = drop.kind !== "connect" && drop.kind !== "disconnect";
        if (layoutChanged && scope === state.scope && Object.keys(state.pins).length) {
            const layout = map.layout(state, tree, frame.width, frame.height, flight, false, detail);
            organize.keepPins(frame, layout, state);
        }
        // Removing the only child can take us out of an empty scope.
        if (scope !== state.scope) Object.assign(previous, { scope, camera });
        if (selected !== state.selected) previous.selected = selected;
        undo = { kind: "drop", previous, name: drop.node.name };
        if (mode.kind === "choose-topic") {
            edit.Blur();
            mode = { kind: "browse" };
        }
        source.store.save(state);
        refresh();
    }

    function pointer(kind, e) {
        if (kind === "down") {
            const handle = organize.handleAt(frame, e);
            const p = handle?.point ?? map.hit(frame, e);
            warning = "";
            gesture = {
                kind: "pressed",
                x: e.x,
                y: e.y,
                node: p && p.node,
                inspect: e.shift || e.button === "right",
                embedded: !!p?.embedded,
                handle: !!handle,
                label: p?.label,
            };
            if (mode.kind === "sources" || search.Text()) {
                mode = { kind: "browse" };
                search.SetText("");
                search.Blur();
                refresh();
            }
            return;
        }
        if (gesture.kind === "idle") {
            if (kind === "move") {
                const p = organize.handleAt(frame, e)?.point ?? map.hit(frame, e);
                const id = p && p.node.id;
                if (state.view === "clusters" && frame.motion && state.particles) {
                    gravity?.look((e.x * 2) / frame.width - 1, (e.y * 2) / frame.height - 1);
                }
                if (id !== hover) {
                    hover = id;
                    refresh();
                }
            }
            return;
        }
        const dx = e.x - gesture.x,
            dy = e.y - gesture.y;
        const node = gesture.node;
        if (gesture.kind === "pressed" && Math.hypot(dx, dy) > (node?.native ? 3 : 7)) {
            if (gesture.inspect) {
                gesture = { kind: "idle" };
                return;
            }
            if (node?.native && (gesture.handle || node.id !== state.scope)) {
                stopDetail();
                gesture = gesture.handle
                    ? { ...gesture, kind: "link-session" }
                    : { ...gesture, kind: "move-session", obstacles: organize.obstacles(frame, state, node) };
            } else if (node && !gesture.embedded && node.id !== state.scope) {
                gesture = { ...gesture, kind: "move-branch", previous: organize.snapshot(state) };
            } else gesture = { ...gesture, kind: "pan", camera: { ...state.camera } };
        }
        if (gesture.kind === "link-session" || gesture.kind === "move-session") return dropSession(kind, e);
        if (gesture.kind === "move-branch" && !state.pins[node.id]) {
            if (state.view === "clusters") {
                const point = frame.visible[node.id];
                const radius = point?.r || 1;
                gravity?.displace(node.id, dx / radius, dy / radius);
                model.shift(state.clusterOffsets, node.id, dx / frame.scale, dy / frame.scale);
                // Embedded stars inherit the project's motion until the first pin.
                for (const star of point?.satellites ?? []) {
                    const child = star.node;
                    if (!state.pins[child.id] || child.path.slice(0, -1).some((id) => state.pins[id])) continue;
                    model.shift(state.starOffsets, child.id, -dx / frame.scale, -dy / frame.scale);
                }
            } else model.shiftBranch(state, node, dx / frame.scale, dy / frame.scale);
            if (kind === "up") undo = { kind: "empty" };
        } else if (gesture.kind === "pan") {
            state.camera.x -= dx / frame.scale;
            state.camera.y -= dy / frame.scale;
        }
        if (kind === "move") {
            if (gesture.kind !== "pressed") {
                gesture.x = e.x;
                gesture.y = e.y;
                refresh();
            }
            return;
        }
        const click = gesture.kind === "pressed";
        const inspect = gesture.inspect;
        const handle = gesture.handle;
        gesture = { kind: "idle" };
        if (click && handle && !inspect) return chooseTarget(tree.by[node.id]);
        if (click && node) {
            warning = "";
            if (!inspect && (node.native || node.onlySession)) return openSession(node.onlySession ?? node);
            if (inspect && tree.native) {
                state.selected = node.id;
                inspector = true;
                mode = { kind: "browse" };
                source.store.save(state);
                return refresh();
            }
            if (node.id === state.scope) {
                inspector = !inspector || state.selected !== node.id;
                state.selected = node.id;
                mode = { kind: "browse" };
            } else if (node.children.length) {
                focus(node.id);
            } else {
                state.selected = node.id;
                mode = { kind: "browse" };
                inspector = true;
            }
        } else if (click) {
            const edge = map.bridgeAt(frame, e);
            if (edge) {
                const link = edge.links[0];
                if (tree.native) {
                    state.selected = link.from.id;
                    mode = { kind: "browse" };
                } else {
                    state.selected = link.from.path.includes(edge.a.node.id) ? edge.a.node.id : edge.b.node.id;
                    mode = { kind: "evidence", id: link.from.id + "/" + link.to.id };
                }
                inspector = true;
            }
        }
        if (flight.kind === "rest") source.store.save(state);
        refresh();
    }

    function send(kind, value) {
        if (!open) return;
        if (arrival.kind === "locate" && kind !== "move") arrival = { kind: "marked", id: arrival.id };
        if (kind === "cancel-drag" || (kind === "escape" && gesture.kind !== "idle")) {
            if (gesture.kind === "move-branch") Object.assign(state, gesture.previous);
            if (gesture.kind === "pan") state.camera = gesture.camera;
            gesture = { kind: "idle" };
            hover = null;
            return refresh();
        }
        if (kind === "wheel" && gesture.kind !== "idle") return;
        if (kind === "close") return toggle();
        if (mode.kind === "creating" || mode.kind === "context-saving") return;
        if (flight.kind !== "rest") {
            // Hit-test the displayed frame before settling. Ignore departing
            // stars and empty space, but never swallow a visible session click.
            if (kind === "down") {
                const hit = map.hit(frame, value);
                if (!hit || !hit.node.path.includes(state.scope)) return;
            } else if (!["escape", "focus", "parent", "view", "visit", "open", "arrange"].includes(kind)) return;
            settle();
        }
        if (kind === "down" || kind === "move" || kind === "up") return pointer(kind, value);
        warning = "";
        const n = tree.by[state.selected];
        const before = model.depth(state, tree);
        switch (kind) {
            case "context":
                return openContext(n, value);
            case "context-page":
                if (mode.kind !== "context") return;
                edit.Blur();
                memory?.blur();
                if (edit.Text().trim()) mode.config.notes[n.id] = { project: mode.project, text: edit.Text().trim() };
                else delete mode.config.notes[n.id];
                mode.page = value;
                mode.revision = ++revision;
                return refresh();
            case "context-default":
                if (mode.kind !== "context" || !["off", "project"].includes(value)) return;
                if (native.live() && source.index?.kind !== "ready") return warn("Refresh sessions first.");
                // Changing the default must leave every project already on the map alone.
                for (const project of tree.by.root.children) {
                    if (!mode.config.projects[project.id]) mode.config.projects[project.id] = mode.config.defaults;
                }
                mode.config.defaults = value;
                mode.revision = ++revision;
                return refresh();
            case "context-access": {
                if (mode.kind !== "context" || !n.native) return;
                const other = tree.by[value.id];
                if (!tree.related(n).includes(other)) return;
                if (value.receive) context.grant(tree, mode.config, other, n, value.receive);
                if (value.send) context.grant(tree, mode.config, n, other, value.send);
                mode.revision = ++revision;
                return refresh();
            }
            case "context-decision": {
                if (mode.kind !== "context" || !n.native) return;
                const other = tree.by[value.id];
                if (!tree.related(n).includes(other)) return;
                const config = mode.config;
                const level = context.permission(tree, config, n, other);
                if (
                    level === "none" ||
                    !config.decisions.some((r) => r.id === value.decision && r.source === n.id && r.status === "active")
                )
                    return;
                const ids = context.selected(tree, config, n, other);
                context.grant(
                    tree,
                    config,
                    n,
                    other,
                    level,
                    ids.includes(value.decision) ? ids.filter((id) => id !== value.decision) : [...ids, value.decision]
                );
                mode.revision = ++revision;
                return refresh();
            }
            case "review":
                if (mode.kind !== "context" || n.id !== mode.id) return;
                memory.step(mode, n, value);
                mode.revision = ++revision;
                return refresh();
            case "context-scope":
                if (mode.kind !== "context" || !context.scopes.includes(value)) return;
                mode.config.projects[mode.project] = value;
                mode.revision = ++revision;
                return refresh();
            case "context-hide":
                if (mode.kind !== "context" || !n.native || n.id !== mode.id) return;
                if (mode.config.hidden[n.id]) delete mode.config.hidden[n.id];
                else mode.config.hidden[n.id] = true;
                mode.revision = ++revision;
                return refresh();
            case "context-save":
                return saveContext(n);
            case "undo":
                if (undo.kind !== "drop") return;
                settle();
                Object.assign(state, undo.previous);
                undo = { kind: "empty" };
                if (mode.kind === "choose-topic") {
                    edit.Blur();
                    mode = { kind: "browse" };
                }
                hover = null;
                rebuild();
                break;
            case "escape":
                if (mode.kind === "browse" && !search.Text()) {
                    if (state.scope === "root" && state.selected === "root") return toggle();
                    up();
                    break;
                }
                search.SetText("");
                search.Blur();
                edit.Blur();
                memory?.blur();
                mode = { kind: "browse" };
                return refresh();
            case "sources":
                search.SetText("");
                mode = { kind: mode.kind === "sources" ? "browse" : "sources" };
                return refresh();
            case "source":
                activate(value);
                return refresh();
            case "inspector":
                inspector = !inspector;
                mode = { kind: "browse" };
                return refresh();
            case "parent":
                up();
                break;
            case "view":
                if (value === state.view) return;
                stopDetail();
                if (state.view === "clusters") state.cameras[state.scope] = { ...state.camera };
                const distance = n.path.length - tree.by[state.scope].path.length;
                const levels =
                    value === "clusters" ? (state.layers === "auto" ? 3 : state.layers) : tree.by[state.scope].levels;
                if (distance > levels) state.scope = n.parent || "root";
                if (value === "tree" && n.id !== state.scope) {
                    for (const id of n.path.slice(n.path.indexOf(state.scope), -1)) state.branches[id] = true;
                }
                state.view = value;
                state.camera =
                    value === "clusters" && state.cameras[state.scope] ? { ...state.cameras[state.scope] } : nav.home();
                hover = null;
                mode = { kind: "browse" };
                gesture = { kind: "idle" };
                break;
            case "orientation":
                if (state.view !== "tree" || value === state.orientation) return;
                state.orientation = value;
                state.camera = { ...nav.home(), zoom: state.camera.zoom };
                hover = null;
                break;
            case "particles":
                state.particles = !state.particles;
                break;
            case "links":
                state.links = !state.links;
                break;
            case "layers":
                state.layers = value;
                break;
            case "auto":
                state.detail = "auto";
                state.branches = {};
                break;
            case "scrub":
                if (state.view !== "tree") return;
                stopDetail();
                state.branches = {};
                detail = { kind: "scrubbing", value: App.ReducedMotion() ? Math.round(value) : value };
                return refresh();
            case "detail":
                state.detail = Math.round(value);
                state.branches = {};
                break;
            case "reset":
                state.camera = { x: 0, y: 0, zoom: 1 };
                break;
            case "fit":
                fit();
                break;
            case "arrange":
                arrange();
                break;
            case "wheel":
                zoom(Math.exp(model.clamp(value.dy * 0.003, -0.28, 0.28)), value.x, value.y);
                break;
            case "zoom":
                zoom(value, frame.mid.x, frame.mid.y);
                break;
            case "first":
                if (!results.length) return;
                return send("visit", results[0].id);
            case "visit": {
                const target = tree.by[value];
                if (target?.native || target?.onlySession) return openSession(target.onlySession ?? target);
                focus(value);
                break;
            }
            case "focus":
                focus(value);
                break;
            case "branch": {
                const shown = frame.visible[value];
                if (value === "root") return send("inspector");
                if (!shown) return;
                const from = detail.kind === "branch" && detail.id === value ? detail.value : Number(shown.expanded);
                state.selected = value;
                state.branches[value] = !shown.expanded;
                reveal(from, Number(!shown.expanded), value);
                break;
            }
            case "pin":
                undo = { kind: "empty" };
                if (state.pins[n.id]) delete state.pins[n.id];
                else state.pins[n.id] = true;
                break;
            case "evidence":
                mode =
                    mode.kind === "evidence" && mode.id === value
                        ? { kind: "browse" }
                        : { kind: "evidence", id: value };
                return refresh();
            case "child":
                if (!native.canCreate(n)) return;
                mode = { kind: "child", parent: n.id };
                edit.SetText("");
                edit.Focus();
                return refresh();
            case "add":
            case "rename":
                if (tree.native) return;
                mode = { kind };
                edit.SetText(kind === "rename" ? n.name : "");
                edit.Focus();
                return refresh();
            case "cancel":
                edit.Blur();
                memory?.blur();
                mode = { kind: "browse" };
                return refresh();
            case "commit": {
                if (!["add", "rename", "child"].includes(mode.kind)) return;
                const title = edit.Text().trim();
                if (!title || title.length > 48) return warn("Use a name between 1 and 48 characters.");
                if (mode.kind === "child") return createChild(tree.by[mode.parent], title);
                let id = n.id;
                if (mode.kind === "add") {
                    id = model.add(state, tree, n, title);
                    if (!id) return warn("No space for another topic here.");
                } else state.names[n.id] = title;
                rebuild();
                if (mode.kind === "add") focus(id);
                edit.Blur();
                mode = { kind: "browse" };
                break;
            }
            case "move-session":
                if (n.native) return chooseTarget(n);
                mode = { kind: "choose-topic" };
                edit.SetText("");
                return refresh();
            case "connect":
            case "disconnect":
                return applyDrop({ kind, node: n, other: tree.by[value] });
            case "file": {
                const destination = tree.by[value];
                if (tree.native) {
                    const target = value === "root" ? tree.by[n.projectKey] : destination;
                    if (!n.native || !target) return;
                    return applyDrop({ kind: "link", node: n, parent: target });
                }
                if (n.type !== "Session" || !destination || destination.type === "Session" || !destination.parent)
                    return;
                if (state.pins[n.id]) return warn("Unpin this session before moving it.");
                if (n.parent !== value) {
                    state.membership[n.id] = { parent: value };
                    delete state.offsets[n.id];
                    delete state.clusterOffsets[n.id];
                    rebuild();
                }
                focus(n.id);
                break;
            }
            case "open":
                return openSession(n);
            default:
                return;
        }
        if (state.view === "tree" && ["auto", "detail", "wheel", "zoom", "reset", "fit"].includes(kind)) {
            const next = model.depth(state, tree);
            if (before !== next || detail.kind === "scrubbing") {
                reveal(detail.kind === "rest" || detail.kind === "branch" ? before : detail.value, next);
            } else if (detail.kind === "branch" && (kind === "detail" || kind === "auto")) stopDetail();
        }
        if (flight.kind === "rest") source.store.save(state);
        refresh();
    }

    search.Changed.Connect(() => {
        mode = { kind: "browse" };
        refresh();
    });
    search.KeyPressed.Connect((key) => {
        if (key === "Escape") send("escape");
    });
    edit.Changed.Connect(() => {
        if (mode.kind === "choose-topic" || mode.kind === "context") refresh();
    });
    edit.KeyPressed.Connect((key) => {
        if (key === "Escape") send("cancel");
    });
    ctx.AddCommand({
        id: "toggle",
        title: "Toggle Constellation",
        bind: "ctrl+alt+m",
        group: "View",
        run: () => toggle(),
    });
    ctx.AddSlot({
        id: "workspace",
        at: "window.overlay",
        render(view, props) {
            if (!minimap.visible(open) || !props.width || !props.height) return null;
            if (!source) activate(defaultSource());
            const width = props.width,
                height = props.height;
            const header = headerHeight(width);

            const side = model.clamp(Math.round(width * 0.24), 285, 350);
            const panelAmount = inspector ? 1 : 0;
            const space = width >= 840 && inspector ? side : 0;
            const query = search.Text().trim().toLowerCase();
            const content = view.Memo(
                "workspace",
                [
                    width,
                    height,
                    signal.Version(),
                    search.Version(),
                    edit.Version(),
                    memory?.version(),
                    view.reducedMotion,
                ].join("-"),
                () => {
                    results = query
                        ? tree.list
                              .filter(
                                  (n) =>
                                      (!tree.native || n.parent) &&
                                      [n.name, n.ref, n.native && n.native.directory].some(
                                          (v) => v && v.toLowerCase().includes(query)
                                      )
                              )
                              .slice(0, 7)
                        : [];
                    frame = map.layout(
                        state,
                        tree,
                        width - space,
                        height - header - 1,
                        flight,
                        !App.ReducedMotion(),
                        detail
                    );
                    frame.loading = source.index?.kind === "loading";
                    frame.native = tree.native;
                    frame.current = arrival.id;
                    const local = !native.live() || Servers.Current() === "local";
                    const config = mode.kind === "context" ? mode.config : source.sharing;
                    if (inspector && tree.native && local && config && state.selected !== "root") {
                        frame.overview = sharing.overview(
                            tree,
                            tree.by[state.selected],
                            config,
                            mode.pending ?? source.suggestions ?? [],
                            System.Now()
                        );
                    }
                    if (gesture.kind === "link-session" || gesture.kind === "move-session") {
                        frame.drop = gesture.drop;
                        if (gesture.kind === "move-session") organize.movePreview(frame, gesture, state);
                    }
                    if (tree.native) traffic.attach(frame, state, Servers.Current());
                    frame.skyWidth = state.view === "tree" ? frame.width : width;
                    frame.shader = shader;
                    if (state.view === "tree") {
                        gravity?.stop();
                        if (frame.motion && !tree.native) frame.flow = flow;
                    } else {
                        frame.gravity = gravity;
                        frame.filament = filament;
                    }
                    const finish = motion.begin(frame, source.key + ":" + state.view);
                    const result = workspace.render(view, {
                        width,
                        height,
                        header,
                        inspector,
                        panelAmount,
                        side,
                        searchWidth: Math.min(
                            265,
                            Math.max(105, width - (state.view === "tree" || source.key === "native" ? 1080 : 900))
                        ),
                        search,
                        edit,
                        memory,
                        send,
                        state,
                        frame,
                        hover,
                        selected: tree.by[state.selected],
                        tree,
                        mode,
                        warning,
                        undo,
                        results,
                        query,
                        source: source.key,
                        live: native.live(),
                        local,
                        incomplete: native.live() && source.index?.kind !== "ready",
                        canCreate:
                            inspector && source.index?.kind === "ready" && native.canCreate(tree.by[state.selected]),
                    });
                    finish();
                    return result;
                }
            );
            return minimap.wrap(props, content);
        },
    });
});
