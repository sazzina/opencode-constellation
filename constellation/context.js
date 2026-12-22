// Shared by the inspector preview and the server. Never serialize a node:
// it also contains paths, session identifiers and unrelated model metadata.
const decisions = require("./decisions");
const limit = 600;
const scopes = ["off", "project", "linked"];
const groups = ["ancestors", "children", "siblings", "connections"];
const automatic = 3;
const levels = ["none", "title", "note"];

function settings(data) {
    const projects = {};
    const names = {};
    const notes = {};
    const hidden = {};
    const grants = {};
    const suggestions = {};
    for (const [id, scope] of Object.entries(data?.projects ?? {})) {
        if (!id.startsWith("project:") || !scopes.includes(scope)) continue;
        projects[id] = scope;
        if (data.suggestions?.[id] === false) suggestions[id] = false;
        const name = data.names?.[id];
        if (typeof name === "string" && name.trim()) names[id] = name.trim();
    }
    for (const [id, item] of Object.entries(data?.notes ?? {})) {
        if (!id.startsWith("session:") && !id.startsWith("project:")) continue;
        if (typeof item?.text !== "string" || !item.text.trim() || item.text.length > limit) continue;
        if (typeof item.project === "string") notes[id] = { project: item.project, text: item.text.trim() };
    }
    for (const [id, value] of Object.entries(data?.hidden ?? {})) {
        if (id.startsWith("session:") && value === true) hidden[id] = true;
    }
    const defaults = data?.defaults === "project" ? "project" : "off";
    // Only projects that already shared under 0.2 can inherit the old behavior.
    const legacy = Array.isArray(data?.legacy)
        ? data.legacy.filter((id) => typeof id === "string" && id.startsWith("project:"))
        : Object.keys(projects).filter((id) => projects[id] === "linked");
    for (const [key, item] of Object.entries(data?.grants ?? {})) {
        if (!key.startsWith("[") || !levels.includes(item?.level)) continue;
        grants[key] = {
            level: item.level,
            stamp: item.stamp,
            decisions: Array.isArray(item.decisions) ? item.decisions.filter((id) => typeof id === "string") : [],
        };
    }
    return {
        projects,
        names,
        notes,
        hidden,
        defaults,
        legacy,
        grants,
        suggestions,
        decisions: decisions.restore(data?.decisions),
    };
}

function scope(config, project) {
    return config.projects[project] ?? config.defaults;
}

function note(config, node) {
    const item = config.notes[node.id];
    return item?.project === (node.projectKey ?? node.id) ? item.text : undefined;
}

function direction(from, to) {
    return JSON.stringify([from.projectKey, from.id, to.projectKey, to.id]);
}

function permission(tree, config, from, to) {
    const stamp = tree.generation(from, to);
    const rule = config.grants[direction(from, to)];
    if (rule && rule.stamp === stamp) return rule.level;
    if (stamp === undefined && config.legacy.includes(from.projectKey) && config.legacy.includes(to.projectKey))
        return "note";
    return "none";
}

function selected(tree, config, from, to) {
    const rule = config.grants[direction(from, to)];
    return rule && rule.stamp === tree.generation(from, to) && rule.level !== "none" ? rule.decisions : [];
}

function grant(tree, config, from, to, level, ids = selected(tree, config, from, to)) {
    if (levels.includes(level))
        config.grants[direction(from, to)] = {
            level,
            stamp: tree.generation(from, to),
            decisions: level === "none" ? [] : ids,
        };
}

function enabled(config, a, b) {
    return (
        !config.hidden[a.id] &&
        !config.hidden[b.id] &&
        scope(config, a.projectKey) === "linked" &&
        scope(config, b.projectKey) === "linked"
    );
}

function neighborhood(tree, node, config, now) {
    const level = scope(config, node.projectKey);
    if (level === "off" || config.hidden[node.id]) return;
    const visible = (entry) => !config.hidden[entry.id];
    const ancestors = [];
    for (let at = tree.by[node.parent]; at?.native && visible(at); at = tree.by[at.parent]) ancestors.push(at);
    const parent = ancestors[0];
    const view = {
        project: tree.by[node.projectKey],
        current: node,
        ancestors,
        children: node.children.filter(visible),
        siblings: parent ? parent.children.filter((item) => item !== node && visible(item)) : [],
        connections:
            level === "linked"
                ? tree
                      .related(node)
                      .filter((item) => enabled(config, item, node) && permission(tree, config, item, node) !== "none")
                : [],
    };
    const local = new Set([node, ...view.ancestors, ...view.children, ...view.siblings]);
    const incoming = new Map(view.connections.map((other) => [other, selected(tree, config, other, node)]));
    const records = config.decisions.filter((record) => {
        if (record.status !== "active" || config.hidden[record.source]) return false;
        const author = tree.by[record.source];
        if (!author?.native || author.projectKey !== record.project) return false;
        if (record.project === node.projectKey) return record.audience === "project" || local.has(author);
        return incoming.get(author)?.includes(record.id);
    });
    view.decisions = decisions.assess(records, now);
    return view;
}

// A descendant sees its ancestors even when the ancestor only sees direct
// children. Walk down to the same privacy boundary as the upward traversal.
function recipients(tree, node, config, view) {
    if (scope(config, node.projectKey ?? node.id) === "off" || config.hidden[node.id]) return [];
    if (!node.native) return tree.list.filter((n) => n.projectKey === node.id && !config.hidden[n.id]);
    if (!view) return [];
    const below = view.children.slice();
    for (const child of below) {
        for (const entry of child.children) if (!config.hidden[entry.id]) below.push(entry);
    }
    const links = tree
        .related(node)
        .filter((item) => enabled(config, node, item) && permission(tree, config, node, item) === "note");
    return [...view.ancestors.slice(0, 1), ...below, ...view.siblings, ...links];
}

function clip(text, length) {
    const line = text.replace(/\s+/g, " ").trim();
    return line.length > length ? line.slice(0, length - 1) + "…" : line;
}

// The inspector and the request hook use the same allowlist and excerpt lengths.
function entry(data, node, relation, detail) {
    const { tree, config } = data;
    const name = (item) =>
        clip(item.name === item.native?.id ? "Untitled" : config.names[item.id] || item.name, detail ? 160 : 72);
    const value =
        relation !== "connections" || permission(tree, config, node, data.view.current) === "note"
            ? note(config, node)
            : undefined;
    return {
        title: name(node),
        project: relation === "connections" ? name(tree.by[node.projectKey]) : undefined,
        via:
            relation === "connections" || config.hidden[node.parent]
                ? undefined
                : node.moved
                  ? "map"
                  : node.native?.parentId
                    ? "child"
                    : node.native?.forkId
                      ? "fork"
                      : undefined,
        status: node.native?.status,
        note: value && (detail ? value : clip(value, 125)),
    };
}

module.exports = {
    limit,
    scopes,
    groups,
    automatic,
    levels,
    settings,
    scope,
    note,
    neighborhood,
    recipients,
    entry,
    permission,
    grant,
    enabled,
    selected,
};
