# Completion chime
[![Powered by DeepSeek](https://shields.io)](https://deepseek.com)


A local DeepSeek Harness plugin that plays a soft two-note chime on Windows when an agent finishes a reply.

It runs in the Host, so it still works while DeepSeek Harness is minimized or in the background. No account, API key, network connection, or extra dependency is needed.

## Behavior

| Situation | Chime |
| --- | --- |
| A top-level agent completes a turn with a visible assistant reply (text, image, or file) | Yes, once |
| The reply finishes while DeepSeek Harness is minimized or in the background | Yes |
| A side conversation you started yourself finishes a reply | Yes |
| A turn fails, is cancelled, is blocked, hits the token limit, or has no visible reply | No |
| A subagent or delegated run finishes | No |

## Requirements

- Windows 10 or Windows 11
- DeepSeek Harness Desktop `0.3.x` (built and tested against `0.3.0-rc.4`)
- Windows PowerShell 5.1, included with Windows
- A working default audio output device

## Install

1. Clone the repository to a permanent folder:

   ```powershell
   $dest = Join-Path $env:USERPROFILE 'dsh-plugins\dsh-completion-chime'
   New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
   git clone https://github.com/ypxv/dsh-completion-chime.git $dest
   ```

   If the repository is private, authenticate first with `gh auth login`, then use `gh repo clone ypxv/dsh-completion-chime $dest` instead.

2. In DeepSeek Harness, open **Plugins**, choose **Add plugin**, and select the cloned `dsh-completion-chime` folder (the folder containing `package.json`). Make sure **Completion chime** is enabled.

3. Ask an agent a question. The chime plays once when a completed reply finishes.

You can also ask your DSH agent to install the local plugin bundle at the cloned folder's absolute path. See [INSTALL.md](INSTALL.md) for the full guide, update steps, sound customization, and troubleshooting.

## How it works

- The Host plugin listens to the committed `session/event` feed.
- On `turn/end` with reason `completed`, it ignores subagent sessions and uses the supported asynchronous `session.readEvents` API to confirm that the same turn contains an assistant message with visible text, an image, or a file.
- It then starts hidden Windows PowerShell, which plays [assets/chime.wav](assets/chime.wav) through `System.Media.SoundPlayer`. PowerShell startup adds a short delay before the roughly one-second chime.
- Playback never blocks the agent turn. Spawn errors and nonzero exits are logged as warnings, active players are cleaned up when they finish or the plugin unloads, and a stuck player is killed after ten seconds.

## Customize the sound

Replace [assets/chime.wav](assets/chime.wav) with another WAV file supported by `System.Media.SoundPlayer`, keeping the same filename. The next chime uses the new file; no reinstall is needed. Volume follows the Windows volume for the Harness process or system output.

There are no configuration fields. To change when the chime plays, edit [index.js](index.js).

## Update

```powershell
git -C "$env:USERPROFILE\dsh-plugins\dsh-completion-chime" pull --ff-only
```

Local bundles are linked directories. Updated code loads at the next profile recomposition: toggle **Completion chime** off and on in Plugins, or restart DeepSeek Harness.

## Disable or uninstall

- **Mute:** disable **Completion chime** in Plugins, or mute system audio.
- **Uninstall:** remove the plugin in Plugins, then delete the cloned folder if you no longer need it. Remove the plugin before deleting the folder it is linked from.

## Troubleshooting

| Problem | Check |
| --- | --- |
| No chime after a reply | Confirm the turn completed normally with a visible reply from the top-level agent, not a subagent. |
| No sound from any reply | Unmute Windows and confirm the default output device, that **Completion chime** is enabled, and that you are running the Windows Desktop Host. |
| The chime is late | A short delay from starting Windows PowerShell is normal. |
| Updates do not take effect | Toggle the plugin off and on in Plugins, or restart DeepSeek Harness. |

More detailed checks, including how to play the bundled WAV directly, are in [INSTALL.md](INSTALL.md#troubleshooting).

## Privacy

Everything stays on this PC. The plugin reads committed session events only to decide whether a reply finished, does not store or transmit message content, downloads nothing, and sends no telemetry. The only external process it starts is the built-in Windows PowerShell playing the bundled WAV.

## Development

No dependencies or build step are required. Use Node.js 20 or newer:

```powershell
npm test
```

The tests cover completed replies, empty and tool-only turns, error and cancellation reasons, subagents, delegated runs, side conversations, log-reader failures, listener disposal, and nonblocking event handling. To also exercise real native playback on Windows:

```powershell
node test/plugin.test.mjs --audio
```

## License

[MIT](LICENSE)
