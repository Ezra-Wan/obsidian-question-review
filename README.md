# 逐题背诵

在 Obsidian 笔记里折叠答案、逐题打卡，按小节、文档和背诵组查看复习进度。适合用长答案自测，复习顺序和次数由自己决定。

## 公开试用版 · Public preview

**[下载 3.3.0-preview.3 安装包 · Download ZIP](https://github.com/Ezra-Wan/obsidian-question-review/releases/download/3.3.0-preview.3/obsidian-question-review-3.3.0-preview.3.zip)** · [试用版说明 · Release notes](https://github.com/Ezra-Wan/obsidian-question-review/releases/tag/3.3.0-preview.3) · [稳定版 3.2.0 · Stable](https://github.com/Ezra-Wan/obsidian-question-review/releases/tag/3.2.0)

在 Obsidian 桌面版中，把解压得到的 `xigai-mirror` 文件夹放进测试库的 `.obsidian/plugins/`，重新加载后在「第三方插件」中启用「逐题背诵」。点击「背诵组」旁的设置图标，选择「操作速查」打开《太空》，即可试用打卡、分组和恢复识别规则。已有用户升级前请备份整个插件目录，停用插件后只替换 `main.js`、`manifest.json` 和 `styles.css`，保留 `data.json`。

**第一次试用建议用测试库。** 默认会读取当前库的 Markdown 笔记，将三级标题以及以 `Q:`、`Q：` 开头的题目计入主组。普通章节标题也可能被识别。若只想复习指定笔记，请打开「背诵设置 → 背诵范围」，将「自动加入」改为「手动加入」并保存，再把笔记加到组里。这个选项控制统计范围，插件仍会在本地索引笔记。

**隐私与反馈**　插件在本地处理笔记，不向外部服务器发送内容。进度文件 `data.json` 中可能包含笔记路径、标题和题干。提交 [Issue](https://github.com/Ezra-Wan/obsidian-question-review/issues) 时请用自行编写的示例复现，附上系统、Obsidian 版本和操作步骤，勿上传整个库或进度文件。

**Try it on desktop**　Extract the ZIP and put the `xigai-mirror` folder in a test vault’s `.obsidian/plugins/` directory. Reload Obsidian and enable **逐题背诵** under Community plugins. Click the settings icon beside **Review groups**, then **Quick guide** to open the Space example. If you’re upgrading, back up the plugin folder and disable the plugin first. Replace only `main.js`, `manifest.json` and `styles.css`. Keep your existing `data.json`.

**Which notes are included?** The plugin indexes Markdown files in this vault locally. By default, it counts H3 headings and questions beginning with `Q:` or `Q：`, so ordinary headings may appear in your totals. To choose notes yourself, change **Default review group** to **Add manually** under **Review scope**, save, and add the notes you want to a group. This changes what counts toward your progress. Indexing still covers the vault.

**Privacy and feedback**　The plugin does not send notes to an external server. Local progress records can contain file paths, headings and question text. When [reporting a problem](https://github.com/Ezra-Wan/obsidian-question-review/issues), include your operating system, Obsidian version and steps to reproduce it using sample text. Please keep your vault and `data.json` private.

## 稳定版 3.2.0 安装

适用于 Obsidian 桌面版，最低版本为 1.7.2。

1. 从 [Releases](https://github.com/Ezra-Wan/obsidian-question-review/releases) 下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`。
2. 在目标仓库的 `.obsidian/plugins/xigai-mirror/` 目录中放入这三个文件。
3. 重新加载 Obsidian，在「设置 → 第三方插件」中启用「逐题背诵」。

升级前请先备份插件目录，关闭插件后仅替换上述三个文件。保留原有的 `data.json`，以便沿用分组、免背设置和复习进度。

## 写题与复习

使用三级标题，或在普通段落行首写 `Q：`（全角冒号）。例如

```markdown
## 植物

### 叶片的绿色主要来自哪种色素？

叶绿素。

Q：植物主要通过什么器官吸收土壤里的水分？

根。
```

- **自测**　用 Obsidian 的标题折叠收起答案。第一格打勾即计为已背，第二、第三格记录复习次数。再次点击当前最后一格可撤销一次。
- **分组**　点击侧栏「新建组」或按 `Alt+G` 打开当前文档的分组菜单。一个文档可加入多个组，组之间共享同一道题的进度。
- **免背**　右键文件可设置整篇文档，右键二级标题可设置整节。整体设置优先生效，切回按条目管理后恢复原有的单题记录。
- **查看进度**　计数表示「已背题数 / 应背题数」。免背题不进入分母。进度条的三层颜色分别表示至少完成一、二、三遍的题量。
- **操作速查**　点击背诵组旁的问号，可切换中文和英文，并查看当前快捷键。

## 重名与数据

同一文档、同一父标题路径下，题干相同的题目会显示警告。点击警告可跳转到下一道重名题。题号、页码或高亮差异不一定能区分题目。不同小节可以使用相同题干。

确认重名后，该组题目的打卡和单题免背记录会清零，冲突期间暂停打卡。应背范围内的重名题仍计入总数。修改题干解除冲突后，重新打卡即可。整篇和整节设置保留。

插件从 Markdown 识别题目，在本地插件目录的 `data.json` 中保存进度。打卡无需改写笔记。改题干或跨小节移动可能需要重新打卡。如果插件关闭期间原题被同路径、同小节、同题干的新题替换，原进度可能沿用。

## 版本

仓库名为 `obsidian-question-review`，插件 ID 沿用 `xigai-mirror`，方便已有用户升级。稳定版标签与 `manifest.json` 中的版本号一致。详见 [更新记录](CHANGELOG.md)。

## TODO

- [ ] 可选的「随机跳到未打满三勾的题目」命令。通过 Obsidian 自行绑定快捷键，每次从当前复习范围中随机选一道尚未打满三勾的题，跳过免背和重名冲突题。零勾、一勾和两勾的机会相同。跳转不会自动打卡。

  Optional random jump command with a user-assigned hotkey. Pick an eligible question with fewer than three checks in the current review scope. Give every eligible question the same chance, skip excluded questions and unresolved duplicates, and leave the review count unchanged.
