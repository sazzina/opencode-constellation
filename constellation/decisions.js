// Only reviewed records in the settings file are eligible for a model request.
// A proposal is stored separately; its author cannot choose its audience.
const limits = { topic: 64, value: 200, reason: 240 };
const day = 86400000;
const intervals = [30, 90, 180];

function fields(input) {
    const result = {};
    for (const [key, limit] of Object.entries(limits)) {
        const text = input?.[key] ?? "";
        if (typeof text !== "string" || text.length > limit || (!text.trim() && key !== "reason")) return;
        result[key] = text.trim();
    }
    return result;
}

function proposal(input) {
    const content = fields(input);
    if (!content || !Number.isFinite(input.created)) return;
    if (typeof input.source !== "string" || !input.source.startsWith("session:")) return;
    if (typeof input.project !== "string" || !input.project.startsWith("project:")) return;
    return { ...content, source: input.source, project: input.project, created: input.created };
}

function restore(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    const records = [];
    for (const item of items) {
        const draft = proposal(item);
        if (!draft || typeof item.id !== "string" || !item.id || seen.has(item.id)) continue;
        if (!["active", "retired", "superseded"].includes(item.status)) continue;
        if (!["nearby", "project"].includes(item.audience) || !Number.isFinite(item.reviewed)) continue;
        seen.add(item.id);
        records.push({
            ...draft,
            id: item.id,
            status: item.status,
            audience: item.audience,
            suggested: item.suggested === true,
            reviewed: item.reviewed,
            interval: intervals.includes(item.interval) ? item.interval : 90,
            pinned: item.pinned === true,
            replacement: typeof item.replacement === "string" ? item.replacement : undefined,
        });
    }
    return records;
}

function key(text) {
    return text.trim().replace(/\s+/g, " ").toLowerCase();
}

// Compare decisions only after restricting the audience. Even a conflict
// count could otherwise reveal the existence of a hidden or unrelated chat.
function assess(records, now) {
    const values = new Map();
    for (const record of records) {
        const topic = key(record.topic);
        if (!values.has(topic)) values.set(topic, new Set());
        values.get(topic).add(record.value.trim().replace(/\s+/g, " "));
    }
    return records
        .map((record) => ({
            record,
            conflict: values.get(key(record.topic)).size > 1,
            overdue: now >= record.reviewed + record.interval * day,
        }))
        .sort(
            (a, b) =>
                Number(b.record.pinned) - Number(a.record.pinned) ||
                Number(b.conflict) - Number(a.conflict) ||
                Number(b.overdue) - Number(a.overdue) ||
                b.record.reviewed - a.record.reviewed
        );
}

function describe(item, title, detail) {
    const r = item.record;
    return {
        topic: r.topic,
        source: title,
        value: detail || !(item.overdue || item.conflict) ? r.value : undefined,
        conflict: item.conflict || undefined,
        reviewDue: item.overdue || undefined,
        reason: detail && r.reason ? r.reason : undefined,
        reviewed: detail ? r.reviewed : undefined,
    };
}

module.exports = { limits, day, intervals, fields, proposal, restore, assess, describe, key };
