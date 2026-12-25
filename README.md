# 逐题背诵

在 Obsidian 笔记里折叠答案、逐题打卡，按小节、文档和背诵组查看复习进度。适合用长答案自测，复习顺序和次数由自己决定。

## 开发分支

本分支基于 `3.3.0-preview.1`。启用插件后可以直接使用，想试一遍打卡和分组时再打开示例。

## 试用太空示例

点击左侧「背诵组」旁的设置按钮，在「背诵设置」右上角选择「打开太空示例」。也可以在命令面板直接搜索「打开太空示例」。以前给「操作速查」设置的快捷键会直接打开示例。

第一次打开时，插件会在当前库的根目录创建一篇可编辑的笔记。五道题中，默认有三道可以打卡。笔记下方的教程会带你试一次打卡和撤销，再用 H4 和行首前缀识别另外两道。中文示例用 `问：`，英文示例用 `Question:`。示例中的打卡会计入进度，修改识别规则也会影响当前库的其他笔记。

「背诵设置 → 界面语言」提供「自动」「中文」和「English」。自动模式优先跟随 Obsidian，无法读取时跟随系统语言。语言选择在当前设备立即生效，切换时保留未保存的设置草稿。

切换语言后再点示例按钮，可以分别打开《太空》和《Space》。已有笔记保持原文。遇到同名笔记、编辑过的示例或旧版英文示例时，插件会用带编号的新文件保留原文。

在笔记中插入以下空代码块，阅读模式和实时预览会按当前语言显示操作提示。普通笔记无需添加。

````markdown
```question-review-guide
```
````

**Try the Space example**　Choose **Review settings → Open Space example**, or run **Open Space example** from the command palette. The first time you open it, the plugin creates an editable note in your vault. Try checking off a question, then follow the steps below the five questions to enable H4 and add `Question:` to your prefixes. Reviews in the example count toward your progress. Matching rules apply across the vault.

**Language and hotkeys**　Open **Review settings** to switch languages or expand **Customize hotkeys**. Choose **Auto** to follow Obsidian’s language, with the system language as a fallback. Changing languages leaves your notes intact. If you had a hotkey for **Quick guide**, it now opens the example directly.

## 安装预览版

1. 先在测试库试用。升级已有安装时，关闭插件并备份整个 `.obsidian/plugins/xigai-mirror/` 目录。
2. 将压缩包里的 `xigai-mirror` 文件夹放进测试库的 `.obsidian/plugins/` 目录。已有安装只替换 `main.js`、`manifest.json` 和 `styles.css`，保留 `data.json`。
3. 在 Obsidian 的「第三方插件」里启用「逐题背诵」。需要练习时，可以在命令面板运行「打开太空示例」。

预览版首次索引时会按题目格式迁移旧记录。需要回到稳定版时，请一并恢复升级前备份的程序文件和 `data.json`。

## 安装稳定版

适用于 Obsidian 桌面版，最低版本为 1.7.2。

1. 从 [Releases](https://github.com/Ezra-Wan/obsidian-question-review/releases) 下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`。
2. 在目标仓库的 `.obsidian/plugins/xigai-mirror/` 目录中放入这三个文件。
3. 重新加载 Obsidian，在「设置 → 第三方插件」中启用「逐题背诵」。

升级前请先备份插件目录，关闭插件后仅替换上述三个文件。保留原有的 `data.json`，以便沿用分组、免背设置和复习进度。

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

点击左侧「背诵组」旁的设置按钮，或在命令面板中搜索「背诵设置」。展开「自定义快捷键」并选择常用操作，即可查看当前绑定。点击「打开快捷键设置」后，在 Obsidian 中设置组合键。

- **题目识别**　可同时选中 H1 至 H6 中的多个级别。行首前缀按原文匹配，区分大小写和全半角。可填 `Q：, Q:, 问：`，用中英文逗号分隔。留空关闭前缀匹配，取消所有标题级别则只按前缀识别。至少保留一种规则。
- **识别预览**　同一题命中多条规则只统计一次，跨组计数也会去重。保存前可查看应背题数和重复题数。规则变更导致新增重名时，需确认后才能保存。
- **打卡外观**　可选方形、圆形或仅对勾，大小可在 8 至 24 像素间调整。每一遍都能独立选色，分组进度条同步更新。点预览里的标记可以试用。
- **保存与取消**　两个区域可以单独恢复默认值。保存后应用到当前库，取消或按 `Esc` 可放弃修改。临时关闭规则会保留没有冲突的记录。把一道题从标题改成普通前缀行时，新格式的进度单独记录。

## 重名与数据

同一文档、同一父标题路径下，题干相同的题目会显示警告。点击警告可跳转到下一道重名题。题号、页码或高亮差异不一定能区分题目。不同小节可以使用相同题干。

索引检测到重名后，该组题目的打卡和单题免背记录会清零，冲突期间暂停打卡。应背范围内的重名题仍计入总数。修改题干解除冲突后，重新打卡即可。整篇和整节设置保留。

插件从 Markdown 识别题目，在本地插件目录的 `data.json` 中保存进度。打卡无需改写笔记。改题干或跨小节移动可能需要重新打卡。如果插件关闭期间原题被同路径、同小节、同题干的新题替换，原进度可能沿用。

## 版本

仓库名为 `obsidian-question-review`，插件 ID 沿用 `xigai-mirror`，方便已有用户升级。稳定版标签与 `manifest.json` 中的版本号一致。详见 [更新记录](CHANGELOG.md)。
