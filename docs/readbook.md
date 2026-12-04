# 阅读（readbook）

「阅读」页（路由 `#/readbook`）是一个纯前端的 EPUB 阅读器，和单词学习打通：读书 → 点词 → 加入生词本 → 自动进入 FSRS 复习。没有服务器、账号和数据库，所有数据都留在浏览器里。

代码在 `src/features/readbook/`。阅读器的核心思路（epubjs 渲染、CFI 恢复位置、防抖保存进度、iframe 内选词）改编自 [english-read](https://github.com/51lecture-glitch/english-read)（MIT，© English Read contributors），并改成纯客户端实现。

## 功能

- **导入**：选择本地 EPUB、粘贴链接（对方站点需允许跨域），或从自建书库添加。
- **每日解锁**：每本书可以选「每天 N 章」或「每天 N 词」。第 1 天（导入当天）获得 1 天的额度，之后每天加 1 天。每天至少开放 1 章。翻页、目录跳转、恢复位置都不能越过今日范围。
- **点词查词**：点一下单词（或拖选）弹出词卡，显示释义、音标、例句，可发音。书中的 `tourists`、`stopped`、`taught` 会自动找到词库里的原形。
- **生词联动**：「加入生词本，自动复习」会把词写入现有 FSRS 存储，状态为「刚刚答错一次」，立刻出现在「今日」的复习里。词库里没有的词只能标注，不会进入复习。
- **进度**：自动保存阅读位置（CFI）和百分比，下次打开回到原处。

## 数据存在哪里

| 内容 | 位置 |
| --- | --- |
| EPUB 文件 | IndexedDB `word-atlas-readbook` |
| 书籍信息、阅读位置、标注的生词、字号 | localStorage `word-atlas:readbook:v1` |
| 复习卡片 | 原有的 `word-atlas:v2:*`，和学习进度共用 |

注意：「我的 → 导出备份」目前只备份学习进度，**不包含**书架、阅读位置和标注。

## 自建书库

把 EPUB 放进 `public/readbook/books/`，在 `public/readbook/library.json` 登记：

```json
[{ "title": "书名", "author": "作者", "file": "文件名.epub" }]
```

自带一本原创示例 `lighthouse-visitor.epub`。Project Gutenberg 等公共领域站点不开放跨域下载，请先下载 EPUB 再导入或放进自建书库。

## 已知限制

- 目前只做横向分页（没有竖滚模式）。
- 全书进度按章节位置估算，不是按字数精确计算。
- 查词只用本地词库，不联网；词库外的词无法显示释义。
- 章节来自 EPUB 目录。目录很乱的书，解锁单位可能和你认为的「章」不一致。
