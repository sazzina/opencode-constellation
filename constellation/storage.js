// Fixture runs have no SQLite store. Keep the map in this plugin's private directory.

function create(App, file, restore, warn) {
    let state = { kind: "initial" };

    function step(event, data) {
        if (event === "load" && state.kind === "initial") {
            state = { kind: "reading" };
            return { kind: "read" };
        }
        if (event === "loaded" && state.kind === "reading") {
            state = { kind: "idle" };
            if (data != null) return { kind: "restore", data };
        }
        if (event === "save") {
            if (state.kind === "writing" || state.kind === "queued") {
                state = { kind: "queued", data };
                return;
            }
            // An edit supersedes an unfinished read, even if the write finishes first.
            state = { kind: "writing" };
            return { kind: "write", data };
        }
        if (event === "written") {
            if (state.kind === "queued") {
                const next = state.data;
                state = { kind: "writing" };
                return { kind: "write", data: next };
            }
            state = { kind: "idle" };
        }
    }

    function dispatch(event, data) {
        const effect = step(event, data);
        if (!effect) return;
        if (effect.kind === "restore") return restore(JSON.parse(effect.data));
        task.spawn(async () => {
            if (effect.kind === "read") {
                try {
                    const raw = await App.ReadDataFileAsync(file);
                    dispatch("loaded", raw);
                } catch {
                    dispatch("loaded", null);
                    warn("Could not restore the saved map.");
                }
                return;
            }
            try {
                const result = await App.WriteDataFileAsync(file, effect.data);
                if (!result.ok) warn("Could not save the map.");
            } catch {
                warn("Could not save the map.");
            } finally {
                dispatch("written");
            }
        });
    }

    return {
        load: () => dispatch("load"),
        save(value) {
            try {
                dispatch("save", JSON.stringify(value));
            } catch {
                warn("Could not save the map.");
            }
        },
    };
}

module.exports = { create };
