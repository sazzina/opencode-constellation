<div align="center">

# ✦ Constellation

**A visual knowledge graph for OpenCode Desktop conversations**

[Download 0.6.0](https://github.com/sazzina/opencode-constellation/releases/download/v0.6.0/constellation.zip) · [Install](#install) · [Tree view](#tree-view) · [AI context](#ai-context) · [Shared decisions](#shared-decisions) · [Contribute](CONTRIBUTING.md)

</div>

Find a conversation by project, follow a branch back to its parent, or connect related work across projects. Click any conversation to reopen it in OpenCode.

In **0.6.0**, you can also give related chats a shared answer to questions like “Which distance unit did we agree on?” Preview who can read a note, approve a decision and see when another branch disagrees. **AI context starts off.** Constellation never copies transcripts between chats or starts a reply when you connect them.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/clusters.png">
  <img src="docs/clusters.gif" width="100%" alt="Zooming into the Nebula project reveals four conversations about stars, navigation, motion and interface design, each with smaller child conversations.">
</picture>

**Clusters** shows projects as clouds of stars. Projects and conversations with more descendants glow brighter and have more surrounding stars, even when deeper layers are hidden. Use **Layers** to see up to four generations at once. Zoom into a branch to keep exploring. Both demos use [fictional conversations](examples/conversations.json).

## Install

You need [OpenCode Desktop](https://opencode.ai/download) with GUI plugin support. Verified on **2.6.6 for Linux**. The terminal and web interfaces cannot display this map.

1. Quit OpenCode Desktop and download [**constellation.zip**](https://github.com/sazzina/opencode-constellation/releases/download/v0.6.0/constellation.zip). If you already have Constellation, [back up your installation and data first](#updates-and-troubleshooting).
2. Extract the **`constellation`** folder into `~/.config/opencode/plugins/`. Create the folders if needed. If you use `OPENCODE_CONFIG_DIR`, use its `plugins` folder instead.
3. Reopen OpenCode Desktop, review the [two permissions](#permissions-and-privacy), then choose **Enable**.
4. Click the **Constellation** title bar button or press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>M</kbd>.

Check `plugins/constellation/plugin.toml` for `version = "0.6.0"`. Desktop loads the map and the local OpenCode V2 server loads `server.js` from the same folder. No build, package manager or config edit is required.

The [0.6.0 release](https://github.com/sazzina/opencode-constellation/releases/tag/v0.6.0) includes [SHA256SUMS](https://github.com/sazzina/opencode-constellation/releases/download/v0.6.0/SHA256SUMS) for `constellation.zip`. To try the [development source ZIP](https://github.com/sazzina/opencode-constellation/archive/refs/heads/main.zip), copy only `opencode-constellation-main/constellation/` into your plugins folder.

<details>
<summary><b>Install 0.6.0 from a terminal</b></summary>

Quit OpenCode Desktop first. These commands verify the ZIP checksum and install a fresh copy. They stop if Constellation is already installed.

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
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  release=https://github.com/sazzina/opencode-constellation/releases/download/v0.6.0
  curl -fsSL "$release/constellation.zip" -o "$tmp/constellation.zip"
  curl -fsSL "$release/SHA256SUMS" -o "$tmp/SHA256SUMS"
  if command -v sha256sum >/dev/null; then
    (cd "$tmp" && sha256sum -c SHA256SUMS)
  else
    (cd "$tmp" && shasum -a 256 -c SHA256SUMS)
  fi
  unzip -q "$tmp/constellation.zip" -d "$tmp"
  mv "$tmp/constellation" "$plugins/"
)
```

**Windows PowerShell**

```powershell
$config = if ($env:OPENCODE_CONFIG_DIR) { $env:OPENCODE_CONFIG_DIR } else { Join-Path $HOME '.config/opencode' }
$plugins = Join-Path $config 'plugins'
if (Test-Path (Join-Path $plugins 'constellation')) { throw 'Constellation is already installed. See the update instructions.' }
$tmp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ("constellation-" + [guid]::NewGuid()))
try {
    $release = 'https://github.com/sazzina/opencode-constellation/releases/download/v0.6.0'
    $archive = Join-Path $tmp.FullName 'constellation.zip'
    $sums = Join-Path $tmp.FullName 'SHA256SUMS'
    Invoke-WebRequest -Uri "$release/constellation.zip" -OutFile $archive -ErrorAction Stop
    Invoke-WebRequest -Uri "$release/SHA256SUMS" -OutFile $sums -ErrorAction Stop
    $expected = ((Get-Content -LiteralPath $sums -Raw) -split '\s+')[0]
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) { throw 'Checksum mismatch.' }
    Expand-Archive -LiteralPath $archive -DestinationPath $tmp.FullName -ErrorAction Stop
    New-Item -ItemType Directory -Force -Path $plugins | Out-Null
    Move-Item -LiteralPath (Join-Path $tmp.FullName 'constellation') -Destination $plugins -ErrorAction Stop
} finally {
    Remove-Item -LiteralPath $tmp.FullName -Recurse -Force
}
```

Reopen Desktop, approve the plugin and open **Constellation**.

</details>

## Tree view

Switch to **Tree** to trace a conversation back to the question that started it. The **Detail** slider draws in each generation. Choose **Vertical** or **Horizontal** to fit the shape of your project.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/tree.png">
  <img src="docs/tree.gif" width="100%" alt="The Nebula conversation tree folds back to four branches, then traces the paths down to individual conversations as the detail slider rises.">
</picture>

## Working with conversations

Click the floating **Constellation** minimap’s title, its gold dot or empty space to open the full map. A gold **You are here** label marks the conversation you came from in both **Clusters** and **Tree**. The map reveals it if it was offscreen or inside a collapsed branch. Inspecting another conversation leaves the marker on your original chat.

Click a nearby dot to switch sessions, or click the blue diamond or the **Parent** row to go back one level. Scroll over the minimap to zoom from 55% to 150%. Zoom out to see up to three generations of ancestors. Drag the card to move it. The switch beside the Constellation title bar button hides or shows the card. OpenCode remembers its position and visibility.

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

Right-click a local project or conversation and choose **AI context**. Changes across **Settings**, **Preview**, **Links** and **Decisions** stay in a draft until you choose **Save all**. **Cancel** discards the draft.

### Settings and preview

| Project mode | What the model can use |
| --- | --- |
| **Off** (default) | Nothing from the map. Saved notes and decisions stay local. |
| **Project** | The project and current chat, their notes, nearby chat titles, run status and notes, plus approved decisions for this chat. |
| **Linked** | Project context plus the information you allow on each direct cross-project connection. Both projects must choose **Linked**. |

Nearby chats are ancestors, direct children and siblings with a common conversation parent. Independent root chats can still share a project note and decisions addressed to the whole project. **Hide this chat from AI context** excludes the chat in both directions and stops the ancestor path there.

In **Settings**, add a project goal or a chat finding (up to 600 characters per note). Clear a note and save to remove it. **Default for new projects** accepts **Off** or **Project**. Existing projects on the map keep their modes. Unlisted projects use the default, and new chats inherit their project’s mode.

Before saving, open **Preview** on a chat. **Receives** separates automatic entries from details the model can look up. **Note readers** lists everyone who can access the full note. Use **Refresh sessions** if the list is incomplete. Map rings mark the selected chat in gold, nearby chats in green, linked sources in blue, decision sources in purple and excluded chats in gray.

### Cross-project links

Drag the blue circle on a chat’s tag to a chat in another project. **New connections are map references only.** Open **AI context → Links** on either chat to set **Receive** and **Send** independently. The project view lists links; edit them from a chat.

| Permission | What crosses the link in that direction |
| --- | --- |
| **None** | Nothing. Choosing this also clears any decisions selected for this direction. |
| **Title** | Chat title, project name and run status. You can select individual decisions separately. |
| **+ Note** | Everything in **Title**, plus access to the full chat note. |

For example, if a viewer depends on a simulation, open **Links** in the viewer chat. Set **Receive** to **+ Note** and **Send** to **None**. The viewer can read the simulation chat’s note. The simulation gets nothing back. Access stops at the connected chat and never includes the other project’s note or branches.

**Upgrading from 0.2.0:** Existing connections between two Linked projects keep two-way note access. Choose **Map reference only** to clear both directions. Switching to **Project** pauses cross-project sharing; returning to **Linked** restores saved permissions. Removing and recreating a connection starts fresh.

### Shared decisions

The AI can suggest a decision during an enabled chat using `constellation_propose`. Suggestions stay in a private local inbox until you review them. The tool can add a step to the current run, and its arguments may appear in the source chat. It never scans old transcripts or approves anything. To stop suggestions for a project, choose **Settings → AI suggestions → Off**.

1. Open **Decisions** on the project or source chat. Choose **Review** to edit a suggestion or **Dismiss** to reject it. To write your own, choose **Add decision** on a chat.
2. Enter a topic such as `Distance unit`, a value such as `metres` and an optional reason. Choose **Nearby chats** or **Whole project** and a review interval of 30, 90 or 180 days.
3. Choose **Approve in draft**, check **Preview**, then **Save all**. Recipients can see the source title and look up the reason.
4. To share just this decision and its reason with a linked viewer, open **Links** on the simulation chat. Set **Send** to **Title**, select **Share decision and reason** for that decision and choose **Save all**. The chat note stays private. Check **Preview → Receives** on the viewer.

### Conflicts and review dates

If two active decisions say `Distance unit: metres` and `Distance unit: feet`, **Decisions** flags both. Topic matching ignores case and extra spaces. The check covers structured decisions only. The project inspector compares all branches; a model request compares only decisions available to that chat.

Conflicting or overdue values are withheld from automatic context. A permitted lookup can still return them with a warning. **Confirm** renews the review interval. **Replace** or **Retire** an outdated decision at its source; the old value stays in **History**. Replacements need a new cross-project selection. **Pin** puts important decisions first.

## Permissions and privacy

| Permission | Why Constellation requests it |
| --- | --- |
| `shaders` | Draws the star field, particles and moving light on the tree branches. |
| `server-write` | Creates a child when you confirm and sends a child prompt when you press **Send**. Running a prompt can use your model allowance. |

Opening the map reads project and session metadata from your active OpenCode server, which may be remote. Opening a conversation lets OpenCode load the transcript. Constellation has no analytics or separate backend.

**AI context requires the local OpenCode V2 server and stable Desktop profile on the same machine.** The server uses the chat making the request, even with the map closed or another client connected. A GUI-only preview does not install the server hook. Offline samples have separate settings.

The selected model provider receives the permitted context. Each request includes up to three entries per group and note excerpts of up to 125 characters. The read-only `constellation_context` tool can retrieve full allowed notes, reasons and additional entries, eight at a time. The chat stores a lookup receipt; the server supplies the details to the next model request only. Turning sharing off stops future sharing. It cannot retract data already sent or quoted in a reply.

Desktop keeps the map (`native-v3.json`), sharing choices, notes and decision history (`context-v1.json`) and up to 128 pending suggestions (`proposals/`) in `plugin-data/constellation/` under its data directory. These files can contain server and session identifiers, paths and private project details. Child drafts stay in window memory. Use [fictional conversations](examples/conversations.json) for public screenshots.

## Updates and troubleshooting

- **Update:** Quit Desktop. Back up the installed `plugins/constellation/` folder and the separate `plugin-data/constellation/` directory outside the plugins folder. Replace only the installed plugin, reopen Desktop and review any approval prompt. Check **Links** for existing sharing permissions.
- **Disable AI context:** Set **Default for new projects** to **Off** and save **Off** for each enabled project. The Desktop extension switch controls only the GUI. To uninstall both parts, quit Desktop and remove the installed `plugins/constellation/` folder. Conversations remain on the server.
- **Missing Preview, Links or Decisions?** Check the installed version in `plugin.toml`, select the local server and open **AI context** on a conversation in **OpenCode sessions**.
- **Missing button?** Check that `plugin.toml` sits directly inside the plugin folder, restart the desktop and look for **Toggle Constellation** in the command palette.
- **Missing sessions?** Check the selected server and use **Refresh sessions**. A failed refresh may show only the sessions already known to the desktop. Saving a partial map or switching servers can drop local pins and links for absent sessions.
- **Prefer less movement?** Stars orbit in every visible cluster. Pause them all with the map controls. The plugin also respects reduced motion.

## Contribute

Try the [offline demo](CONTRIBUTING.md#run-the-demo), share a [bug or idea](https://github.com/sazzina/opencode-constellation/issues/new/choose), or send a pull request. Help with large projects, keyboard navigation, and installation on macOS or Windows is especially welcome.

## License

Constellation is an independent, source-available project under [MITNC-1.0 (MIT + NO CLAUDE)](LICENSE). Its exclusion covers Anthropic and the other parties defined in the license. See [third-party notices](constellation/NOTICE.txt) for the upstream MIT terms and the separate SIL Open Font Licenses for the bundled outlines.
