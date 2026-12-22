const palette = require("./palette");
// Fictional exchanges and references for the offline conversation map.
const sample = require("./sample");

const modules = [
    [
        "slam",
        "Robotics",
        palette.ice,
        "Mapping a building, teaching a quadruped to turn and tracking down noisy sensor readings.",
    ],
    [
        "vision",
        "Design",
        palette.mist,
        "Type choices for a book and small interface decisions that make a reading app easier to use.",
    ],
    [
        "electric",
        "Development",
        palette.gold,
        "Search APIs, offline drafts and the occasional mystery in a timing log.",
    ],
    [
        "motion",
        "Writing",
        palette.pearl,
        "An essay about the city before sunrise and a short story told through letters.",
    ],
    [
        "control",
        "Research",
        palette.amber,
        "Interview questions, field observations and ways to compare what happened across visits.",
    ],
];

// Each session holds a title, summary, reference and one illustrative exchange.
const topics = [
    [
        "mapping",
        "slam",
        "SLAM",
        [
            "Drift in the atrium",
            "Compare both passes through the glass lobby.",
            "atrium.csv",
            "Why does the map show two doors where there’s only one?",
            "Overlay both passes at the doorway. If the frames line up until the turn, check the scan timestamps there.",
        ],
        [
            "Closing a loop",
            "Use a distinctive landmark to reject false matches.",
            "corridor.bag",
            "All the corridors look alike. How can I check a loop closure?",
            "Look for the stairwell in the scans before and after the proposed match. Its position should agree on both passes.",
        ],
    ],
    [
        "gait",
        "slam",
        "Locomotion",
        [
            "A late footfall",
            "Trace a delayed step during left turns.",
            "steps.csv",
            "The rear foot lands late on every left turn. What should I plot?",
            "Plot expected and recorded contact times for each leg. Highlight the first step after each turn begins.",
        ],
        [
            "Walking on gravel",
            "Compare two stride lengths on the same path.",
            "trail.md",
            "How can I tell if shorter steps help on gravel?",
            "Walk the same stretch at the same speed with each stride length. Count slips per meter across several passes.",
        ],
    ],
    [
        "circuits",
        "slam",
        "Electronics",
        [
            "Noisy encoder readings",
            "Check whether noise follows a motor or a cable.",
            "encoder.csv",
            "How do I narrow down the spikes in this encoder trace?",
            "Compare the spike times with motor commands. Then repeat the recording with the signal cable routed away from the motor leads.",
        ],
        [
            "Label the harness",
            "Make a wiring diagram readable at the bench.",
            "harness.svg",
            "How should I label two identical sensor cables?",
            "Give each cable a short ID at both ends. Put that same ID next to its connector in the drawing.",
        ],
    ],
    [
        "type",
        "vision",
        "Typography",
        [
            "Typeset the letters",
            "Distinguish two narrators without changing typefaces.",
            "letters.md",
            "Can the two correspondents feel different on the page?",
            "Keep the body type consistent. Give Ada a formal address block and let Leon open with just the date in the margin.",
        ],
        [
            "A calmer reading view",
            "Set a comfortable line length for long essays.",
            "reader.css",
            "My paragraphs look endless on a wide screen. Where should I start?",
            "Try a maximum width of 65ch and a line height of 1.55. Check the longest paragraph at a few font sizes.",
        ],
    ],
    [
        "icons",
        "vision",
        "Icons",
        [
            "Save or archive?",
            "Separate two actions readers often confuse.",
            "icons.md",
            "People keep hitting Archive when they mean Save. Any ideas?",
            "Use a bookmark for Save and a box with a lid for Archive. Keep both labels visible while you try the new icons.",
        ],
        [
            "Small toolbar icons",
            "Simplify a detailed symbol for a compact toolbar.",
            "toolbar.svg",
            "Why does my compass look muddy at 16 pixels?",
            "Remove the minor ticks and widen the gap around the needle. Compare the silhouettes at actual size.",
        ],
    ],
    [
        "navigation",
        "vision",
        "Navigation",
        [
            "No search results",
            "Help readers recover from a narrow search.",
            "search.json",
            "What should readers see when a search returns no books?",
            "Keep their query and show the active filters. Offer a single Clear filters button so they can broaden the search.",
        ],
        [
            "Back to the shelf",
            "Keep the reader’s place in a large collection.",
            "shelf.md",
            "How do we avoid jumping back to the first book after closing a preview?",
            "Remember the book ID and its offset from the top. Restore that row and keyboard focus when the preview closes.",
        ],
    ],
    [
        "api",
        "electric",
        "APIs",
        [
            "Empty results in JSON",
            "Define the response for a successful empty search.",
            "search.json",
            "Should a search with no matches return a 404?",
            "Return 200 with an empty items array and a total of zero. The collection still exists and the search succeeded.",
        ],
        [
            "A stable next page",
            "Resolve ties when several notes share a timestamp.",
            "listNotes()",
            "Why do some notes show up twice when I load the next page?",
            "Order by creation time and ID together. Include both values in the cursor so equal timestamps have a predictable order.",
        ],
    ],
    [
        "storage",
        "electric",
        "Storage",
        [
            "Keep offline drafts",
            "Restore an unfinished note after a restart.",
            "drafts.sql",
            "How can I close a draft offline and pick it up tomorrow?",
            "Save the text and cursor position under the draft ID. On reopen, compare its revision with the last synced copy.",
        ],
        [
            "Rename a folder",
            "Keep bookmarks intact when a folder moves.",
            "folders.sql",
            "Renaming a folder broke my bookmarks. What needs to change?",
            "Store the folder ID in each bookmark. Resolve its current name and path when you draw the folder list.",
        ],
    ],
    [
        "debug",
        "electric",
        "Debugging",
        [
            "Trace a timing gap",
            "Separate delayed sensor events from delayed logging.",
            "steps.csv",
            "The event log pauses every few seconds. Is the sensor stalling?",
            "Compare device timestamps with arrival times. Evenly spaced readings arriving in bursts point to buffering along the way.",
        ],
        [
            "Stale search results",
            "Reproduce a race between two requests.",
            "search.ts",
            "Why does the list sometimes show results for my previous query?",
            "Delay the first request until the second finishes. If the old list returns, discard responses whose query ID is no longer current.",
        ],
    ],
    [
        "essays",
        "motion",
        "Essays",
        [
            "Before the city wakes",
            "Open a personal essay with a sound from the street.",
            "dawn.md",
            "Can you give me a first line using the bakery detail?",
            "At five each morning, the first sound on our block is a key turning in the bakery door.",
        ],
        [
            "Cut the conclusion",
            "Bring the ending back to the morning walk.",
            "morning.md",
            "My ending spells out the point. What could I leave the reader with?",
            "Return to the bakery on the walk home. This time the door is propped open with a sack of flour.",
        ],
    ],
    [
        "fiction",
        "motion",
        "Fiction",
        [
            "Two voices by post",
            "Give each letter writer a distinct habit.",
            "letters.md",
            "Ada and Leon sound too similar. How can I tell them apart?",
            "Let Ada name the exact time and place of every meeting. Have Leon describe who was there and forget the date.",
        ],
        [
            "The missing envelope",
            "Plant an early clue for the final scene.",
            "outline.md",
            "Where can I hint that one of the letters never arrived?",
            "Have Ada thank Leon for the photograph in chapter two. Three chapters later he asks if she ever saw it.",
        ],
    ],
    [
        "interviews",
        "control",
        "Interviews",
        [
            "Test a bookmark icon",
            "Find out how readers interpret a toolbar symbol.",
            "icons.md",
            "How can I ask about this icon without giving away what it does?",
            "Ask what they expect to happen if they press it. Then ask where they would look for that book tomorrow.",
        ],
        [
            "Follow a real example",
            "Turn an abstract question into a specific memory.",
            "questions.md",
            "People give short answers when I ask about reading habits. Any better opener?",
            "Try asking about the last article they saved. Where did they find it, and what happened when they wanted to read it again?",
        ],
    ],
    [
        "field",
        "control",
        "Field notes",
        [
            "Repeat the lobby run",
            "Record enough detail to compare indoor mapping trials.",
            "atrium.csv",
            "What should I write down before we repeat the atrium route?",
            "Mark the starting pose, direction of travel and turn times. Note any crowds or temporary signs near the glass doors.",
        ],
        [
            "A dawn sound diary",
            "Organize observations from three early walks.",
            "dawn.md",
            "How should I compare the street sounds from three mornings?",
            "Group the notes by street corner and time. Mark recurring sounds like the bakery key separately from one-off events.",
        ],
    ],
];

function project() {
    return sample.project(
        {
            name: "Conversations",
            summary:
                "Sample AI conversations grouped by subject. Follow a shared note or file to see where an idea came up again.",
        },
        modules,
        topics
    );
}

// Both conversations in a pair refer to the same example file. No lineage is implied.
const links = [
    ["mapping-0", "field-0", "The map comparison uses the turn times recorded on the atrium walk."],
    ["gait-0", "debug-0", "The step log contains both footfall times and the times the logger received them."],
    ["type-0", "fiction-0", "The page layout and the dialogue use the same letters between Ada and Leon."],
    ["icons-0", "interviews-0", "The interview notes describe how readers confused Save with Archive."],
    ["navigation-0", "api-0", "The empty search screen uses the sample response with zero matches."],
    ["essays-0", "field-1", "The essay opens with the sound of the bakery key from the dawn walks."],
].map(([from, to, evidence]) => ({ from, to, evidence, source: "Sample conversations" }));

module.exports = { project, links };
