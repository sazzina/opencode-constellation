const retro = require("./retro");

// One ambient tick per visible window. After the last character, only
// the pulses need new geometry. An idle cluster map has no label timer.
function create(ctx, refresh) {
    const clock = ctx.GetService("System");
    const labels = retro.captions(ctx.GetService("Images"));
    const origin = clock.Now();
    let phase = { kind: "idle" };
    let last = new Map();
    let scene;

    function stop() {
        if (phase.kind === "playing") task.cancel(phase.handle);
        phase = { kind: "idle" };
    }

    function step(kind, frame) {
        if (kind === "hide") {
            stop();
            phase = { kind: "hidden" };
            return;
        }
        if (kind === "show") return stop();
        if (phase.kind === "hidden") return;
        if (kind === "rest") return stop();
        const update = () => frame.glow?.(clock.Now() - origin);
        update();
        const tick = frame.typing || frame.transmitting ? refresh : update;
        if (phase.kind === "playing") {
            phase.tick = tick;
            return;
        }
        const run = { kind: "playing", tick };
        phase = run;
        run.handle = task.defer(async () => {
            while (phase === run) {
                await task.wait(1 / 30);
                if (phase === run) run.tick();
            }
        });
    }

    function begin(frame, key) {
        if (key !== scene) last.clear();
        scene = key;
        const seen = new Map();
        const now = clock.Now();
        frame.write = (id, title, options) => {
            const previous = last.get(id);
            const start = previous?.title === title ? previous.start : now + (seen.size % 5) * 19;
            const count = options.cursor === false;
            const duration = count ? 220 : Math.max(220, Math.min(720, Array.from(title).length * 40));
            const elapsed = now - start - (count ? 155 : 0);
            const progress = frame.motion ? Math.max(0, Math.min(1, elapsed / duration)) : 1;
            if (progress < 1) frame.typing = true;
            seen.set(id, { title, start });
            return retro.text(title, {
                ...options,
                progress,
                cache: frame.gravity || frame.forest ? labels : undefined,
            });
        };
        return () => {
            labels.sweep();
            last = seen;
            delete frame.write;
            step(frame.motion && (frame.typing || frame.transmitting || frame.glow) ? "play" : "rest", frame);
        };
    }

    function close() {
        step("rest");
        labels.sweep();
        last.clear();
    }
    return { begin, step, close };
}

module.exports = { create };
