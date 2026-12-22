const palette = require("./palette");
function project(root, modules, topics) {
    const nodes = [
        {
            id: "root",
            parent: null,
            type: "Project",
            group: "root",
            color: palette.ink,
            ...root,
        },
    ];
    const colors = {};
    for (const [id, name, color, summary] of modules) {
        colors[id] = color;
        nodes.push({ id, parent: "root", group: id, type: "Module", name, color, summary });
    }
    for (const [id, group, name, ...sessions] of topics) {
        const color = colors[group];
        nodes.push({ id, parent: group, group, name, type: "Topic", color });
        for (const [index, session] of sessions.entries()) {
            const [title, summary, ref, question, answer] = session;
            nodes.push({
                id: id + "-" + index,
                parent: id,
                group,
                type: "Session",
                color,
                name: title,
                summary,
                ref,
                question,
                answer,
            });
        }
    }
    return nodes;
}

// Starter map for the launcher's offline OpenCode fixture. Like "Set parent
// on map", this leaves each session and its actual parentID untouched.
function layout(nodes) {
    const ids = new Map();
    for (const node of nodes) {
        const match = /^ses_fx(\d{4})a+$/.exec(node.native?.id || "");
        if (match) ids.set(Number(match[1]), node.id);
    }
    const membership = {};
    for (const [parent, ...children] of [
        [3, 4, 5], // Sidebar and scrolling
        [6, 7], // Harbor
        [8, 9], // Tidepool
        [19, 12, 15], // Toolchain rollout
        [12, 13, 20],
        [20, 16, 17],
        [15, 14, 18],
    ]) {
        if (!ids.has(parent)) continue;
        for (const id of children) {
            if (ids.has(id)) membership[ids.get(id)] = { parent: ids.get(parent) };
        }
    }
    return membership;
}

module.exports = { project, layout };
