const palette = require("./palette");
const ui = require("@opencode/ui");
const art = require("./art");
const chamfer = require("./chamfer");
const map = require("./map");
const model = require("./model");
const retro = require("./retro");
const treeControls = require("./tree-controls");
const context = require("./context");

const base = palette.space;
const border = palette.border;
const soft = palette.soft;
const ink = palette.ink;
const accent = palette.gold;
const panel = palette.surface;
const rail = palette.border;
const pad = 23;

const { text, paragraph, caption, space, divider, separator, control, icon, row } = require("./controls");

function viewSwitch(c) {
    const compact = c.width <= 655;
    const width = compact ? 80 : 180;
    return ui.row({ key: "view-switch", w: width, h: 36, align: "center", px: 3, gap: 2 }, [
        chamfer.plate(width, 36, palette.night, border),
        ...["clusters", "tree"].map((view) => {
            const label = view === "tree" ? "Tree" : "Clusters";
            const active = c.state.view === view;
            const tint = active ? accent : soft;
            const w = compact ? 36 : view === "tree" ? 68 : 104;
            return control(
                label,
                () => c.send("view", view),
                {
                    w,
                    h: 30,
                    fill: active ? palette.panel : undefined,
                    help: view === "tree" ? "Explore conversation branches" : "Explore nested star clusters",
                },
                [
                    art.symbol(view, 16, tint),
                    !compact && retro.text(label, { size: 16, color: tint, maxW: w - 32 }),
                ].filter(Boolean)
            );
        }),
    ]);
}

function bar(c) {
    const w = c.width,
        s = c.state,
        send = c.send;
    const small = w < 1160;
    const workspaceWidth = w > 945 ? 222 : 49;
    const placeholder =
        c.searchWidth < 195 ? "Search" : c.tree.native ? "Projects and chats" : "Search topics, sessions, files";
    const search = ui.row({ w: c.searchWidth, h: 34, align: "center", px: 9, gap: 5 }, [
        chamfer.plate(c.searchWidth, 34, palette.space, border),
        art.symbol("magnifying-glass", 16, soft),
        ...(!c.query
            ? [ui.box({ pin: { left: 32, top: 9 } }, [text(placeholder, 14, palette.muted, c.searchWidth - 42)])]
            : []),
        ui.field({
            key: "find",
            label: c.tree.native ? "Search projects and conversations" : "Search conversations",
            editor: c.search,
            variant: "bare",
            grow: 1,
            minW: 0,
            mono: true,
            clearable: true,
            keys: ["Escape"],
            onSubmit: () => send("first"),
        }),
    ]);
    const links =
        c.source === "native"
            ? control(
                  "Refresh sessions",
                  () => send("source", "native"),
                  { px: 8, help: "Refresh OpenCode sessions" },
                  [
                      art.symbol("refresh", 15, soft),
                      !small && retro.text("Refresh sessions", { size: 13, color: ink }),
                  ].filter(Boolean)
              )
            : control(
                  "Show connections",
                  () => send("links"),
                  { px: 8, gap: 9, help: "Show shared references across branches" },
                  [
                      small
                          ? art.symbol("network", 18, s.links ? accent : soft)
                          : retro.text("Show connections", { size: 13, color: s.links ? accent : ink }),
                      ui.row(
                          {
                              w: 31,
                              h: 18,
                              px: 3,
                              align: "center",
                              justify: s.links ? "end" : "start",
                          },
                          [
                              chamfer.plate(31, 18, s.links ? accent : palette.rail, null, 3),
                              ui.box({ w: 12, h: 12, fill: s.links ? palette.night : palette.ink }),
                          ]
                      ),
                  ]
              );
    return ui.row(
        { w, h: c.header, px: small ? 12 : pad, gap: small ? 7 : 14, align: "center", fill: base },
        [
            art.logo(),
            w > 830 && retro.text("Constellation", { size: 22, color: ink }),
            w > 945 && separator(),
            control(
                c.live ? "Open recent sessions" : "Choose workspace",
                () => send("sources"),
                {
                    w: workspaceWidth,
                    gap: 7,
                    fill: panel,
                    help: c.live ? "Open a recent conversation" : "Choose an offline demo",
                },
                [
                    art.symbol(c.source === "native" && c.live ? "speech-bubble" : "flask", 15, accent),
                    w > 945 &&
                        retro.text(sourceName(c.source, c.live), { size: 15, color: ink, maxW: workspaceWidth - 56 }),
                    art.symbol("chevron-down", 13, soft),
                ].filter(Boolean)
            ),
            viewSwitch(c),
            space(),
            search,
            (s.view === "tree" || c.source === "native") && links,
            separator(),
            icon(
                "layout-right",
                c.inspector ? "Hide inspector" : "Show inspector",
                () => send("inspector"),
                c.inspector ? accent : soft
            ),
            icon("close", "Close Constellation", () => send("close")),
        ].filter(Boolean)
    );
}

function breadcrumb(c) {
    const path = c.selected.path;
    const projects = c.tree.by.root.children.length;
    if (c.state.scope === "root" && c.state.selected === "root")
        return ui.row({ key: "breadcrumbs", pin: { left: 21, top: 18 }, gap: 9, align: "center" }, [
            art.symbol(c.tree.native ? "folder" : "branch", 16, soft),
            retro.text(c.tree.native ? projects + (projects === 1 ? " project" : " projects") : c.tree.by.root.name, {
                size: 14,
                color: ink,
                maxW: Math.max(100, c.frame.width - 200),
            }),
            text(" / ", 13, soft),
            retro.text(c.tree.by.root.sessions + (c.tree.by.root.sessions === 1 ? " session" : " sessions"), {
                size: 14,

                color: soft,
            }),
        ]);
    const items = [];
    const ids = path.length > 4 ? [path[0], ...path.slice(-2)] : path;
    for (const id of ids) {
        if (items.length) items.push(art.symbol("chevron-right", 13, palette.sky));
        const n = c.tree.by[id];
        items.push(
            control("Go to " + id, () => c.send(n.onlySession ? "focus" : "visit", id), { px: 5, maxW: 180 }, [
                retro.text(n.name, {
                    size: 14,
                    color: n === c.selected ? ink : soft,

                    maxW: Math.min(168, (c.frame.width - 90) / ids.length - 18),
                }),
            ])
        );
    }
    return ui.row(
        {
            key: "breadcrumbs",
            pin: { left: 16, top: 12 },
            align: "center",
            maxW: c.frame.width - 32,
            gap: 3,
            fill: palette.night + "C0",
            px: 5,
        },
        [
            control("Up one level", () => c.send("parent"), { w: 30, help: "Up one level" }, [
                art.symbol("arrow-left", 18, accent),
            ]),
            ...items,
        ]
    );
}

function controls(c) {
    const send = c.send,
        s = c.state;
    const style = { h: 44, align: "center", px: 6 };
    const canAnimate = s.view === "clusters" && c.frame.motion && c.frame.shader;
    const cameraWidth = canAnimate ? 210 : 173;
    const buttons = ui.row(
        { key: "camera", ...style, w: cameraWidth, gap: 2 },
        [
            chamfer.plate(cameraWidth, style.h, palette.surface + "F7", rail, 5),
            icon("minus", "Zoom out", () => send("zoom", 0.8)),
            control("Reset zoom", () => send("reset"), { w: 56, help: "Reset camera" }, [
                retro.text(Math.round(s.camera.zoom * 100) + "%", { size: 13, color: ink, maxW: 54 }),
            ]),
            icon("plus", "Zoom in", () => send("zoom", 1.25)),
            separator(),
            icon("outline-maximize", "Fit map", () => send("fit")),
            canAnimate && separator(),
            canAnimate &&
                icon(s.particles ? "pause" : "play", s.particles ? "Pause particles" : "Animate particles", () =>
                    send("particles")
                ),
        ].filter(Boolean)
    );
    const isTree = s.view === "tree";
    const compact = c.frame.width < (isTree ? 450 : 400);
    const arrange = control(
        "Auto-arrange",
        () => send("arrange"),
        {
            w: compact ? 44 : 136,
            h: style.h,
            fill: panel,
            border: rail,
            help: isTree
                ? "Auto-arrange unpinned branches and fit the tree"
                : "Auto-arrange unpinned clusters and fit the map",
        },
        [art.symbol("arrange", 18, accent), !compact && retro.text("Auto-arrange", { size: 14, color: ink })].filter(
            Boolean
        )
    );
    const tools = ui.row(
        { key: "map-tools", pin: { left: 18, bottom: 18 }, gap: 10, align: "center" },
        [buttons, arrange, isTree && treeControls.direction(c, control, style)].filter(Boolean)
    );
    const autoMode = (isTree ? s.detail : s.layers) === "auto";
    const auto = control(
        "Auto detail",
        () => (isTree ? send("auto") : send("layers", "auto")),
        {
            w: 48,
            h: 27,
            fill: autoMode ? palette.navy : panel,
            border: autoMode ? palette.rail : border,
            help: "Match detail to zoom",
        },
        [retro.text("Auto", { size: 14, color: autoMode ? accent : soft })]
    );
    const narrow = c.frame.width < cameraWidth + 450;
    const detail = isTree
        ? treeControls.rail(c, auto)
        : ui.row(
              {
                  key: "detail-controls",
                  ...style,
                  w: 252,
                  pin: { right: c.width - c.frame.width + 18, bottom: narrow ? 72 : 18 },
                  gap: 5,
                  px: 10,
              },
              [
                  chamfer.plate(252, style.h, palette.surface + "F7", rail, 5),
                  retro.text("Layers", { size: 15, color: soft }),
                  ...[1, 2, 3, 4].map((layer) => {
                      const active = c.frame.level === layer;
                      return control(
                          "Show " + layer + (layer === 1 ? " layer" : " layers"),
                          () => send("layers", layer),
                          {
                              w: 27,
                              h: 27,
                              role: "radio",
                              selected: active,
                              fill: active ? palette.rail : undefined,
                              help: [
                                  "Top level",
                                  "Include children",
                                  "Include grandchildren",
                                  "Include great-grandchildren",
                              ][layer - 1],
                          },
                          [text(String(layer), 15, active ? accent : soft)]
                      );
                  }),
                  auto,
              ]
          );
    const showLinks = s.view === "tree" && s.links;
    const hovered = c.tree.by[c.hover];
    const hint = isTree
        ? "Drag a tag to move or reorder · Drag a blue dot to link"
        : "Drag a tag to move · Drag a blue dot to link · Click it to search";
    const legendLeft = 18 + cameraWidth + 146 + (isTree ? 225 : 0) + 18;
    const legendWidth = c.frame.width - legendLeft - (isTree ? 90 : 288) - (showLinks ? 160 : 0);
    const legend =
        legendWidth >= (c.source === "native" ? 300 : 145) &&
        ui.row(
            {
                key: "legend",
                pin: { left: legendLeft, bottom: 29 },
                gap: 8,
                align: "center",
                h: 22,
            },
            [
                s.view === "tree" && c.source !== "native" && ui.box({ w: 19, h: 1.5, fill: palette.soft }),
                text(
                    c.source === "native"
                        ? hovered
                            ? hovered.onlySession
                                ? "Open " + hovered.onlySession.name
                                : hovered.name +
                                  (hovered.parent && hovered.parent !== "root"
                                      ? "  /  " + c.tree.by[hovered.parent].name
                                      : "")
                            : hint
                        : s.view === "tree"
                          ? "Branch"
                          : c.tree.by[s.scope].children.some((n) => n.children.length)
                            ? "Select a cluster to zoom in"
                            : "Select a conversation",
                    14,
                    soft,
                    legendWidth
                ),
                showLinks &&
                    ui.box({
                        w: 22,
                        h: 10,
                        ml: 7,
                        gradient: [palette.gold + "00", palette.gold + "99", palette.gold + "00"],
                        angle: 180,
                    }),
                showLinks && text("Shared reference", 11.5, soft),
            ].filter(Boolean)
        );
    return [tools, detail, legend].filter(Boolean);
}

function group(name, count) {
    return ui.row({ w: "full", h: 25, align: "center", gap: 8, mb: 4 }, [caption(name), text(String(count), 11, soft)]);
}

function children(c, n) {
    if (!n.children.length) return null;
    const first = n.children[0].type;
    const label = c.tree.native
        ? n.native
            ? "CHILDREN"
            : n.parent
              ? "CONVERSATIONS"
              : "PROJECTS"
        : first === "Module"
          ? "CATEGORIES"
          : first === "Session" && n.children.every((child) => child.type === first)
            ? "SESSIONS"
            : "TOPICS";
    const expanded = c.frame.visible[n.id] && c.frame.visible[n.id].expanded;
    return ui.col({ w: "full", gap: 2 }, [
        ui.row(
            { w: "full", align: "center", gap: 8, mb: 4 },
            [
                caption(label),
                text(String(n.children.length), 11, soft),
                space(),
                c.state.view === "tree" &&
                    n.parent &&
                    control(expanded ? "Collapse" : "Expand", () => c.send("branch", n.id), { px: 6, h: 26 }, [
                        retro.text(expanded ? "Collapse" : "Expand", { size: 11, color: soft }),
                        art.symbol(expanded ? "minus" : "chevron-down", 13, soft),
                    ]),
            ].filter(Boolean)
        ),
        ...n.children.map((child) => {
            const session = child.type === "Session";
            return control(
                "Select " + child.id,
                () => c.send("visit", child.id),
                {
                    w: "full",
                    h: 40,
                    px: 7,
                    gap: 11,
                    justify: "start",
                    align: "center",
                },
                [
                    session
                        ? art.symbol("speech-bubble", 16, child.color)
                        : ui.box({ w: 15, h: 15, center: true, radius: 8, fill: child.color + "21" }, [
                              ui.box({ w: 7, h: 7, radius: 4, fill: child.color }),
                          ]),
                    ui.col({ grow: 1, minW: 0 }, [
                        retro.text(child.name, { size: 14, color: ink, maxW: c.side - 138, wrap: true }),
                    ]),
                    !session && text(String(child.sessions), 12, soft),
                    art.symbol(
                        child.native || child.onlySession ? "arrow-up-right" : "chevron-right",
                        14,
                        palette.muted
                    ),
                ].filter(Boolean)
            );
        }),
    ]);
}

function relation(c, link) {
    const n = link.topic;
    const target = link.other;
    const id = link.from.id + "/" + link.to.id;
    const open = c.mode.kind === "evidence" && c.mode.id === id;
    const textLine = c.tree.by[n.path[1]].name + "  ·  " + link.ref;
    return ui.col(
        { w: "full", fill: open ? panel : undefined },
        [
            row(n.name, textLine, art.symbol(n.icon, 19, n.color), () => c.send("evidence", id), "Inspect " + id),
            open &&
                ui.col({ w: "full", px: 12, pb: 12, gap: 9 }, [
                    paragraph(link.evidence, 14, ink, c.side - 2 * pad - 24),
                    text(link.source + "  ·  Shared reference", 11, soft),
                    control(
                        "See " + target.id,
                        () => c.send("focus", target.id),
                        { px: 8, fill: palette.navy, w: "full" },
                        [text(target.name, 12, n.color, c.side - 112), art.symbol("arrow-right", 14, n.color)]
                    ),
                ]),
        ].filter(Boolean)
    );
}

function editor(c) {
    const child = c.mode.kind === "child";
    const title = child ? "Child conversation title" : "Topic name";
    return ui.col({ key: "editor", w: "full", gap: 9 }, [
        caption(child ? "NEW CHILD CONVERSATION" : c.mode.kind === "add" ? "NEW TOPIC" : "RENAME"),
        ...(child
            ? [
                  paragraph(
                      "Opens a new conversation. When a run finishes, its reply goes back to this parent and can wake it.",
                      14,
                      soft,
                      c.side - 2 * pad
                  ),
              ]
            : []),
        ui.row({ w: "full", h: 34, px: 9, align: "center" }, [
            chamfer.plate(c.side - 2 * pad, 34, palette.space, rail),
            ui.field({
                key: "name",
                label: title,
                variant: "bare",
                grow: 1,
                minW: 0,
                editor: c.edit,
                placeholder: title,
                mono: true,
                keys: ["Escape"],
                onSubmit: () => c.send("commit"),
            }),
        ]),
        ui.row({ gap: 8 }, [
            control(
                child ? "Create and open" : "Save",
                () => c.send("commit"),
                { w: child ? 139 : 60, fill: palette.blue },
                [retro.text(child ? "Create and open" : "Save", { size: 14, color: ink })]
            ),
            control("Cancel", () => c.send("cancel"), { px: 12 }, [retro.text("Cancel", { size: 13, color: soft })]),
        ]),
    ]);
}

function destinations(c) {
    const native = c.tree.native;
    const query = c.edit.Text().trim().toLowerCase();
    const targets = c.tree.list.filter((n) => {
        if (!n.parent || n.id === c.selected.parent) return false;
        if (!native) return n.type !== "Session";
        if (!n.native || (c.mode.project && n.projectKey !== c.mode.project)) return false;
        if (!model.canParent(c.selected, n) && !model.canConnect(c.selected, n)) return false;
        return !query || n.path.some((id) => id !== "root" && c.tree.by[id].name.toLowerCase().includes(query));
    });
    if (native) {
        const local = (n) => Number(n.projectKey === c.selected.projectKey);
        targets.sort((a, b) => local(b) - local(a));
    }
    return ui.col({ w: "full", gap: 7 }, [
        ui.row({ w: "full", align: "center" }, [
            caption(native ? "LINK ON MAP" : "MOVE ON MAP"),
            space(),
            control("Cancel", () => c.send("cancel"), { px: 7 }, [retro.text("Cancel", { size: 13, color: soft })]),
        ]),
        paragraph(
            native
                ? c.mode.project
                    ? "Connect to a chat in " + c.tree.by[c.mode.project].name + ". Both chats keep their parents."
                    : c.selected.native.parentId || c.selected.native.forkId
                      ? "This chat keeps its original parent. You can connect it to another project."
                      : "Nest under any branch in this project, or connect to another project without changing parents."
                : "Only the location on this map changes.",
            14,
            soft,
            c.side - 2 * pad
        ),
        ...(native
            ? [
                  ui.field({
                      mono: true,
                      key: "parent-filter",
                      label: "Find a conversation, branch or project",
                      editor: c.edit,
                      w: "full",
                      placeholder: "Chat, branch or project",
                      keys: ["Escape"],
                  }),
                  ...(c.selected.moved && !c.mode.project
                      ? [
                            control("Remove map link", () => c.send("file", "root"), { w: "full", fill: panel }, [
                                text("Remove map link", 14, ink),
                            ]),
                        ]
                      : []),
                  ...(targets.length > 40 ? [text("Showing 40 of " + targets.length, 13, soft)] : []),
                  ...(!targets.length ? [text("No matching conversations", 14, soft)] : []),
              ]
            : []),
        ...(native ? targets.slice(0, 40) : targets).map((n) => {
            const cross = native && model.canConnect(c.selected, n);
            const connected = cross && c.tree.related(c.selected).includes(n);
            const action = connected ? "disconnect" : cross ? "connect" : "file";
            const label = action === "disconnect" ? "Disconnect" : cross ? "Connect" : "Nest under";
            return row(
                n.name,
                native
                    ? label + " · " + c.tree.by[cross ? n.projectKey : n.parent].name
                    : n.type === "Module"
                      ? null
                      : c.tree.by[n.parent].name,
                art.symbol(cross ? "network" : n.icon, 16, cross ? palette.mist : n.color),
                () => c.send(action, n.id),
                label + " " + n.id
            );
        }),
    ]);
}

function contextEditor(c) {
    if (c.mode.kind === "context-loading") return caption("LOADING AI CONTEXT…");
    if (c.mode.kind === "context-saving") return caption("SAVING AI CONTEXT…");
    const n = c.selected;
    const config = c.mode.config;
    const project = c.tree.by[c.mode.project];
    const scope = config.projects[project.id] ?? "off";
    const hidden = config.hidden[n.id];
    const view = n.native && context.neighborhood(c.tree, n, config);
    const w = c.side - 2 * pad;
    const width = Math.floor((w - 12) / 3);
    const count = c.edit.Text().trim().length;
    return ui.col(
        { w, gap: 11 },
        [
            caption("AI CONTEXT  /  " + (c.live ? "LOCAL" : "SAMPLE")),
            text("Project: " + project.name, 15, ink, w),
            ui.row(
                { w, gap: 6 },
                context.scopes.map((value, i) => {
                    const title = ["Off", "Project", "Linked"][i];
                    const active = value === scope;
                    return control(
                        "AI context: " + title,
                        () => c.send("context-scope", value),
                        { w: width, border: active ? accent : rail, fill: active ? palette.panel : panel },
                        [text(title, 14, active ? accent : soft)]
                    );
                })
            ),
            paragraph(
                scope === "off"
                    ? "Sharing is off for this project. Saved notes stay local."
                    : "The model receives related chat titles, run status and saved notes. Transcripts stay private." +
                          (scope === "linked"
                              ? " Direct links work when both projects choose Linked."
                              : " Other projects are excluded."),
                14,
                soft,
                w
            ),
            n.native &&
                control(
                    hidden ? "Include this chat in AI context" : "Hide this chat from AI context",
                    () => c.send("context-hide"),
                    { w, border: hidden ? accent : rail, fill: panel },
                    [
                        text(
                            hidden ? "Hidden · Include this chat" : "Hide this chat from AI context",
                            14,
                            hidden ? accent : ink
                        ),
                    ]
                ),
            ui.row({ w, align: "center" }, [
                caption(n.native ? "CHAT NOTE" : "PROJECT NOTE"),
                space(),
                text(count + "/" + context.limit, 12, count > context.limit ? accent : soft),
            ]),
            ui.field({
                key: "context-note",
                label: "Goal, decision or finding",
                editor: c.edit,
                w,
                h: 92,
                multiline: true,
                placeholder: "Goal, decision or finding",
                keys: ["Escape"],
                onSubmit: () => c.send("context-save"),
            }),
            ui.row({ w, gap: 8 }, [
                control("Save AI context", () => c.send("context-save"), { w: 96, fill: palette.blue }, [
                    text("Save", 14, ink),
                ]),
                control("Cancel", () => c.send("cancel"), { px: 12 }, [text("Cancel", 14, soft)]),
            ]),
            !c.live && paragraph("Sample only. These changes never reach a model.", 13, accent, w),
            n.native && hidden && paragraph("This chat neither receives nor shares map context.", 14, soft, w),
            !n.native &&
                scope !== "off" &&
                paragraph("This note applies to every included chat in this project.", 14, soft, w),
            view && caption("RELATED CHATS AFTER SAVE"),
            view &&
                !view.ancestors.length &&
                !view.children.length &&
                !view.siblings.length &&
                !view.connections.length &&
                text("No shared relatives", 14, soft, w),
            ...(view
                ? ["ancestors", "children", "siblings", "connections"].flatMap((group) => {
                      const items = view[group];
                      if (!items.length) return [];
                      return [
                          text(group.toUpperCase() + " · " + items.length, 12, soft, w),
                          ...items.slice(0, 3).map((item) => text(item.name, 14, ink, w)),
                      ];
                  })
                : []),
        ].filter(Boolean)
    );
}

function inspector(c) {
    const n = c.selected,
        color = n.color,
        w = c.side;
    const pinned = !!c.state.pins[n.id];
    const session = n.type === "Session";
    const inner = w - 2 * pad;
    const available = inner - (session || c.tree.native ? 0 : 32 + 7);
    const actionWidth = n.parent ? Math.floor((available - 7) / 2) : available;
    const links = c.tree.related(n);
    const inProject = n.native && n.parent === n.projectKey;
    const linkAction = !n.native
        ? "Move to topic"
        : n.native.parentId || n.native.forkId
          ? "Connect across projects"
          : "Set parent on map";
    const editing = ["rename", "add", "child"].includes(c.mode.kind);
    const sharing = c.mode.kind.startsWith("context") && c.mode.id === n.id;
    const send = c.send;
    const type = n.local
        ? "Local topic"
        : n.type === "Project" && !n.parent
          ? "Workspace"
          : n.type === "Module"
            ? "Category"
            : n.type;
    const subtitle = session
        ? n.native && c.live
            ? "OpenCode session"
            : "Sample session"
        : type + "  ·  " + n.sessions + (n.sessions === 1 ? " session" : " sessions");
    const header = ui.row({ w: "full", align: "center", gap: 13 }, [
        ui.box({ w: 44, h: 44, center: true }, [
            chamfer.plate(44, 44, color + "14", color + "42", 5),
            art.symbol(session ? "speech-bubble" : n.icon, 24, color),
        ]),
        ui.col({ grow: 1, minW: 0, gap: 3 }, [
            paragraph(n.name, session ? 19 : 22, ink, inner - 58),
            text(subtitle, 12, soft),
        ]),
    ]);
    const summary =
        n.summary ||
        (n.local
            ? "A topic you added to this map."
            : "Explore the sample sessions and shared references for " + n.name.toLowerCase() + ".");
    const tools = ui.row(
        { w: "full", align: "center", gap: 7 },
        [
            control("Focus", () => send("focus", n.id), { w: actionWidth, border: rail, fill: panel, h: 34 }, [
                art.symbol("target", 16, ink),
                retro.text("Focus", { size: 13, color: ink }),
            ]),
            n.parent &&
                control(
                    "Pin",
                    () => send("pin"),
                    {
                        w: actionWidth,
                        border: pinned ? color + "77" : rail,
                        fill: pinned ? color + "18" : panel,
                        h: 34,
                        help: pinned ? "Unlock position" : "Lock position on map",
                    },
                    [
                        art.symbol("pin", 16, pinned ? color : ink),
                        retro.text(pinned ? "Unpin" : "Pin", { size: 13, color: pinned ? color : ink }),
                    ]
                ),
            !session && !c.tree.native && icon("edit", "Rename", () => send("rename")),
        ].filter(Boolean)
    );
    const content = [
        header,
        paragraph(summary, 14, soft, inner),
        tools,
        n.native &&
            control("Open session", () => send("open"), { w: inner, h: 38, fill: palette.blue }, [
                retro.text("Open conversation", { size: 15, color: ink }),
                art.symbol("arrow-up-right", 16, ink),
            ]),
        c.canCreate &&
            !editing &&
            control("New child", () => send("child"), { w: inner, h: 35, border: rail }, [
                art.symbol("plus", 16, soft),
                text(c.mode.kind === "creating" ? "Creating…" : "New child", 15, ink),
            ]),
        editing && editor(c),
        c.tree.native &&
            c.local &&
            n.parent &&
            !editing &&
            control("AI context", () => send("context"), { w: inner, h: 34, border: rail }, [
                art.symbol("network", 16, palette.ice),
                text("AI context", 15, ink),
                art.symbol("chevron-right", 14, soft),
            ]),
        n.native &&
            n.parent !== "root" &&
            ui.col({ w: "full", gap: 6 }, [
                caption(
                    inProject ? "PROJECT" : n.moved ? "PARENT ON MAP" : n.native.parentId ? "REPORTS TO" : "FORKED FROM"
                ),
                control(
                    inProject ? "View project" : "Open parent",
                    () => send(inProject ? "focus" : "visit", n.parent),
                    { w: inner, h: 46, gap: 8, px: 7, fill: panel },
                    [
                        art.symbol(inProject ? "folder" : "branch", 16, n.color),
                        retro.text(c.tree.by[n.parent].name, { size: 14, maxW: inner - 72, wrap: true, color: ink }),
                        art.symbol(inProject ? "chevron-right" : "arrow-up-right", 14, soft),
                    ]
                ),
            ]),
        session &&
            !pinned &&
            (!n.native ||
                n.moved ||
                c.tree.list.some((parent) => model.canParent(n, parent) || model.canConnect(n, parent))) &&
            control(linkAction, () => send("move-session"), { w: inner, border: rail }, [
                art.symbol("branch", 16, soft),
                text(linkAction, 14, ink),
            ]),
        n.native &&
            links.length > 0 &&
            ui.col({ w: "full", gap: 3 }, [
                group("CONNECTIONS", links.length),
                ...links.map((other) =>
                    ui.col({ w: "full", gap: 2 }, [
                        row(
                            other.name,
                            c.tree.by[other.projectKey].name,
                            art.symbol("network", 16, palette.mist),
                            () => send("visit", other.id),
                            "Open connected chat " + other.id
                        ),
                        control(
                            "Disconnect " + other.id,
                            () => send("disconnect", other.id),
                            { w: "full", h: 28, fill: panel },
                            [text("Remove connection", 13, soft)]
                        ),
                    ])
                ),
            ]),
        divider("full"),
        children(c, n),
        n.native &&
            ui.col({ w: "full", gap: 12 }, [
                caption("WORKING DIRECTORY"),
                paragraph(n.native.directory || "No working folder", 14, soft, inner),
            ]),
        n.question &&
            ui.col({ w: "full", gap: 10 }, [
                caption("YOU"),
                paragraph(n.question, 14, ink, inner),
                caption("ASSISTANT"),
                paragraph(n.answer, 14, ink, inner),
            ]),
        n.ref &&
            ui.col({ w: "full", gap: 12 }, [
                caption("REFERENCED IN SESSION"),
                ui.row({ w: "full", align: "center", gap: 9 }, [
                    art.symbol("code", 17, color),
                    text(n.ref, 13, ink, inner - 30),
                ]),
                paragraph("Sample conversation and reference.", 13, soft, inner),
            ]),
        !n.native && links.length > 0 && divider("full"),
        !n.native &&
            links.length > 0 &&
            ui.col({ w: "full", gap: 2 }, [
                group("RELATED TOPICS", links.length),
                ...links.map((link) => relation(c, link)),
            ]),
        !editing &&
            !c.tree.native &&
            !session &&
            control("Add topic", () => send("add"), { w: inner, h: 35, border: rail }, [
                art.symbol("plus", 15, soft),
                retro.text("Add topic", { size: 13, color: ink }),
            ]),
    ].filter(Boolean);
    return ui.col(
        {
            key: "inspector",
            pin: { top: 0, right: (c.panelAmount - 1) * w },
            w,
            h: c.frame.height,
            fill: base,
            clip: true,
            onPress: () => {},
        },
        [
            ui.box({ pin: { left: 0, top: 0, bottom: 0 }, w: 1, fill: border }),
            ui.row({ w, h: 55, px: pad, align: "center" }, [
                caption("INSPECTOR"),
                space(),
                icon("close-small", "Dismiss inspector", () => send("inspector"), soft),
            ]),
            ui.col(
                {
                    key:
                        "info-" +
                        n.id +
                        "-" +
                        (sharing ? "context" : c.mode.kind === "choose-topic" ? "choose" : "read"),
                    w,
                    grow: 1,
                    minH: 0,
                    scrollY: true,
                    px: pad,
                    gap: 18,
                    pb: 24,
                },
                sharing
                    ? [header, contextEditor(c)]
                    : c.mode.kind === "choose-topic"
                      ? [header, destinations(c)]
                      : content
            ),
        ]
    );
}

function sourceName(key, live) {
    if (key === "sample") return "Sample conversations";
    if (key === "native") return live ? "OpenCode sessions" : "OpenCode sample";
    return "Robotics sample";
}

function recent(c) {
    const limit = model.clamp(Math.floor((c.height - c.header - 68) / 52), 1, 7);
    const items = c.tree.list
        .filter((node) => node.native)
        .sort((a, b) => (b.native.updated ?? 0) - (a.native.updated ?? 0))
        .slice(0, limit);
    const w = Math.min(336, c.width - 24);
    const h = 48 + Math.max(1, items.length) * 52;
    return ui.col(
        {
            pin: { left: c.width >= 1160 ? 230 : c.width > 830 ? 176 : 12, top: c.header - 5 },
            w,
            h,
            pad: 12,
            gap: 2,
        },
        [
            chamfer.plate(w, h, panel, rail, 5),
            caption("RECENT SESSIONS"),
            ...items.map((n) =>
                row(
                    n.name,
                    c.tree.by[n.projectKey].name,
                    art.symbol("speech-bubble", 16, n.color),
                    () => c.send("visit", n.id),
                    "Open " + n.id
                )
            ),
            !items.length && text(c.frame.loading ? "Loading conversations…" : "No open conversations yet.", 14, soft),
        ].filter(Boolean)
    );
}

function sources(c) {
    if (c.live) return recent(c);
    return ui.col(
        {
            pin: { left: c.width >= 1160 ? 198 : c.width > 945 ? 167 : 12, top: c.header - 5 },
            w: 294,
            h: 206,
            pad: 12,
            gap: 5,
        },
        [
            chamfer.plate(294, 206, panel, rail, 5),
            caption("WORKSPACES"),
            ...["sample", "robotics", "native"].map((key) =>
                row(
                    sourceName(key, c.live),
                    key === "sample"
                        ? "Five subjects with example chats"
                        : key === "robotics"
                          ? "Explore a single project in depth"
                          : "Offline sessions from OpenCode",
                    art.symbol(c.source === key ? "check" : "folder", 16, c.source === key ? accent : soft),
                    () => c.send("source", key),
                    "Workspace " + key
                )
            ),
        ]
    );
}

function results(c) {
    const w = Math.min(370, c.width - 32);
    const h = c.results.length ? 16 + c.results.length * 52 : 54;
    return ui.col(
        {
            pin: {
                right: c.width < 880 ? 12 : c.state.view === "tree" || c.source === "native" ? 190 : 132,
                top: c.header - 5,
            },
            w,
            h,
            px: 10,
            py: 9,
            gap: 2,
        },
        [
            chamfer.plate(w, h, palette.panel, rail, 5),
            ...(c.results.length
                ? c.results.map((n) =>
                      row(
                          n.name,
                          n.ref ||
                              n.path
                                  .slice(0, -1)
                                  .map((id) => c.tree.by[id].name)
                                  .join(" / ") ||
                              "Project",
                          art.symbol(n.type === "Session" ? "speech-bubble" : n.icon, 17, n.color),
                          () => c.send("visit", n.id),
                          "Find " + n.id
                      )
                  )
                : [text("No matching conversations", 14, soft)]),
        ]
    );
}

function render(view, c) {
    const f = c.frame;
    const toolbar = [
        c.width,
        c.source,
        c.live,
        c.state.view,
        c.state.links,
        c.inspector,
        c.search.Version(),
        f.loading,
    ];
    return ui.frame(
        {
            key: "constellation",
            w: c.width,
            h: c.height,
            fill: base,
            clip: true,
            keys: ["Escape"],
            onKey: () => c.send("escape"),
            onPress: () => {},
            focusable: true,
        },
        [
            ui.col({ w: c.width, h: c.height }, [
                view.Memo("toolbar", toolbar.join("-"), () => bar(c)),
                divider(c.width),
                ui.box(
                    { w: c.width, h: f.height, clip: true },
                    [
                        map.render(view, f, c.state, c.selected, c.hover, c.send),
                        !f.drop?.project && breadcrumb(c),
                        ...controls(c),
                        c.undo.kind === "drop" &&
                            !f.drop &&
                            ui.box({ pin: { right: c.width - f.width + 16, top: 12 } }, [
                                control(
                                    "Undo drop",
                                    () => c.send("undo"),
                                    {
                                        w: 108,
                                        h: 34,
                                        fill: panel,
                                        border: accent,
                                        help: "Undo move: " + c.undo.name,
                                    },
                                    [art.symbol("arrow-left", 16, accent), text("Undo drop", 14, ink)]
                                ),
                            ]),
                        c.panelAmount > 0 &&
                            view.Memo(
                                "inspector",
                                [
                                    c.tree.revision,
                                    c.side,
                                    f.height,
                                    c.selected.id,
                                    c.mode.kind,
                                    c.mode.id,
                                    c.mode.project,
                                    c.mode.config?.projects[c.mode.project],
                                    c.mode.config?.hidden[c.selected.id],
                                    c.local,
                                    c.edit.Version(),
                                    c.state.view,
                                    c.canCreate,
                                    c.state.pins[c.selected.id],
                                    f.visible[c.selected.id]?.expanded,
                                ].join(":"),
                                () => inspector(c)
                            ),
                        c.warning &&
                            ui.row({ key: "warning", pin: { top: 48, left: 20 }, fill: panel, pad: 10 }, [
                                text(c.warning, 13, palette.gold),
                            ]),
                    ].filter(Boolean)
                ),
            ]),
            c.query && results(c),
            c.mode.kind === "sources" &&
                view.Memo("sources", [c.tree.revision, c.source, c.live, c.width, c.height, f.loading].join(":"), () =>
                    sources(c)
                ),
        ].filter(Boolean)
    );
}

module.exports = { render };
