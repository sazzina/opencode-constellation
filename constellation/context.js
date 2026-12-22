// Shared by the inspector preview and the server. Never serialize a node:
// it also contains paths, session identifiers and unrelated model metadata.
const limit = 600;
const scopes = ["off", "project", "linked"];

function settings(data) {
    const projects = {};
    const names = {};
    const notes = {};
    const hidden = {};
    for (const [id, scope] of Object.entries(data?.projects ?? {})) {
        if (!id.startsWith("project:") || !scopes.includes(scope)) continue;
        projects[id] = scope;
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
    return { projects, names, notes, hidden };
}

function note(config, node) {
    const item = config.notes[node.id];
    return item?.project === (node.projectKey ?? node.id) ? item.text : undefined;
}

function neighborhood(tree, node, config) {
    const scope = config.projects[node.projectKey];
    if (!scope || scope === "off" || config.hidden[node.id]) return;
    const visible = (entry) => !config.hidden[entry.id];
    const ancestors = [];
    for (let at = tree.by[node.parent]; at?.native && visible(at); at = tree.by[at.parent]) ancestors.push(at);
    const parent = ancestors[0];
    return {
        project: tree.by[node.projectKey],
        current: node,
        ancestors,
        children: node.children.filter(visible),
        siblings: parent ? parent.children.filter((item) => item !== node && visible(item)) : [],
        connections:
            scope === "linked"
                ? tree.related(node).filter((item) => visible(item) && config.projects[item.projectKey] === "linked")
                : [],
    };
}

module.exports = { limit, scopes, settings, note, neighborhood };
