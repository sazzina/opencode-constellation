const ui = require("@opencode/ui");
const palette = require("./palette");
const chamfer = require("./chamfer");
const retro = require("./retro");
const { control } = require("./controls");

function button(label, width, press, accent) {
    const color = !press ? palette.muted : accent ? palette.gold : palette.ink;
    return control(
        label,
        press,
        {
            w: width,
            h: 34,
            disabled: !press,
            focusable: !!press,
            fill: palette.panel,
            border: accent && press ? palette.gold : palette.border,
        },
        [retro.text(label, { size: 15, color })]
    );
}

// The native subagent timeline has a status bar but no prompt field.
// Only an explicit visit from Constellation enables one for this child.
function register(ctx, mapOpen, nodes) {
    const Sessions = ctx.GetService("Sessions");
    const Server = ctx.GetService("Server");
    const Tabs = ctx.GetService("Tabs");
    const System = ctx.GetService("System");
    const editor = ctx.CreateEditor("");
    const signal = ctx.CreateSignal();
    const drafts = new Map();
    let active = { kind: "closed" };

    function refresh() {
        if (mapOpen()) editor.Blur();
        signal.Fire();
    }

    function routed(draft) {
        if (draft !== active || draft.kind === "closed" || mapOpen() || !Server.IsLive() || !Server.CanWrite())
            return false;
        const current = Sessions.Routed();
        const target = draft.target;
        return (
            current?.id === target.id && current.serverId === target.serverId && current.parentId === target.parentId
        );
    }

    function step(event) {
        if (event.kind === "open") {
            const next = event.node;
            if (active.kind !== "closed" && active.key === next?.id) return;
            editor.Blur();
            if (active.kind !== "closed") {
                active.text = editor.Text();
                if (active.text && active.text.length <= 32768) drafts.set(active.key, active);
                if (drafts.size > 8) drafts.delete(drafts.keys().next().value);
            }
            active = !next?.native?.parentId
                ? { kind: "closed" }
                : (drafts.get(next.id) ?? { kind: "editing", key: next.id, target: next.native, text: "" });
            drafts.delete(active.key);
            editor.SetText(active.text || "");
            return;
        }
        const draft = event.draft;
        if (event.kind === "send") {
            if (draft.kind === "sending" || !routed(draft)) return;
            const text = editor.Text();
            if (!text.trim()) return;
            // A retry with unchanged text reuses the inbox ID, even if the
            // previous request succeeded but its response was lost.
            const id =
                draft.kind === "failed" && draft.request.text === text ? draft.request.id : "msg_" + System.RandomId();
            draft.kind = "sending";
            draft.request = { text, id };
            return draft.request;
        }
        if (event.kind === "result" && draft.request === event.request) {
            if (!event.ok) {
                draft.kind = "failed";
                return;
            }
            draft.kind = "editing";
            delete draft.request;
            if (draft === active) {
                if (editor.Text() === event.request.text) editor.SetText("");
            } else if (drafts.get(draft.key) === draft && draft.text === event.request.text) drafts.delete(draft.key);
        }
    }

    function opened(node) {
        step({ kind: "open", node });
        refresh();
    }

    function send(draft) {
        const request = step({ kind: "send", draft });
        if (!request) return;
        refresh();
        const target = draft.target;
        task.spawn(async () => {
            let ok;
            try {
                const path = "/api/session/" + Server.EncodeUri(target.id) + "/prompt";
                const result = await Server.RequestAsync("POST", path, request, { server: target.serverId });
                const queued = result.json?.data;
                ok = result.ok && queued?.id === request.id && queued.sessionID === target.id;
            } catch {
                ok = false;
            }
            step({ kind: "result", draft, request, ok });
            if (active === draft) refresh();
        });
    }

    function parent(draft) {
        if (!routed(draft)) return;
        const { parentId, serverId } = draft.target;
        if (Tabs.Open({ sessionId: parentId, server: serverId }))
            opened(nodes().find((n) => n.native?.serverId === serverId && n.native.id === parentId));
    }

    ctx.AddSlot({
        id: "child-reply",
        at: "window.bottom",
        render(view, props) {
            const version = signal.Version();
            const draft = active;
            if (!props.sessionId || props.sessionId !== draft.target?.id || !routed(draft)) return null;
            const w = Math.max(222, Math.min(790, (props.width || 820) - 28));
            const busy = draft.kind === "sending";
            return view.Memo("child-reply", [version, editor.Version(), w].join("-"), () => {
                const failed = draft.kind === "failed" && draft.request.text === editor.Text();
                const note = failed
                    ? "Send unconfirmed. Retry with the same text."
                    : "Child replies return to the parent.";
                const label = busy ? "Sending" : failed ? "Retry" : "Send";
                const ready = !busy && editor.Text().trim();
                return ui.col({ w: "full", align: "center", fill: palette.space, gap: 7, py: 10 }, [
                    ui.row({ w }, [
                        retro.text(note, { size: 14, color: failed ? palette.amber : palette.soft, maxW: w }),
                    ]),
                    ui.row({ w, align: "center", gap: 8 }, [
                        button("Parent", 74, () => parent(draft)),
                        ui.row({ w: w - 172, h: 34, px: 10, align: "center" }, [
                            chamfer.plate(w - 172, 34, palette.night, palette.border),
                            ui.field({
                                editor,
                                variant: "bare",
                                mono: true,
                                grow: 1,
                                minW: 0,
                                readOnly: busy,
                                label: "Message child conversation",
                                placeholder: "Message this child",
                            }),
                        ]),
                        button(label, 82, ready ? () => send(draft) : undefined, true),
                    ]),
                ]);
            });
        },
    });
    return { opened, refresh };
}

module.exports = { register };
