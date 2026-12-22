const palette = require("./palette");

function identity(serverId, id) {
    return "session:" + JSON.stringify([serverId, id]);
}

function root() {
    return {
        id: "root",
        name: "Projects",
        type: "Project",
        group: "root",
        parent: null,
        color: palette.ink,
        summary: "OpenCode projects with active conversations, child sessions and forks.",
    };
}

function directoryName(path) {
    return path
        ?.replace(/[\\/]+$/, "")
        .split(/[\\/]/)
        .pop();
}

// A checkout and its worktrees share a project ID. Older servers may
// supply only "global", in which case keep unrelated directories separate.
function projectKey({ serverId, projectId, directory }) {
    const key =
        projectId && projectId !== "global"
            ? ["id", projectId]
            : ["directory", directory?.replace(/[\\/]+$/, "") || directory];
    return "project:" + JSON.stringify([serverId, ...key]);
}

function grouped(rows, projects = []) {
    const index = new Map(projects.map((project) => [project.id, project]));
    const groups = new Map();
    for (const row of rows.values()) {
        if (groups.has(row.projectKey)) continue;
        const { projectId, directory } = row.native;
        const project = projectId && projectId !== "global" && index.get(projectId);
        const path = project?.canonical || project?.worktree || directory;
        const name = projectId?.startsWith("scratch-")
            ? "No project"
            : project?.name?.trim() || directoryName(path) || path || "No project";
        groups.set(row.projectKey, {
            id: row.projectKey,
            parent: "root",
            type: "Project",
            name,
            summary: path || "Conversations without a working directory.",
        });
    }
    return [root(), ...groups.values(), ...rows.values()];
}

function conversation(session) {
    const {
        id,
        serverId,
        directory,
        projectId,
        parentId,
        forkId,
        agent,
        providerId,
        modelId,
        created,
        updated,
        status,
        messages,
    } = session;
    const model = [providerId, modelId].filter(Boolean).join(" / ");
    const count = messages == null ? "" : messages + (messages === 1 ? " message" : " messages");
    const parent = parentId || forkId;
    return {
        id: identity(serverId, id),
        projectKey: projectKey(session),
        parent: parent ? identity(serverId, parent) : "root",
        type: "Session",
        name: (session.title || "").trim() || id,
        summary: [agent, model, count, status].filter(Boolean).join("  ·  ") || serverId || directory || id,
        native: {
            id,
            serverId,
            directory,
            projectId,
            parentId,
            forkId,
            agent,
            providerId,
            modelId,
            created,
            updated,
            status,
            messages,
        },
    };
}

function create(ctx) {
    const Sessions = ctx.GetService("Sessions");
    const Tabs = ctx.GetService("Tabs");
    const Server = ctx.GetService("Server");
    const Servers = ctx.GetService("Servers");
    const live = () => Server.IsLive();
    const verified = new WeakSet();
    let scan = { kind: "idle" };

    // Local fallback for unavailable servers and the source for offline fixtures.
    function project(current, indexed = []) {
        const rows = new Map();
        for (const session of Sessions.List()) {
            const node = conversation(session);
            if (!rows.has(node.id)) rows.set(node.id, node);
        }
        if (current) {
            let node = conversation(current);
            rows.set(node.id, node);
            // A routed child can arrive before its parent appears in the
            // desktop list. Recover the visible ancestry on this server only.
            for (let depth = 0; depth < 3 && node.parent !== "root"; depth++) {
                const id = node.native.parentId || node.native.forkId;
                const known = rows.get(node.parent) ?? indexed.find((item) => item.id === node.parent);
                const session = !known && Sessions.Get(id, current.serverId);
                const parent = known || (session && conversation(session));
                if (!parent || parent.id !== node.parent) break;
                rows.set(parent.id, parent);
                node = parent;
            }
        }
        return grouped(rows);
    }

    function fromServer(row, serverId, cached) {
        if (typeof row?.id !== "string" || !row.id.startsWith("ses")) return null;
        const node = conversation({
            id: row.id,
            serverId,
            title: row.title,
            directory: row.location?.directory ?? cached?.directory,
            projectId: row.projectID ?? cached?.projectId,
            parentId: row.parentID,
            forkId: row.fork?.sessionID,
            agent: row.agent,
            providerId: row.model?.providerID,
            modelId: row.model?.id,
            created: row.time?.created,
            updated: row.time?.updated,
            status: cached?.status,
            messages: cached?.messages,
        });
        // The desktop initially requests only roots. Unknown children can
        // still be opened when their identity came directly from this server.
        verified.add(node.native);
        return node;
    }

    function step(event) {
        if (event.kind === "start") scan = { kind: "reading", server: event.server };
        if (event.kind === "finish" && scan === event.request) scan = { kind: "idle" };
        return scan;
    }

    // Names and canonical paths are optional. A missing project endpoint
    // should never cost us the full session index.
    async function projectIndex(server) {
        try {
            const result = await Server.RequestAsync("GET", "/api/project", null, { server });
            const items = Array.isArray(result.json) ? result.json : result.json?.data;
            return result.ok && Array.isArray(items) ? items.filter((item) => item?.id) : [];
        } catch {
            return [];
        }
    }

    // The API includes child sessions and distinguishes a reporting child
    // (parentID) from an independent copy of a conversation (fork.sessionID).
    async function load() {
        const server = Servers.Current();
        if (!server || !live()) return null;
        const request = step({ kind: "start", server });
        const cached = new Map();
        for (const row of Sessions.List()) if (row.serverId === server) cached.set(row.id, row);
        const rows = new Map();
        const cursors = new Set();
        let path = "/api/session?archived=false&order=desc&limit=200";
        try {
            while (true) {
                const result = await Server.RequestAsync("GET", path, null, { server });
                if (request !== scan || !live() || Servers.Current() !== server) return null;
                if (!result.ok || !Array.isArray(result.json?.data)) return null;
                for (const row of result.json.data) {
                    const node = fromServer(row, server, cached.get(row?.id));
                    if (!node) return null;
                    if (!rows.has(node.id)) rows.set(node.id, node);
                }
                const next = result.json.cursor?.next;
                if (!next) break;
                if (typeof next !== "string" || cursors.has(next)) return null;
                cursors.add(next);
                path = "/api/session?cursor=" + Server.EncodeUri(next) + "&limit=200";
            }
            const projects = rows.size ? await projectIndex(server) : [];
            if (request !== scan || !live() || Servers.Current() !== server) return null;
            return grouped(rows, projects);
        } catch {
            return null;
        } finally {
            step({ kind: "finish", request });
        }
    }

    function valid(node) {
        const target = node?.native;
        if (!target?.id || node.id !== identity(target.serverId, target.id)) return false;
        if (live()) {
            if (!target.serverId || target.serverId !== Servers.Current()) return false;
            if (verified.has(target)) return true;
        }
        const session = target.serverId ? Sessions.Get(target.id, target.serverId) : Sessions.Get(target.id);
        if (!session) return false;
        return session.id === target.id && (!target.serverId || session.serverId === target.serverId);
    }

    function open(node) {
        if (!valid(node)) return false;
        const target = node.native;
        // The host routes to the exact child inside its root's tab. Focusing
        // the returned tab separately would route back to the root instead.
        return !!Tabs.Open(
            target.serverId ? { server: target.serverId, sessionId: target.id } : { sessionId: target.id }
        );
    }

    function canCreate(parent) {
        return live() && Server.CanWrite() && valid(parent);
    }

    async function child(parent, title) {
        if (!canCreate(parent)) return null;
        const server = parent.native.serverId;
        const parentID = parent.native.id;
        try {
            const { providerId, modelId } = parent.native;
            const model = providerId && modelId ? { providerID: providerId, id: modelId } : undefined;
            const result = await Server.RequestAsync("POST", "/api/session", { parentID, title, model }, { server });
            if (!result.ok || !live() || Servers.Current() !== server) return null;
            const row = result.json?.data;
            if (row?.parentID !== parentID || row.id === parentID) return null;
            const node = fromServer(row, server);
            if (node) node.projectKey = parent.projectKey;
            return node;
        } catch {
            return null;
        }
    }

    return { live, empty: () => [root()], project, load, open, canCreate, child, fromServer };
}

module.exports = { create, identity, conversation, grouped };
