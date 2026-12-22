const palette = require("./palette");
const navigation = require("./navigation");
const treeDetailZoom = 0.72;

function initial() {
    return {
        view: "clusters",
        orientation: "vertical",
        scope: "root",
        selected: "root",
        camera: navigation.home(),
        cameras: {},
        clusterOffsets: {},
        detail: "auto",
        layers: "auto",
        links: false,
        particles: true,
        pins: {},
        offsets: {},
        branches: {},
        names: {},
        added: [],
        membership: {},
    };
}

function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
}

function depth(state, tree) {
    const z = state.camera.zoom;
    if (state.view === "tree") {
        const auto = z < treeDetailZoom ? 1 : state.scope === "root" && z < 1.24 ? 2 : 3;
        const first = tree.native && state.scope === "root" ? 1 : 0;
        return Math.min(tree.by[state.scope].levels, Math.max(first, state.detail === "auto" ? auto : state.detail));
    }
    if (state.layers !== "auto") return state.layers;
    return z < 0.54 ? 1 : z < 0.78 ? 2 : z < 1.28 ? 3 : 4;
}

function restore(data, source) {
    if (!data || typeof data !== "object") return initial();
    const s = initial();
    const known = new Set(source.nodes.map((n) => n.id));
    const sessions = new Set(source.nodes.filter((n) => n.type === "Session").map((n) => n.id));
    const point = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
    const camera = (value) => point(value) && Number.isFinite(value.zoom) && value.zoom >= 0.2 && value.zoom <= 8;
    const title = (text) => typeof text === "string" && text.trim().length && text.length <= 48;
    const native = source.key === "native";
    if (!native && Array.isArray(data.added)) {
        for (const n of data.added) {
            if (!n || typeof n.id !== "string" || !/^local-\d+$/.test(n.id) || known.has(n.id)) continue;
            if (!title(n.name) || !known.has(n.parent) || sessions.has(n.parent)) continue;
            s.added.push({ id: n.id, name: n.name, parent: n.parent });
            known.add(n.id);
        }
    }
    for (const id of known) {
        const target = data.membership && data.membership[id];
        if (
            sessions.has(id) &&
            target &&
            target.parent !== "root" &&
            known.has(target.parent) &&
            sessions.has(target.parent) === native
        ) {
            s.membership[id] = { parent: target.parent };
        }
        if (data.pins && data.pins[id] === true) s.pins[id] = true;
        if (data.branches && typeof data.branches[id] === "boolean") s.branches[id] = data.branches[id];
        if (data.offsets && point(data.offsets[id])) s.offsets[id] = data.offsets[id];
        if (data.clusterOffsets && point(data.clusterOffsets[id])) s.clusterOffsets[id] = data.clusterOffsets[id];
        if (data.cameras && camera(data.cameras[id])) s.cameras[id] = data.cameras[id];
        if (data.names && title(data.names[id])) s.names[id] = data.names[id];
    }
    if (point(data.camera) && Number.isFinite(data.camera.zoom)) {
        s.camera = { x: data.camera.x, y: data.camera.y, zoom: clamp(data.camera.zoom, 0.28, 5) };
    }
    if ([0, 1, 2, 3, 4].includes(data.detail)) s.detail = data.detail;
    if ([1, 2, 3, 4].includes(data.layers)) s.layers = data.layers;
    s.view = data.view === "tree" ? "tree" : "clusters";
    if (data.orientation === "horizontal") s.orientation = "horizontal";
    if (known.has(data.scope) && (native || !sessions.has(data.scope))) s.scope = data.scope;
    s.selected = known.has(data.selected) ? data.selected : s.scope;
    if (!data.view) {
        s.camera = navigation.home();
        for (const n of source.nodes)
            if (n.parent === "root" && s.offsets[n.id]) s.clusterOffsets[n.id] = s.offsets[n.id];
    }
    s.links = data.links === true;
    s.particles = data.particles !== false;
    return s;
}

// Session order in a server page says nothing about ancestry. Resolve the
// whole forest before computing paths, branch sizes or any layout coordinates.
function conversations(state, source) {
    const by = {};
    for (const item of source.nodes) by[item.id] = { ...item, children: [], levels: 0, sessions: item.native ? 1 : 0 };
    const root = by.root;
    root.path = ["root"];
    root.icon = "root";
    for (const n of Object.values(by)) {
        if (!n.native) continue;
        const link = state.membership[n.id];
        if (link && canParent(n, by[link.parent])) {
            n.parent = link.parent;
            n.moved = true;
        }
        const parent = by[n.parent];
        if (!parent?.native || parent === n || parent.projectKey !== n.projectKey) n.parent = n.projectKey;
    }
    // A missing or cyclic parent must never hide a conversation. Drop the
    // offending local edge first, keeping OpenCode lineage intact.
    const done = new Set(["root"]);
    for (const n of Object.values(by)) {
        if (done.has(n.id)) continue;
        const chain = new Set();
        let at = n;
        while (!done.has(at.id)) {
            if (chain.has(at.id)) {
                let cut = at;
                while (!cut.moved && cut.parent !== at.id) cut = by[cut.parent];
                cut.parent = cut.projectKey;
                cut.moved = false;
                delete state.membership[cut.id];
                break;
            }
            chain.add(at.id);
            at = by[at.parent];
        }
        for (const id of chain) done.add(id);
    }
    for (const n of Object.values(by)) if (n.parent) by[n.parent].children.push(n);
    const colors = [palette.ice, palette.mist, palette.gold, palette.pearl, palette.amber];
    const list = [root];
    for (let i = 0; i < list.length; i++) {
        const parent = list[i];
        if (parent === root) parent.children.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
        else
            parent.children.sort(
                (a, b) =>
                    Number(!!b.children.length) - Number(!!a.children.length) ||
                    (b.native.created || 0) - (a.native.created || 0) ||
                    a.id.localeCompare(b.id)
            );
        for (const [index, n] of parent.children.entries()) {
            n.path = parent.path.concat(n.id);
            n.group = parent === root ? n.id : parent.group;
            n.color = parent === root ? colors[index % colors.length] : parent.color;
            n.icon = n.native ? "speech-bubble" : "folder";
            list.push(n);
        }
    }
    totals(list, by, 4);
    // A one-chat project has a single unambiguous destination, even with
    // deeper layers hidden. Count the entire branch, including children.
    for (const project of root.children) {
        if (project.sessions === 1) project.onlySession = project.children[0];
    }
    if (!by[state.scope]?.children.length && state.scope !== "root") {
        state.scope = by[state.scope]?.parent || "root";
        state.camera = navigation.home();
    }
    if (!by[state.selected]?.path.includes(state.scope)) state.selected = state.scope;
    return { native: true, by, list, links: [], related: () => [] };
}

function canParent(node, parent) {
    return !!(
        node?.native &&
        parent?.native &&
        node.projectKey === parent.projectKey &&
        !node.native.parentId &&
        !node.native.forkId &&
        node !== parent &&
        !parent.path?.includes(node.id)
    );
}

function totals(list, by, limit = 3) {
    for (let i = list.length - 1; i > 0; i--) {
        const child = list[i];
        const parent = by[child.parent];
        parent.sessions += child.sessions;
        parent.levels = Math.min(parent.parent ? 3 : limit, Math.max(parent.levels, child.levels + 1));
    }
}

function build(state, source) {
    if (source.key === "native") return conversations(state, source);
    const list = source.nodes.filter((n) => n.type !== "Session").map((n) => ({ ...n }));
    const by = {};
    for (const n of list) by[n.id] = n;
    for (const a of state.added) {
        const p = by[a.parent];
        const node =
            a.parent === "root"
                ? { ...a, group: a.id, color: palette.mist, type: "Module", local: true }
                : { ...a, group: p.group, color: p.color, type: "Topic", local: true };
        by[a.id] = node;
        list.push(node);
    }
    // Only leaf sessions can be refiled. Their source and any lineage are untouched.
    for (const item of source.nodes) {
        if (item.type !== "Session") continue;
        const n = { ...item, ...state.membership[item.id], moved: !!state.membership[item.id] };
        n.group = by[n.parent].group;
        n.color = by[n.parent].color;
        by[n.id] = n;
        list.push(n);
    }
    for (const n of list) {
        n.children = [];
        n.icon = source.icons[n.group] || (n.group.startsWith("local-") ? "folder" : n.group);
        n.path = n.parent ? by[n.parent].path.concat([n.id]) : [n.id];
        n.name = state.names[n.id] || n.name;
        if (n.parent) by[n.parent].children.push(n);
        n.sessions = n.type === "Session" ? 1 : 0;
        n.levels = 0;
    }
    for (const parent of list) {
        if (!parent.children.length) continue;
        const added = (n) => Number(!!(n.local || n.moved));
        parent.children.sort((a, b) => added(a) - added(b));
    }
    totals(list, by);
    const links = source.links.map((link) => ({
        ...link,
        from: by[link.from],
        to: by[link.to],
        ref: by[link.from].ref,
    }));
    function related(n) {
        if (!n.parent) return [];
        const result = [];
        for (const link of links) {
            const a = link.from.path.includes(n.id);
            const b = link.to.path.includes(n.id);
            if (a === b) continue;
            const other = a ? link.to : link.from;
            result.push({ ...link, other, topic: by[other.parent] });
        }
        return result;
    }
    return { by, list, links, related };
}

function add(state, model, parent, name) {
    if (parent.type === "Session") return;
    let i = state.added.length + 1;
    while (model.by["local-" + i]) i++;
    const id = "local-" + i;
    state.added.push({ id, parent: parent.id, name });
    return id;
}

module.exports = { initial, restore, build, clamp, depth, treeDetailZoom, add, canParent };
