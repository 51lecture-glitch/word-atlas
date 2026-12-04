# 自建书库

把公共领域或你有权使用的 EPUB 放进 `books/`，再在 `library.json` 里登记，书就会出现在「阅读 → 自建书库」里，读者点「添加」即可导入。

```json
[{ "title": "书名", "author": "作者", "file": "文件名.epub" }]
```

Project Gutenberg 的 EPUB 可以直接下载后放进来（浏览器直连 gutenberg.org 会被跨域限制拦截，所以建议先下载再自建）。
