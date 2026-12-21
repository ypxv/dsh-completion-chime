# Installation guide

This guide sets up **Completion chime** for DeepSeek Harness Desktop on Windows. The short version is in the [README](README.md#install).

## Before you start

- Windows 10 or 11 with working audio output.
- DeepSeek Harness Desktop `0.3.x`. This release was built and tested against `0.3.0-rc.4`.
- Git for Windows, or the GitHub CLI (`gh`) if the repository is private.
- Windows PowerShell 5.1 at `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`, included with Windows.

The plugin is Host-only. It plays through the audio device of the PC running the DeepSeek Harness Host, not through the browser of a remote viewer.

## 1. Download the plugin

Choose a permanent folder. Do not clone into a temporary directory, because the installed plugin links to this folder.

```powershell
$dest = Join-Path $env:USERPROFILE 'dsh-plugins\dsh-completion-chime'
New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
git clone https://github.com/ypxv/dsh-completion-chime.git $dest
```

If the repository is private, sign in to GitHub CLI first and clone with it:

```powershell
gh auth login
gh repo clone ypxv/dsh-completion-chime $dest
```

Using the ZIP download from GitHub also works: extract it to the permanent folder and remember that updates will then require downloading a new copy instead of running `git pull`.

Confirm the folder contains `package.json`, `index.js`, `cordis.patch.yml`, `icon.svg`, `locale\en.json`, and `assets\chime.wav`.

## 2. Install in DeepSeek Harness

### From Plugins

1. Open DeepSeek Harness Desktop.
2. Go to **Plugins** and choose **Add plugin**.
3. Select the local folder you cloned (the `dsh-completion-chime` folder containing `package.json`).
4. Make sure **Completion chime** is enabled in the plugin list.

Installation links the folder into your DSH profile and activates the Host plugin. No new session or restart is normally needed.

### With your agent

Ask the agent in DeepSeek Harness to install the local plugin bundle. For example:

> Install the local DSH plugin bundle at `C:\Users\<you>\dsh-plugins\dsh-completion-chime` as a persistent profile bundle.

The agent installs it through DSH's plugin manager. Keep the cloned folder in place afterwards; the profile links to it.

## 3. Verify it works

First confirm the bundled sound plays on this PC. In PowerShell:

```powershell
$wav = Join-Path $env:USERPROFILE 'dsh-plugins\dsh-completion-chime\assets\chime.wav'
(New-Object System.Media.SoundPlayer $wav).PlaySync()
```

You should hear the short two-note chime. If that works but DSH is silent, see [Troubleshooting](#troubleshooting).

Next, ask an agent a question that produces a normal reply, for example:

> Reply with just OK.

When the completed reply appears, the chime plays once. It also plays when DeepSeek Harness is minimized or behind other windows.

Expected behavior:

- A completed top-level reply with text, an image, or a file chimes once.
- A failed, cancelled, blocked, or token-limited turn is silent.
- A turn with no visible assistant reply is silent.
- Subagent and delegated runs are silent.
- Side conversations you start yourself still chime.

## Updating

```powershell
$dest = Join-Path $env:USERPROFILE 'dsh-plugins\dsh-completion-chime'
git -C $dest pull --ff-only
```

Because a local bundle is a linked directory, new files load at the next profile recomposition. Toggle **Completion chime** off and back on in Plugins, or restart DeepSeek Harness. If you installed from a ZIP, download and extract the newer version over the folder instead.

## Changing the sound

Replace `assets\chime.wav` in the cloned folder with another WAV supported by `System.Media.SoundPlayer`, keeping the filename. The next completed reply uses the new file without reinstalling. Test it with the direct playback command above.

The shipped chime is an original 0.95-second, 16-bit mono PCM WAV at 44.1 kHz with two soft notes, G5 followed by C6. Volume follows Windows audio output. The plugin has no settings fields.

## Disabling and uninstalling

- To mute it temporarily, disable **Completion chime** in Plugins. The plugin stays installed.
- To uninstall, remove **Completion chime** in Plugins first, then delete the cloned folder if you no longer want it. Removing the folder before uninstalling breaks the profile's link.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| The direct PowerShell test is silent | Check Windows volume, output device, and whether the WAV was replaced with a supported file. Try the original `assets\chime.wav`. |
| Direct test works, but DSH never chimes | Confirm **Completion chime** is enabled in Plugins and that you use the Windows Desktop Host. Confirm the reply completed normally with visible output from the top-level agent. |
| Only some replies chime | That is expected: failed, cancelled, blocked, token-limited, empty, tool-only, and subagent turns are silent. |
| Chime seems late | Windows PowerShell startup adds a short delay before playback. The turn itself is never blocked. |
| Nothing after updating | Toggle the plugin off and on in Plugins, or restart DeepSeek Harness. |
| `git clone` asks for credentials | The repository is private. Run `gh auth login`, then use `gh repo clone ypxv/dsh-completion-chime $dest`, or ask the repository owner for access. |
| Plugin reports an incompatible DSH version | This release targets DSH `^0.3.0-rc.4`. Update the plugin or check its release notes for a version matching your DSH release. |

If playback fails, the plugin logs a warning without interrupting the agent. Playback processes that outlive ten seconds are terminated; active ones are cleaned up when the plugin unloads.

## Repository layout

| Path | Purpose |
| --- | --- |
| `package.json` | Bundle manifest, DSH version range, exports, and test script |
| `cordis.patch.yml` | Inserts the `completion-chime` Host row |
| `index.js` | Event filtering, durable log check, and native playback |
| `assets/chime.wav` | Bundled two-note chime |
| `locale/en.json` | Plugin Manager title and description |
| `icon.svg` | Original 36 × 36 plugin icon |
| `test/plugin.test.mjs` | Dependency-free logic and playback tests |
| `CHANGELOG.md` | Release history |

## License

[MIT](LICENSE)
