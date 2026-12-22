const ui = require("@opencode/ui");
const context = require("./context");
const decisions = require("./decisions");
const review = require("./review");
const palette = require("./palette");
const { text, paragraph, caption, space, divider, control } = require("./controls");
const { ink, soft, gold, mist, nearby, muted } = palette;

function overview(tree, node, config, pending, now) {
    const view = node.native && context.neighborhood(tree, node, config, now);
    const waiting = pending.filter((item) => review.relevant(item, node, tree)).length;
    const records = view
        ? view.decisions
        : decisions.assess(
              config.decisions.filter((r) => r.status === "active" && review.relevant(r, node, tree)),
              now
          );
    const alerts = records.filter((item) => item.conflict || item.overdue).length;
    if (!view) return { waiting, alerts, records };
    const colors = new Map([[node.id, gold]]);
    for (const group of context.groups) {
        for (const item of view[group]) colors.set(item.id, group === "connections" ? mist : nearby);
    }
    for (const item of view.decisions) {
        if (item.record.source !== node.id) colors.set(item.record.source, palette.decision);
    }
    return { colors, waiting, alerts, view, records };
}

function choices(w, label, titles, active, press) {
    const width = Math.floor((w + 5) / titles.length) - 5;
    return ui.row(
        { w, gap: 5 },
        titles.map((title, index) =>
            control(
                label + ": " + title,
                () => press(index),
                {
                    w: width,
                    h: 30,
                    border: index === active ? gold : palette.rail,
                    fill: index === active ? palette.panel : palette.surface,
                },
                [text(title, 13, index === active ? gold : soft, width - 5)]
            )
        )
    );
}

function action(w, label, press, color = ink, key = label) {
    return control(key, press, { w, border: palette.rail }, [text(label, 14, color, w - 10)]);
}

function settings(c, w) {
    const config = c.mode.config;
    const n = c.selected;
    const scope = context.scope(config, c.mode.project);
    const count = c.edit.Text().trim().length;
    return [
        text("Project: " + c.tree.by[c.mode.project].name, 15, ink, w),
        choices(w, "AI context", ["Off", "Project", "Linked"], context.scopes.indexOf(scope), (i) =>
            c.send("context-scope", context.scopes[i])
        ),
        paragraph(
            scope === "off"
                ? "Sharing is off for this project. Saved notes stay local."
                : "The model receives nearby titles, status and notes. No transcripts." +
                      (scope === "linked"
                          ? " Saved links resume when both projects opt in. Check Links before saving."
                          : " Other projects are excluded."),
            14,
            soft,
            w
        ),
        n.native &&
            action(
                w,
                config.hidden[n.id] ? "Hidden · Include this chat" : "Hide this chat from AI context",
                () => c.send("context-hide"),
                config.hidden[n.id] ? gold : ink
            ),
        ui.row({ w, align: "center" }, [
            caption(n.native ? "CHAT NOTE" : "PROJECT NOTE"),
            space(),
            text(count + "/" + context.limit, 12, count > context.limit ? gold : soft),
        ]),
        ui.field({
            key: "context-note",
            label: "Goal, decision or finding",
            editor: c.edit,
            w,
            h: 82,
            multiline: true,
            placeholder: "Goal, decision or finding",
            keys: ["Escape"],
        }),
        !n.native && paragraph("Included chats in this project can read this note.", 13, soft, w),
        divider(w),
        caption("PROJECT DECISIONS"),
        choices(
            w,
            "AI suggestions",
            ["Off", "Suggest only"],
            Number(config.suggestions[c.mode.project] !== false),
            (i) => {
                if (i !== Number(config.suggestions[c.mode.project] !== false))
                    c.send("review", { kind: "suggestions" });
            }
        ),
        paragraph(
            "An enabled chat can suggest a decision during a run. Only approved decisions are shared.",
            13,
            soft,
            w
        ),
        divider(w),
        caption("DEFAULT FOR NEW PROJECTS"),
        choices(w, "New projects", ["Off", "Project"], Number(config.defaults === "project"), (i) =>
            c.send("context-default", i ? "project" : "off")
        ),
        paragraph(
            "Projects already on this map keep their settings. Unlisted projects use this default. Chats inherit their project mode.",
            13,
            soft,
            w
        ),
    ];
}

function pager(c, w, count, size) {
    if (count <= size) return;
    const page = c.mode.page;
    const offset = page.offset ?? 0;
    const go = (start) => c.send("context-page", { ...page, offset: start });
    return ui.row(
        { w, gap: 6, align: "center" },
        [
            offset > 0 && action(62, "Prev", () => go(offset - size)),
            space(),
            text(offset + 1 + "–" + Math.min(offset + size, count) + " / " + count, 13, soft),
            space(),
            offset + size < count && action(62, "Next", () => go(offset + size)),
        ].filter(Boolean)
    );
}

function preview(c, w) {
    const { config, page } = c.mode;
    const node = c.selected;
    const tree = c.tree;
    const outgoing = !node.native || page.direction === "out";
    const offset = page.offset ?? 0;
    const body = [
        caption("PREVIEW AFTER SAVE"),
        node.native &&
            choices(w, "Preview", ["Receives", "Note readers"], Number(outgoing), (i) =>
                c.send("context-page", { kind: "preview", direction: i ? "out" : "in" })
            ),
    ];
    if (outgoing) {
        const readers = context.recipients(tree, node, config, c.frame.overview?.view);
        const note = c.edit.Text().trim();
        return [
            ...body,
            text("Who can read this note · " + readers.length, 14, ink, w),
            paragraph(note || "No note yet. These chats would have access if you add one.", 13, soft, w),
            pager(c, w, readers.length, 12),
            ...readers.slice(offset, offset + 12).map((n) => {
                const local = n.projectKey === c.mode.project;
                return paragraph(
                    (local ? "" : tree.by[n.projectKey].name + " / ") + n.name,
                    14,
                    local ? nearby : mist,
                    w
                );
            }),
        ];
    }
    const view = c.frame.overview?.view;
    if (!view) return [...body, paragraph("This chat receives and shares no map context.", 14, soft, w)];
    const entries = [
        { item: view.project, group: "project" },
        { item: node, group: "current" },
    ];
    view.decisions.forEach((decision, index) => entries.push({ decision, extra: index >= context.automatic }));
    for (const group of context.groups) {
        view[group].forEach((item, index) => entries.push({ item, group, extra: index >= context.automatic }));
    }
    return [
        ...body,
        paragraph("The model can look up full notes and extra chats. Run status may change.", 13, soft, w),
        ui.row({ gap: 10 }, [
            text("Current", 13, gold),
            text("Nearby", 13, nearby),
            text("Linked", 13, mist),
            text("Excluded", 13, muted),
        ]),
        view.decisions.length > 0 && text("Purple · Decision source", 13, palette.decision),
        pager(c, w, entries.length, 8),
        ...entries.slice(offset, offset + 8).flatMap(({ item, group, extra, decision }) => {
            if (decision) {
                const r = decision.record;
                const flagged = decision.conflict || decision.overdue;
                return [
                    divider(w),
                    text(extra ? "DECISION · LOOKUP ONLY" : "DECISION · AUTO", 12, soft, w),
                    paragraph(
                        r.topic + (flagged && !extra ? " · Value withheld" : ": " + r.value),
                        14,
                        palette.decision,
                        w
                    ),
                    flagged && text("Check before use · see Decisions", 13, gold, w),
                    text("Source: " + tree.by[r.source].name, 13, soft, w),
                ];
            }
            const row = context.entry({ tree, config, view }, item, group, extra);
            const color = row.project ? mist : item === node ? gold : nearby;
            return [
                divider(w),
                text(group.toUpperCase() + (extra ? " · LOOKUP ONLY" : " · AUTO"), 12, soft, w),
                paragraph((row.project ? row.project + " / " : "") + row.title, 14, color, w),
                row.status && text(row.status, 12, muted, w),
                row.note && paragraph(row.note, 13, ink, w),
            ];
        }),
    ];
}

function links(c, w) {
    const config = c.mode.config;
    const node = c.selected;
    const pairs = node.native
        ? c.tree.related(node).map((other) => [node, other])
        : c.tree.links
              .filter((link) => link.from.projectKey === node.id || link.to.projectKey === node.id)
              .map((link) => (link.from.projectKey === node.id ? [link.from, link.to] : [link.to, link.from]));
    const index = c.mode.page.offset ?? 0;
    if (!pairs[index])
        return [
            caption("NO CROSS-PROJECT LINKS"),
            paragraph(
                "Drag a chat’s blue circle to another project. New links start as map references only.",
                14,
                soft,
                w
            ),
        ];
    const [here, other] = pairs[index];
    const receive = context.permission(c.tree, config, other, here);
    const send = context.permission(c.tree, config, here, other);
    const active = context.enabled(config, here, other);
    const label =
        receive === "none"
            ? send === "none"
                ? "Reference"
                : "Provides to"
            : send === "none"
              ? "Depends on"
              : "Collaborates";
    const change = (values) => c.send("context-access", { id: other.id, ...values });
    const levels = ["None", "Title", "+ Note"];
    const sent = context.selected(c.tree, config, here, other);
    const available = config.decisions.filter(
        (r) => r.source === here.id && r.project === here.projectKey && r.status === "active"
    );
    const incoming = context.selected(c.tree, config, other, here);
    const received = config.decisions.filter(
        (r) =>
            r.source === other.id && r.project === other.projectKey && r.status === "active" && incoming.includes(r.id)
    );
    return [
        caption("CROSS-PROJECT LINKS"),
        pager(c, w, pairs.length, 1),
        paragraph(
            here.name + " · " + label + " · " + c.tree.by[other.projectKey].name + " / " + other.name,
            14,
            mist,
            w
        ),
        !active &&
            paragraph(
                "Inactive. Set both projects to Linked and include both chats to activate these permissions.",
                13,
                gold,
                w
            ),
        ...(!node.native
            ? [
                  paragraph(
                      "Receives: " +
                          levels[context.levels.indexOf(receive)] +
                          " · Sends: " +
                          levels[context.levels.indexOf(send)],
                      13,
                      ink,
                      w
                  ),
                  paragraph("Open AI context on either chat to edit this link.", 14, soft, w),
              ]
            : [
                  text("This chat receives", 14, ink),
                  choices(w, "Receive", levels, context.levels.indexOf(receive), (i) =>
                      change({ receive: context.levels[i] })
                  ),
                  received.length > 0 &&
                      paragraph("Also receives: " + received.map((r) => r.topic).join(", "), 13, palette.decision, w),
                  text("This chat sends", 14, ink),
                  choices(w, "Send", levels, context.levels.indexOf(send), (i) => change({ send: context.levels[i] })),
                  paragraph(
                      "Title includes project name and status. + Note allows the full chat note. None clears decision access in that direction.",
                      13,
                      soft,
                      w
                  ),
                  action(w, "Map reference only", () => change({ send: "none", receive: "none" })),
                  send !== "none" && available.length > 0 && caption("ALSO SEND THESE DECISIONS"),
                  ...(send === "none"
                      ? []
                      : available.flatMap((r) => [
                            paragraph(r.topic + ": " + r.value, 14, palette.decision, w),
                            paragraph(r.reason || "No reason recorded.", 13, soft, w),
                            action(
                                w,
                                sent.includes(r.id) ? "Shared · Stop sharing" : "Share decision and reason",
                                () => c.send("context-decision", { id: other.id, decision: r.id }),
                                sent.includes(r.id) ? gold : ink,
                                "Share decision " + r.id
                            ),
                        ])),
              ]),
    ];
}

function render(c, w) {
    if (c.mode.kind === "context-loading") return caption("LOADING AI CONTEXT…");
    if (c.mode.kind === "context-saving") return caption("SAVING AI CONTEXT…");
    const page = c.mode.page.kind;
    const pending = c.mode.pending.length;
    const alerts = c.frame.overview?.alerts ?? 0;
    const memory = ["decisions", "history", "write"].includes(page);
    const pages = ["settings", "preview", "links", "decisions"];
    const go = (i) => c.send("context-page", { kind: pages[i] });
    return ui.col(
        { w, gap: 10 },
        [
            caption(c.live ? "AI CONTEXT  /  LOCAL" : "AI CONTEXT  /  OFFLINE SAMPLE"),
            page !== "write" && choices(w, "Show", ["Settings", "Preview"], pages.indexOf(page), go),
            page !== "write" &&
                choices(
                    w,
                    "Show",
                    ["Links", pending ? "Decisions · " + pending : "Decisions"],
                    memory ? 1 : page === "links" ? 0 : -1,
                    (i) => go(i + 2)
                ),
            page !== "write" &&
                ui.row({ w, gap: 8 }, [
                    control("Save AI context", () => c.send("context-save"), { w: 106, fill: palette.blue }, [
                        text("Save all", 14, ink),
                    ]),
                    control("Cancel", () => c.send("cancel"), { px: 12 }, [text("Cancel", 14, soft)]),
                ]),
            page !== "write" &&
                memory &&
                paragraph("Changes stay in this draft until you choose Save all.", 13, gold, w),
            !memory &&
                alerts > 0 &&
                paragraph("Decisions to review: " + alerts + ". Check conflicts and review dates.", 13, gold, w),
            c.incomplete && paragraph("Session list incomplete. Refresh before relying on the preview.", 13, gold, w),
            ...(memory
                ? c.memory.render(c, w, choices, action, pager)
                : page === "settings"
                  ? settings(c, w)
                  : page === "links"
                    ? links(c, w)
                    : preview(c, w)),
        ].filter(Boolean)
    );
}

module.exports = { overview, render };
