<div align="center">

# ✦ Constellation

**A map of your AI conversations for OpenCode Desktop**

[Download the plugin](https://github.com/sazzina/opencode-constellation/releases/latest/download/constellation.zip) · [Install](#install) · [Tree view](#tree-view) · [Contribute](CONTRIBUTING.md)

</div>

Ever remember which project a conversation belonged to but forget what you called it? Start with the project, zoom into a cluster, and click any conversation to reopen it in OpenCode.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/clusters.png">
  <img src="docs/clusters.gif" width="100%" alt="Zooming into the Nebula project reveals four conversations about stars, navigation, motion and interface design, each with smaller child conversations.">
</picture>

**Clusters** shows projects as clouds of stars. Projects and conversations with more descendants glow brighter and have more surrounding stars, even when deeper layers are hidden. Use **Layers** to see up to four generations at once. Zoom into a branch to keep exploring. Both demos use [fictional conversations](examples/conversations.json).

## Install

You need [OpenCode Desktop](https://opencode.ai/download) with GUI plugin support. Verified on **2.6.6 for Linux**. The terminal and web interfaces cannot display this map.

1. Quit OpenCode Desktop and [download **constellation.zip**](https://github.com/sazzina/opencode-constellation/releases/latest/download/constellation.zip).
2. Extract the ZIP. Copy the **constellation** folder into `~/.config/opencode/plugins/`. Create the folders if needed. If you use `OPENCODE_CONFIG_DIR`, put it in that directory’s `plugins` folder instead.
3. Reopen OpenCode Desktop, review the [two permissions](#permissions-and-privacy), then choose **Enable**.
4. Click the **Constellation** title bar button or press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>M</kbd>.

The final path should end in `plugins/constellation/plugin.toml`. The desktop loads the map and the local OpenCode V2 server loads `server.js` from the same folder. No build, package manager, or config edit is required. AI context starts off.

<details>
<summary><b>Install from a terminal instead</b></summary>

Quit OpenCode Desktop first. These commands install a fresh copy and leave existing plugin files alone.

**Linux or macOS** with curl and unzip

```sh
(
  set -eu
  plugins="${OPENCODE_CONFIG_DIR:-$HOME/.config/opencode}/plugins"
  mkdir -p "$plugins"
  if [ -e "$plugins/constellation" ]; then
    echo "Constellation is already installed. See the update instructions."
    exit 1
  fi
  archive="$(mktemp)"
  trap 'rm -f "$archive"' EXIT
  curl -fsSL https://github.com/sazzina/opencode-constellation/releases/latest/download/constellation.zip -o "$archive"
  unzip -nq "$archive" -d "$plugins"
)
```

**Windows PowerShell**

```powershell
$config = if ($env:OPENCODE_CONFIG_DIR) { $env:OPENCODE_CONFIG_DIR } else { Join-Path $HOME '.config/opencode' }
$plugins = Join-Path $config 'plugins'
if (Test-Path (Join-Path $plugins 'constellation')) { throw 'Constellation is already installed. See the update instructions.' }
$archive = Join-Path ([IO.Path]::GetTempPath()) ("constellation-" + [guid]::NewGuid() + ".zip")
try {
    Invoke-WebRequest -Uri 'https://github.com/sazzina/opencode-constellation/releases/latest/download/constellation.zip' -OutFile $archive
    Expand-Archive -LiteralPath $archive -DestinationPath $plugins
} finally {
    Remove-Item -LiteralPath $archive -ErrorAction SilentlyContinue
}
```

Restart the desktop, approve the plugin and open **Constellation**. The [release page](https://github.com/sazzina/opencode-constellation/releases/latest) includes a SHA-256 checksum.

</details>

## Tree view

Switch to **Tree** to trace a conversation back to the question that started it. The **Detail** slider draws in each generation. Choose **Vertical** or **Horizontal** to fit the shape of your project.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/tree.png">
  <img src="docs/tree.gif" width="100%" alt="The Nebula conversation tree folds back to four branches, then traces the paths down to individual conversations as the detail slider rises.">
</picture>

## Working with conversations

The floating **Constellation** minimap marks your current conversation in gold. Click a nearby dot to switch sessions, or click the blue diamond or anywhere on the **Parent** row to go back one level. Scroll over the minimap to zoom from 55% to 150%. Zoom out to see up to three generations of ancestors.

Drag the card to move it. Click empty space on it to open the full map. The switch beside the Constellation title bar button hides or shows the card. OpenCode remembers the card’s position and visibility.

| What you want to do | How |
| --- | --- |
| Return to a chat | Click its star, node, label, or search result. |
| Tidy the map | Click **Auto-arrange** beside the zoom controls. It fits the current cluster level or tree, including collapsed branches when reopened. Pinned positions, parent links and the other view’s layout stay intact. |
| Find a recent chat | Open the recent sessions menu in the full map’s top bar. |
| See where it came from | Shift-click or right-click a conversation to inspect its project, parent and children. |
| Follow one branch | Choose **Focus** in the inspector. Use the back arrow or **Esc** to step out. |
| Work on a subtask | Inspect a writable session, choose **New child**, then **Create and open**. |
| Nest a chat | Drag the circle on the left of its tag onto a conversation in any branch of the same project. The tag stays put while you drag. Release when the parent lights up gold. |
| Reach a hidden branch | Click the circle or choose **Set parent on map** in the inspector. Search by conversation, branch or project. |
| Connect across projects | Drag the circle onto a chat in another project. Dropping onto a project with several chats lets you choose one. **Clusters** shows a faint strand of mist between the chats. **Tree** shows a dashed blue line. Both keep their parents. |
| Follow or remove a connection | Inspect either chat. Under **Connections**, click the other chat to open it or choose **Remove connection**. |
| Remove a map link | Drag the circle onto its project or the **Return to project** area at the top. The inspector offers **Remove map link**. |
| Reorder siblings | In either **Tree** orientation, drop the tag on a line between siblings. Both views use the saved order. |
| Move a conversation | Drag the tag itself. It follows the pointer and keeps its parent and connections. Clusters and Tree save positions separately. |
| Cancel or undo | Release the circle over empty space or press **Esc** while dragging. **Undo drop** reverses the last move, reorder, link or removal. |
| Find recent activity | Choose **Refresh sessions** to reload unarchived conversations from the active server. |

A **child** starts with fresh context. OpenCode can report its result back to the parent. A **fork** starts from a copy and runs independently. Both stay under their original parents. A **map link** never changes server lineage, shares history, sends a message or triggers a reply. If AI context is enabled, the next model request uses the saved relationships. Invalid drops show a red warning. Unpin a conversation before moving it. **Auto-arrange** preserves links and sibling order.

## AI context

Right-click a project or conversation and choose **AI context**. Pick a sharing level for the whole project, then choose **Save all**. Under **Settings → Default for new projects**, choose Off or Project once. Changing this setting preserves the modes of projects already on the map. Unlisted projects inherit the default, and new chats inherit their project’s mode.

- **Off** (default): keep notes local and omit the map from model requests.
- **Project**: share the project and current chat, their notes, and nearby chat titles, run status and notes. The AI sees ancestors, direct children and siblings with a common conversation parent. Independent roots stay separate.
- **Linked**: also share directly connected chats in the directions you enable when both projects choose Linked. A connection gives no access to the other project’s remaining tree or project note.

Use a **project note** for the overall goal. Use a **chat note** for a decision or finding, such as “All joint angles use radians.” Each holds up to 600 characters. Clear a note and save to remove it. **Hide this chat from AI context** excludes it in both directions and stops the ancestor path there.

**Preview** shows what the chat receives automatically, what is available on request, and which chats can read the full note. On the map, gold marks the selected chat, green marks nearby chats, blue marks linked sources, purple marks decision sources and gray marks excluded chats. Refresh sessions if the index is incomplete.

**Links** lets you choose a direction for each connection. New connections start as map references. Enable **Receive** only for a dependency, **Send** only to provide information, or both for collaboration. **Title** includes the project name and run status. **+ Note** also permits the full chat note. **None** clears decision access in that direction. Existing 0.2 links between Linked projects keep their previous two-way access. Switching to Project pauses cross-project sharing; returning to Linked restores saved permissions. Removing and recreating a link starts fresh.

### Shared decisions

During an enabled conversation the AI can use `constellation_propose` to suggest a decision for review. This can add a tool step. Its arguments can appear in the source chat. Proposals stay in a local inbox until you act. The plugin never scans old chats for decisions, sends prompts to related chats or automatically approves a suggestion. Turn suggestions off per project under **Settings**. The inbox holds up to 128 pending suggestions.

1. Open **Decisions** from a project or chat. Review a suggestion or choose **Add decision** in the source chat.
2. Enter a consistent topic (for example, “Distance unit”), a value (“metres”) and an optional reason. Choose nearby chats or the whole project and a review interval of 30, 90 or 180 days.
3. Choose **Approve in draft → Save all**. Changes across tabs remain drafts until saved. The source title and reason are shareable.
4. To share a specific decision outside the project, open **Links** on its source chat, set **Send** to at least Title and select that decision. Replacements need a new selection.

Pin important decisions or confirm, replace or retire them. Different values under the same topic trigger a possible conflict. Topic comparison ignores case and repeated spaces. Free-form notes and messages are outside this check. The project inspector compares all branches; the AI sees only decisions available to its chat. Overdue or conflicting values are withheld from automatic context and flagged in detail lookups.

The server uses the requesting chat even with the map closed. It includes up to three entries per group and short note excerpts. The AI can call `constellation_context` for full allowed notes, decisions and more entries, eight at a time. The lookup stores a receipt and supplies the details to the next model request only.

AI context works with the local OpenCode V2 server and the stable Desktop profile on the same machine. A GUI-only preview does not load the server hook. Sample settings are isolated. The selected model provider receives shared data, including in other clients of that server. Turning sharing off stops future injection; it cannot retract prior requests or remove information already quoted in replies.

## Permissions and privacy

| Permission | Why Constellation requests it |
| --- | --- |
| `shaders` | Draws the star field, particles and moving light on the tree branches. |
| `server-write` | Creates a child when you confirm and sends a child prompt when you press **Send**. Running a prompt can use your model allowance. |

Opening the map reads project and session metadata from your active OpenCode server, which may be remote. Opening a conversation lets OpenCode load the transcript. Constellation has no analytics or separate backend.

Layout files stay in the desktop’s plugin data directory. They can include server and session identifiers, working directory paths, pins and local links. The server plugin reads the local `native-v3.json` layout and `context-v1.json` sharing choices, notes and decisions. It writes pending suggestions in `proposals/`. Child drafts stay in window memory. Avoid posting screenshots of private projects in public issues.

## Updates and troubleshooting

- **Update** by quitting OpenCode and replacing the installed `constellation` folder with the latest one. Review any new approval prompt.
- **Disable** AI context by saving **Off** in each enabled project. The desktop extension switch controls the GUI. To uninstall both parts, quit OpenCode and remove only the installed `constellation` folder. Conversations remain on the server.
- **Missing button?** Check that `plugin.toml` sits directly inside the plugin folder, restart the desktop and look for **Toggle Constellation** in the command palette.
- **Missing sessions?** Check the selected server and use **Refresh sessions**. A failed refresh may show only the sessions already known to the desktop. Saving a partial map or switching servers can drop local pins and links for absent sessions.
- **Prefer less movement?** Stars orbit in every visible cluster. Pause them all with the map controls. The plugin also respects reduced motion.

## Contribute

Try the [offline demo](CONTRIBUTING.md#run-the-demo), share a [bug or idea](https://github.com/sazzina/opencode-constellation/issues/new/choose), or send a pull request. Help with large projects, keyboard navigation, and installation on macOS or Windows is especially welcome.

## License

Constellation is an independent, source-available project under [MITNC-1.0 (MIT + NO CLAUDE)](LICENSE). Its exclusion covers Anthropic and the other parties defined in the license. See [third-party notices](constellation/NOTICE.txt) for the upstream MIT terms and the separate SIL Open Font Licenses for the bundled outlines.
