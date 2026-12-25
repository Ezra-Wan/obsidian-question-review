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

## 试用太空示例

点击「背诵设置」右上角的「操作速查」，或在命令面板搜索「打开太空示例」。以前给「操作速查」设置的快捷键仍然有效。

第一次打开时，插件会在当前库的根目录创建一篇可编辑的笔记。五道题中，默认有三道可以打卡。笔记下方的教程会带你试一次打卡和撤销，再用 H4 和行首前缀识别另外两道。中文示例用 `问：`，英文示例用 `Question:`。题目旁的勾会计入进度，教程里的练习方格不会保存。修改识别规则会影响当前库的其他笔记。

「背诵设置 → 界面语言」提供「自动」「中文」和「English」。自动模式优先跟随 Obsidian，无法读取时跟随系统语言。语言选择在当前设备立即生效，切换时保留未保存的设置草稿。

切换语言后再点示例按钮，可以分别打开《太空》和《Space》。已有笔记保持原文。遇到同名笔记、编辑过的示例或旧版英文示例时，插件会用带编号的新文件保留原文。

在笔记中插入以下空代码块，阅读模式和实时预览会按当前语言显示操作提示。普通笔记无需添加。

````markdown
```question-review-guide
```
````

**Try the Space example**　Choose **Review settings → Quick guide**, or run **Open Space example** from the command palette. The first time you open it, the plugin creates an editable note in your vault. Try the practice boxes to experiment without saving. Checkmarks next to the actual questions count toward your progress. Follow the steps below the five questions to enable H4 and add `Question:` to your prefixes.

**Language and hotkeys**　Open **Review settings** to switch languages. Choose **Auto** to follow Obsidian’s language, with the system language as a fallback. Under **Customize hotkeys**, select an action and click **Configure** to assign the shortcut in Obsidian.

## 写题与复习

新库默认识别三级标题和普通段落行首的 `Q:`、`Q：`。冒号后要有题干，是否加空格都可以。单独的 `Q`、`Q1`、`Question` 和句中出现的 `Q:` 不触发打卡。

```markdown
## 植物

### 叶片的绿色主要来自哪种色素？

叶绿素。

Q：植物主要通过什么器官吸收土壤里的水分？

根。

Q: Which gas do leaves absorb during photosynthesis?

Carbon dioxide.

Q\: 这行展示写法，不计入进度。
`Q：` 这一行也只作示例。
```

在阅读模式下，上面的笔记应当出现三套打卡标记。点击第三题末尾的第一格，完成数加一。再点同一格撤销。

**只展示文字**　半角冒号前加反斜杠，写成 `Q\:`，阅读时显示为 `Q:`。两种前缀都可以用反引号包住，例如 `` `Q：` ``。行首写成 `\Q:` 会保留反斜杠。

**Quick start**　Start a question with `### `, `Q:` or `Q：`. Write the answer below. Click the first mark to count a question as done. Click the last checked mark to undo. To show a literal prefix, write `Q\:` or wrap the prefix in backticks. Open the settings icon beside the review groups to change matching rules and colors.

- **自测**　用 Obsidian 的标题折叠收起答案。第一格打勾即计为已背，第二、第三格记录复习次数。再次点击当前最后一格可撤销一次。
- **分组**　点击侧栏「新建组」或按 `Alt+G` 打开当前文档的分组菜单。一个文档可加入多个组，组之间共享同一道题的进度。
- **免背**　右键文件可设置整篇文档，右键二级标题可设置整节。整体设置优先生效，切回按条目管理后恢复原有的单题记录。
- **查看进度**　计数表示「已背题数 / 应背题数」。免背题不进入分母。进度条的三层颜色分别表示至少完成一、二、三遍的题量。

## 背诵设置

已有的自定义规则会保留。未配置规则但有打卡或单题免背记录的旧库会沿用 `###` 和 `Q：`。要启用新默认值，在「题目识别」点「恢复默认」，核对题数和重名提示后保存。也可直接在原前缀后补上 `, Q:`，保留自选的标题级别。

点击左侧「背诵组」旁的设置按钮，或在命令面板中搜索「背诵设置」。在「自定义快捷键」一栏选择常用操作，点击「配置」会直接定位到 Obsidian 快捷键设置中的对应命令。组合键由 Obsidian 管理。

- **题目识别**　可同时选中 H1 至 H6 中的多个级别。行首前缀按原文匹配，区分大小写和全半角。可填 `Q：, Q:, 问：`，用中英文逗号分隔。留空关闭前缀匹配，取消所有标题级别则只按前缀识别。至少保留一种规则。
- **识别预览**　同一题命中多条规则只统计一次，跨组计数也会去重。保存前可查看应背题数和重复题数。规则变更导致新增重名时，需确认后才能保存。
- **打卡外观**　可选方形、圆形或仅对勾，大小可在 8 至 24 像素间调整。每一遍都能独立选色，分组进度条同步更新。点预览里的标记可以试用。
- **背诵范围**　可以选择自动加入的组、跳过的小节和要忽略的文件名关键词。范围、识别规则和打卡外观可以一起保存或取消。

## 保留或恢复识别规则

更改标题级别或行首前缀并保存后，窗口顶部会显示这次改动和应背题数的变化。你可以回到笔记里查看实际效果。提示不会倒计时关闭，重新打开 Obsidian 后仍可继续选择。

- 「保留」和「×」都会先询问是否保留新规则。确认后无法再从这里恢复。
- 「恢复原规则」会先显示恢复后的题数，再由你确认。其他设置和这期间新增的打卡会保留。
- 第二步点击「返回」可以继续查看。处理完这次更改后，就能再次编辑识别规则。

**Keep or restore matching rules**　After you save new heading levels or prefixes, the bar at the top shows the change in question count. Take as much time as you need. Both **Keep** and **×** ask before keeping the change. **Restore previous rules** shows the expected count before you confirm. This restores matching rules only. Your other settings and subsequent reviews are kept.

## 删除背诵组

在侧栏点击要删除的组，选择「删除组」。默认保留打卡记录。勾选「同时永久清除」后，插件会删除只属于此组的笔记的打卡记录，包括暂时停用的识别格式和待确认更改中的相关记录。仍在其他组中使用的笔记会保留进度。删除组不会删除笔记原文或免背设置。

**Delete a group**　Select the group in the sidebar and click **Delete group**. Your reviews are kept by default. Select the permanent deletion option to erase review records for notes that belong only to that group. Notes shared with other groups keep their progress. The notes themselves and their exclusions are preserved.

## 重名与数据

同一文档、同一父标题路径下，题干相同的题目会显示警告。点击警告可跳转到下一道重名题。题号、页码或高亮差异不一定能区分题目。不同小节可以使用相同题干。

索引检测到重名后，该组题目暂停打卡，应背范围内的重名题仍计入总数。若重名由更改识别规则引起，插件会暂存受影响的打卡和单题免背记录，方便你恢复原规则。确认保留新规则后，相关记录会清除。直接编辑题目造成重名时，修改题干解除冲突后需重新打卡。整篇和整节设置保留。

插件从 Markdown 识别题目，在本地插件目录的 `data.json` 中保存进度。打卡无需改写笔记。改题干或跨小节移动可能需要重新打卡。如果插件关闭期间原题被同路径、同小节、同题干的新题替换，原进度可能沿用。

## 版本

仓库名为 `obsidian-question-review`，插件 ID 沿用 `xigai-mirror`，方便已有用户升级。稳定版标签与 `manifest.json` 中的版本号一致。详见 [更新记录](CHANGELOG.md)。

## TODO

- [ ] 可选的「随机跳到未打满三勾的题目」命令。通过 Obsidian 自行绑定快捷键，每次从当前复习范围中随机选一道尚未打满三勾的题，跳过免背和重名冲突题。零勾、一勾和两勾的机会相同。跳转不会自动打卡。

  Optional random jump command with a user-assigned hotkey. Pick an eligible question with fewer than three checks in the current review scope. Give every eligible question the same chance, skip excluded questions and unresolved duplicates, and leave the review count unchanged.
