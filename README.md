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

**Clusters** shows projects as clouds of stars. Use **Layers** to see up to four generations at once. Zoom into a branch to keep exploring. Both demos use [fictional conversations](examples/conversations.json).

## Install

You need [OpenCode Desktop](https://opencode.ai/download) with GUI plugin support. Verified on **2.6.6 for Linux**. The terminal and web interfaces cannot display this map.

1. Quit OpenCode Desktop and [download **constellation.zip**](https://github.com/sazzina/opencode-constellation/releases/latest/download/constellation.zip).
2. Extract the ZIP. Copy the **constellation** folder into `~/.config/opencode/plugins/`. Create the folders if needed. If you use `OPENCODE_CONFIG_DIR`, put it in that directory’s `plugins` folder instead.
3. Reopen OpenCode Desktop, review the [two permissions](#permissions-and-privacy), then choose **Enable**.
4. Click the **Constellation** title bar button or press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>M</kbd>.

The final path should end in `plugins/constellation/plugin.toml`. The desktop loads this folder directly. No build, package manager, or config edit is required.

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
| Organize existing chats | Use **Set parent on map** on an independent conversation in the same project. |
| Find recent activity | Choose **Refresh sessions** to reload unarchived conversations from the active server. |

A **child** starts with fresh context. OpenCode can report its result back to the parent. A **fork** starts from a copy and runs independently. A **map link** only changes the layout. It never shares history or sends a message.

## Permissions and privacy

| Permission | Why Constellation requests it |
| --- | --- |
| `shaders` | Draws the star field, particles and moving light on the tree branches. |
| `server-write` | Creates a child when you confirm and sends a child prompt when you press **Send**. Running a prompt can use your model allowance. |

Opening the map reads project and session metadata from your active OpenCode server, which may be remote. Opening a conversation lets OpenCode load the transcript. Constellation has no analytics or separate backend.

Layout files stay in the desktop’s plugin data directory. They can include server and session identifiers, working directory paths, pins and local links. Child drafts stay in window memory. Avoid posting screenshots of private projects in public issues.

## Updates and troubleshooting

- **Update** by quitting OpenCode and replacing the installed `constellation` folder with the latest one. Review any new approval prompt.
- **Disable** the plugin in **Settings → Extensions → Plugins**. To uninstall, quit OpenCode and remove only the installed `constellation` folder. Conversations remain on the server.
- **Missing button?** Check that `plugin.toml` sits directly inside the plugin folder, restart the desktop and look for **Toggle Constellation** in the command palette.
- **Missing sessions?** Check the selected server and use **Refresh sessions**. A failed refresh may show only the sessions already known to the desktop. Saving a partial map or switching servers can drop local pins and links for absent sessions.
- **Prefer less movement?** Pause the star field with the map controls. The plugin also respects reduced motion.

## Contribute

Try the [offline demo](CONTRIBUTING.md#run-the-demo), share a [bug or idea](https://github.com/sazzina/opencode-constellation/issues/new/choose), or send a pull request. Help with large projects, keyboard navigation, and installation on macOS or Windows is especially welcome.

## License

Constellation is an independent, source-available project under [MITNC-1.0 (MIT + NO CLAUDE)](LICENSE). Its exclusion covers Anthropic and the other parties defined in the license. See [third-party notices](constellation/NOTICE.txt) for the upstream MIT terms and the separate SIL Open Font Licenses for the bundled outlines.
