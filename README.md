# Recall Rounds

[简体中文 · 逐轮复习](README.zh-CN.md) · [Download for desktop](https://github.com/Ezra-Wan/obsidian-question-review/releases/download/3.3.0/obsidian-question-review-3.3.0.zip) · [Release notes](https://github.com/Ezra-Wan/obsidian-question-review/releases/tag/3.3.0)

Fold the answer under a heading, say it from memory, then open it to see what you missed. **Recall Rounds adds three small checkboxes to each question in your Obsidian notes.** The first checkmark tells you which questions you’ve covered. The other two show how often you’ve come back to them.

![A study note with checkmarks beside the questions and progress for each note and review group in the sidebar](images/review-en.png)

You can go straight down the page or ask for a random question across several chapters. You decide when to review and when to check a box. There’s no daily queue.

## Start with one note

After [installing](#install-or-update), open the command palette and run **Quick guide · Open Space example**. This creates an editable note in your vault. Three of its five questions have boxes at first. The guide in the note shows how to pick up the other two.

Or paste this into a note of your own.

```markdown
### Why do we see the same side of the Moon from Earth?

The Moon takes as long to turn once on its axis as it does to orbit Earth.

### Does the far side ever get sunlight?

Yes. At new moon, the far side faces the Sun.
```

In **Reading view** or **Live Preview**, fold the first heading with the arrow next to it. Try to answer before you expand it. Click the first box and a new note’s count goes from **0/2 to 1/2**. When you revisit the same question, click the next box. The count stays at **1/2** because you’ve still covered just one of the two questions. Click the rightmost checkmark to undo one review.

**Already have a vault full of notes?** By default, H3 headings and lines starting with `Q:` or `Q：` join the **Main** group. If you use H3 for ordinary headings too, click the settings icon beside **Review groups** in the sidebar. Under **Review scope**, set **Default review group** to **Add manually** and save. Now use **+ New group** to pick the notes you want. You can also turn off H3 under **Question matching** and keep just your question prefixes.

## Pick the next question

Say you have ten minutes and know you keep starting at the top of the same chapter. Click the **shuffle icon** next to a group. You’ll land on a question in one of its notes. You can leave a tricky one unchecked and come back to it later.

- **One group** — use its shuffle icon. **All groups** — run **Jump to a random question** from the command palette. A note in two groups gets counted once in the combined draw.
- **First pass** — as long as any questions have no checks, the draw stays with those questions.
- **Later rounds** — a question with one check gets twice the weight of a question with two. If another question is available in the chosen round, you won’t get the same one twice in a row.
- Questions with three checks, skipped questions, and unresolved duplicates stay out of the draw. Jumping never adds a checkmark.

For a one-handed shortcut, open **Review settings → Customize hotkeys**, select **Jump to a random question**, then **Configure**. Obsidian manages the binding. The new command leaves the choice of keys to you.

## Use the notes you already have

**Write a short question.** Start a paragraph line with `Q:` and put the answer below it. If you want to fold an answer, use a heading instead. The fold arrow is Obsidian’s own heading control.

```markdown
Q: Which planet has the shortest year?
Mercury.
```

**Match your own format.** In **Question matching**, choose heading levels or add a prefix such as `Question:`. Prefixes are literal and case-sensitive. To show `Q:` at the start of a line without creating a question, type `Q\:` or wrap the prefix in backticks.

**Check a rule change in context.** The preview counts questions across the vault. After saving, look at your notes and use the bar at the top to keep or restore the rules. It stays available after a restart. Restoring the old rules leaves your other settings and subsequent reviews in place.

**Choose what counts.** Right-click a question to skip it, an H2 to skip a section, or a file to manage the entire note. A whole-note choice takes priority over sections, and a section choice takes priority over individual questions. Switch back to individual settings to bring back your earlier choices.

**Review the same note in two groups.** Use the group picker in the status bar or press `Alt+G`. The same question shares its checks across groups. The three colors in each progress bar show how many questions have at least one, two, or three checks. You can change the size, shape, and colors under **Checkmarks**.

## Install or update

Requires **Obsidian desktop 1.7.2 or later**.

1. Download the [3.3.0 ZIP](https://github.com/Ezra-Wan/obsidian-question-review/releases/download/3.3.0/obsidian-question-review-3.3.0.zip). Extract it and put the `xigai-mirror` folder in `.obsidian/plugins/` inside your vault.
2. Check that `main.js`, `manifest.json`, and `styles.css` are directly inside `.obsidian/plugins/xigai-mirror/`.
3. Reload Obsidian and enable **Recall Rounds** under **Settings → Community plugins**. The interface follows Obsidian’s language by default. English and Simplified Chinese are available.

**Upgrading from 逐题背诵?** The name changed, but the plugin ID and folder are the same. Disable the plugin, back up its folder, and replace only the three files above. **Keep `data.json`.** Re-enable Recall Rounds. Older vaults with review records may still use just H3 and `Q：`. Add `Q:` in Question matching if you want both forms.

## What happens to my progress?

Checks live in `.obsidian/plugins/xigai-mirror/data.json`. Checking a box leaves the Markdown untouched. The plugin indexes Markdown locally across the vault, even when you choose groups manually. It doesn’t send your notes to a server. It reads your Obsidian hotkey settings to display assigned keys.

- **Editing a question** can change its identity. Progress is tied to the note, heading path, question text, and format. Rewording a question or moving it into another section may mean checking it again.
- **Duplicates** in the same section get a warning instead of boxes. Click the warning to find the other copy. They still count toward the total. Direct edits that create a conflict clear the affected checks and individual skips. For conflicts introduced by a rule change, you can restore the previous rules before confirming.
- **Deleting a group** keeps progress by default. You can also erase the checks for notes used only by that group. Notes shared with other groups keep their checks. The notes themselves and skip preferences are preserved.

If something goes wrong, [open an issue](https://github.com/Ezra-Wan/obsidian-question-review/issues) with a short invented example, your Obsidian version, and what you expected to happen. Please keep your vault and `data.json` private. They can contain paths, headings, and question text.

## Development

`main.js` is the source Obsidian loads. There’s no build step. Obsidian supplies the CodeMirror modules used in Live Preview at runtime. Run `node --test tests/random-review.test.cjs` with Node.js 22.15+ or 24 to exercise the draw and navigation logic without a vault.

[Change history](CHANGELOG.md) · [MIT license](LICENSE)
