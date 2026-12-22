const ui = require("@opencode/ui");
const decisions = require("./decisions");
const palette = require("./palette");
const { text, paragraph, caption, control, divider, space } = require("./controls");

async function pending(App, live) {
    const folder = live ? "proposals" : "sample-proposals";
    const items = await App.ListDataDirAsync(folder);
    const files = (items ?? []).filter((entry) => /^[a-f0-9]{64}\.json$/.test(entry.name)).slice(0, 128);
    const rows = await Promise.all(
        files.map(async (entry) => {
            const file = folder + "/" + entry.name;
            const raw = await App.ReadDataFileAsync(file);
            if (!raw) return;
            const item = decisions.proposal(JSON.parse(raw));
            if (item) return { ...item, file };
        })
    );
    return rows.filter(Boolean).sort((a, b) => b.created - a.created);
}

function relevant(item, node, tree) {
    return node.native
        ? item.source === node.id && item.project === node.projectKey
        : item.project === node.id && tree.by[item.source]?.projectKey === node.id;
}

function create(ctx, refresh, warn, dispatch) {
    const System = ctx.GetService("System");
    const I18n = ctx.GetService("I18n");
    const editors = {};
    for (const field of Object.keys(decisions.limits)) {
        editors[field] = ctx.CreateEditor("");
        editors[field].Changed.Connect(refresh);
        editors[field].KeyPressed.Connect((key) => {
            if (key === "Escape") dispatch("context-page", { kind: "decisions" });
        });
    }

    function blur() {
        for (const editor of Object.values(editors)) editor.Blur();
    }

    // All changes, including dismissal and approval, stay in the inspector
    // draft until its single Save operation has succeeded.
    function step(mode, node, event) {
        const config = mode.config;
        const records = config.decisions;
        const page = mode.page;
        const now = System.Now();
        const old = records.find((r) => r.id === event.id && r.project === mode.project);
        const suggestion = mode.pending.find((item) => item.file === event.file);
        switch (event.kind) {
            case "suggestions":
                if (config.suggestions[mode.project] === false) delete config.suggestions[mode.project];
                else config.suggestions[mode.project] = false;
                return;
            case "dismiss":
                if (!suggestion) return;
                mode.removals.push(suggestion.file);
                mode.pending = mode.pending.filter((item) => item !== suggestion);
                break;
            case "draft": {
                if (!old && !suggestion && !node.native) return;
                const item = old ?? suggestion;
                mode.page = {
                    kind: "write",
                    source: item?.source ?? node.id,
                    suggestion,
                    old,
                    audience: old?.audience ?? "nearby",
                    interval: old?.interval ?? 90,
                };
                for (const key of Object.keys(editors)) editors[key].SetText(item?.[key] ?? "");
                return;
            }
            case "audience":
                if (page.kind === "write") page.audience = event.value;
                return;
            case "interval":
                if (page.kind === "write") page.interval = event.value;
                return;
            case "approve": {
                if (page.kind !== "write") return;
                const fields = decisions.fields({
                    topic: editors.topic.Text(),
                    value: editors.value.Text(),
                    reason: editors.reason.Text(),
                });
                if (!fields) return warn("Enter a topic and value within the character limits.");
                if (
                    records.some(
                        (r) =>
                            r.source === page.source &&
                            r.status === "active" &&
                            r !== page.old &&
                            decisions.key(r.topic) === decisions.key(fields.topic) &&
                            r.value === fields.value
                    )
                )
                    return warn("This chat already has that decision.");
                const id = "d-" + now + "-" + records.length;
                if (page.old) {
                    page.old.status = "superseded";
                    page.old.replacement = id;
                }
                if (page.suggestion) {
                    mode.removals.push(page.suggestion.file);
                    mode.pending = mode.pending.filter((item) => item !== page.suggestion);
                }
                records.push({
                    ...fields,
                    id,
                    source: page.source,
                    project: mode.project,
                    created: page.suggestion?.created ?? now,
                    suggested: !!page.suggestion,
                    reviewed: now,
                    interval: page.interval,
                    status: "active",
                    audience: page.audience,
                    pinned: page.old?.pinned ?? false,
                });
                blur();
                break;
            }
            case "pin":
                if (old) old.pinned = !old.pinned;
                break;
            case "retire":
                if (old) old.status = "retired";
                break;
            case "review":
                if (old) old.reviewed = now;
                break;
            case "forget":
                if (old && old.status !== "active") config.decisions = records.filter((r) => r !== old);
                break;
            default:
                return;
        }
        mode.page = { kind: "decisions" };
    }

    const date = (time) => I18n.Date(time, "monthDayYear");
    const { ink, soft, gold, decision } = palette;

    function form(c, w, choices, action) {
        const page = c.mode.page;
        const send = (event) => c.send("review", event);
        const labels = {
            topic: "Topic · e.g. Distance unit",
            value: "Decision · e.g. metres",
            reason: "Reason (optional)",
        };
        return [
            caption(page.old ? "REPLACE DECISION" : page.suggestion ? "REVIEW AI SUGGESTION" : "NEW DECISION"),
            paragraph("From " + c.tree.by[page.source].name, 13, soft, w),
            ...Object.keys(editors).flatMap((key) => {
                const editor = editors[key];
                const count = editor.Text().length;
                const limit = decisions.limits[key];
                return [
                    ui.row({ w, align: "center" }, [
                        text(labels[key], 13, soft, w - 59),
                        space(),
                        text(count + "/" + limit, 12, count > limit ? gold : soft),
                    ]),
                    ui.field({
                        key: "decision-" + key,
                        label: labels[key],
                        w,
                        h: key === "topic" ? 34 : 60,
                        editor,
                        multiline: key !== "topic",
                        placeholder: key === "topic" ? "Use a consistent topic" : labels[key],
                        keys: ["Escape"],
                    }),
                ];
            }),
            caption("SHARE WITHIN THIS PROJECT"),
            choices(w, "Audience", ["Nearby chats", "Whole project"], Number(page.audience === "project"), (i) =>
                send({ kind: "audience", value: i ? "project" : "nearby" })
            ),
            text("Review after", 13, soft),
            choices(
                w,
                "Review after",
                ["30 days", "90 days", "180 days"],
                decisions.intervals.indexOf(page.interval),
                (i) => send({ kind: "interval", value: decisions.intervals[i] })
            ),
            paragraph(
                "Approval includes the reason and source title. Sharing across projects requires a separate choice in Links.",
                13,
                soft,
                w
            ),
            action(w, page.old ? "Replace in draft" : "Approve in draft", () => send({ kind: "approve" }), gold),
            action(w, "Back to decisions", () => c.send("context-page", { kind: "decisions" })),
        ];
    }

    function render(c, w, choices, action, pager) {
        const mode = c.mode;
        if (mode.page.kind === "write") return form(c, w, choices, action);
        const node = c.selected;
        const config = mode.config;
        const send = (event) => c.send("review", event);
        const own = config.decisions.filter((item) => relevant(item, node, c.tree));
        const history = mode.page.kind === "history";
        const active = c.frame.overview?.records ?? [];
        const archived = own.filter((r) => r.status !== "active");
        const pending = mode.pending;
        const rows = history
            ? archived.map((record) => ({ record }))
            : [...pending.map((record) => ({ record, pending: true })), ...active];
        const offset = mode.page.offset ?? 0;
        const conflicts = active.filter((item) => item.conflict).length;
        const overdue = active.filter((item) => item.overdue).length;
        return [
            !history && node.native && action(w, "Add decision", () => send({ kind: "draft" }), decision),
            !history &&
                !node.native &&
                paragraph("Project review includes all branches. Add a decision from its source chat.", 13, soft, w),
            !history &&
                conflicts > 0 &&
                paragraph(
                    conflicts +
                        " decisions have different values for the same topic. Replace or retire an old value at its source.",
                    13,
                    gold,
                    w
                ),
            !history &&
                overdue > 0 &&
                paragraph(
                    "Overdue: " + overdue + ". Confirm or replace these decisions before relying on them.",
                    13,
                    gold,
                    w
                ),
            !history && !c.frame.overview?.view && node.native && text("Local only · sharing paused", 13, gold, w),
            history || archived.length
                ? action(w, history ? "Back to decisions" : "History · " + archived.length, () =>
                      c.send("context-page", { kind: history ? "decisions" : "history" })
                  )
                : null,
            !history && text(pending.length + " pending · " + active.length + " approved", 13, soft, w),
            pager(c, w, rows.length, 4),
            ...rows.slice(offset, offset + 4).flatMap((item) => {
                const r = item.record;
                const source = c.tree.by[r.source];
                const author = relevant(r, node, c.tree);
                const button = (label, kind, size = w) =>
                    action(
                        size,
                        label,
                        () => send({ kind, file: r.file, id: r.id }),
                        ink,
                        label + " " + (r.file ?? r.id)
                    );
                return [
                    divider(w),
                    text(
                        item.pending
                            ? "AI SUGGESTION · PRIVATE"
                            : history
                              ? r.status.toUpperCase()
                              : (r.pinned ? "PINNED · " : "") +
                                (r.project !== mode.project
                                    ? "LINKED"
                                    : r.audience === "project"
                                      ? "PROJECT"
                                      : "NEARBY"),
                        12,
                        soft,
                        w
                    ),
                    item.conflict && text("Conflicting values", 14, gold),
                    item.overdue && text("Review overdue", 14, gold),
                    paragraph(r.topic + ": " + r.value, 15, decision, w),
                    r.reason && paragraph(r.reason, 13, soft, w),
                    paragraph(
                        source.name + " · " + date(r.created) + (r.suggested ? " · AI suggested" : ""),
                        13,
                        soft,
                        w
                    ),
                    r.replacement &&
                        paragraph(
                            "Replaced by: " +
                                (own.find((item) => item.id === r.replacement)?.value ?? "removed decision"),
                            13,
                            soft,
                            w
                        ),
                    !history &&
                        !item.pending &&
                        text("Review by " + date(r.reviewed + r.interval * decisions.day), 13, soft, w),
                    history && button("Delete from history", "forget"),
                    item.pending &&
                        ui.row({ w, gap: 6 }, [button("Review", "draft", 100), button("Dismiss", "dismiss", 96)]),
                    author &&
                        !history &&
                        !item.pending &&
                        ui.row({ w, gap: 5 }, [
                            button(r.pinned ? "Unpin" : "Pin", "pin", 53),
                            button("Replace", "draft", 76),
                            button("Retire", "retire", 69),
                        ]),
                    author && !history && !item.pending && button("Confirm for " + r.interval + " more days", "review"),
                    !author && paragraph("Manage this decision from its source chat.", 13, soft, w),
                ];
            }),
        ];
    }

    return {
        step,
        render,
        blur,
        version: () =>
            Object.values(editors)
                .map((e) => e.Version())
                .join("-"),
    };
}

module.exports = { create, pending, relevant };
