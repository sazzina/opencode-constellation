# Contributing to Constellation

A useful contribution can be as small as a screenshot of overlapping labels or a note about installation on a different OS. Search [existing issues](https://github.com/sazzina/opencode-constellation/issues) first. If you want to change how conversations or permissions work, describe your idea before starting a large patch.

## Run the demo

Clone your fork or use the public repository. The example below uses the Linux OpenCode Desktop executable. If your `opencode` command launches the terminal client, use the path to the desktop executable instead.

```sh
git clone https://github.com/sazzina/opencode-constellation.git
cd opencode-constellation
opencode --no-local-server --fixture "$PWD/examples/conversations.json" \
  --scene session --theme dark --plugin-dir "$PWD/constellation" \
  --plugin-hot --constellation sessions
```

The demo contains five projects and 30 fictional sessions. Open **Nebula**, then switch to **Tree** and drag **Detail**. The fixture has titles and relationships only. Use it for screenshots so real conversation titles stay private.

The development flag `--plugin-dir` loads the folder without the normal approval dialog. Use it only with code you trust. For an installation check, follow the [README](README.md#install) with a separate desktop profile.

## Find your way around

| File in `constellation/` | Purpose |
| --- | --- |
| `plugin.toml`, `init.js` | Desktop entry point, controls, events and transitions |
| `native.js`, `child-reply.js` | Session discovery, routing and explicit server writes |
| `model.js`, `storage.js` | Project hierarchy, local links and saved layout |
| `server.js`, `context.js`, `sharing.js` | V2 model request hook, read-only lookup, directional sharing and inspector preview |
| `decisions.js`, `review.js` | Decision records, pending suggestions, approval, conflict and review rules |
| `map.js`, `organize.js`, `filament.wgsl` | Hit targets, drag handles, cross-project strands, drop previews and undo |
| `navigation.js`, `systems.js`, `gravity.js`, `nebula.wgsl` | Cluster layout, labels, particle motion and rendering |
| `circuit.js`, `flow.js`, `glimmer.wgsl` | Tree layout, branch tracing and light pulses |
| `workspace.js`, `retro.js` | Inspector, search, controls and typography |

The desktop supplies the JavaScript runtime and OpenCode modules. Edit the CommonJS files directly. The plugin targets desktop contract 1.22.

## Before a pull request

- Keep the change focused. Explain what someone can do after the change and how you checked it.
- Run the relevant flow in the desktop. For layout work, check both views, zoom, and a smaller window. For navigation, make sure opening a parent and a child goes to the intended session.
- Preserve the distinction between server relationships and local map links. Opening or browsing the map should never submit a prompt.
- Share a sample-data screenshot or short recording for visual changes. Omit real session IDs, server addresses, prompts, access tokens and local paths.
- Review the [project license](LICENSE) and [third-party notices](constellation/NOTICE.txt). Only submit work you have the right to contribute under the applicable terms.

## Package a local copy

Run these commands from the repository root after committing your change. The ZIP includes just the plugin directory and its notices.

```sh
mkdir -p dist
git archive --format=zip --output=dist/constellation.zip HEAD constellation/
unzip -l dist/constellation.zip
```
