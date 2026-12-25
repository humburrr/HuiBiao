# 构建与测试

运行页面只需要浏览器。仓库根目录的 `index.html` 由 `src/` 生成，改代码时请改源文件。

## 构建

使用 Node.js 20 或更高版本。构建脚本和合并测试只用 Node 内置模块。

```sh
node scripts/build.js
node scripts/build.js --check
node --test tests/merge.test.js
```

`--check` 只比较构建结果，不写文件。提交前把改动后的源码和重新生成的 `index.html` 一起提交。

## 工作簿往返测试

需要本机安装 Chrome，Node 能加载 Playwright，Python 能加载 openpyxl 和 XlsxWriter。

```sh
python tests/workbooks.py --setup
node tests/browser.js
python tests/workbooks.py
```

第一步生成测试表，第二步用 Chrome 实际导入和下载，第三步用 openpyxl 重新打开输出，检查值、公式、样式、冻结窗格、数据验证和未改动的工作表。中间文件写入 `.qa/`。测试没有调用 WPS 或 Excel 桌面客户端。

示例数据在 `src/examples.json` 中。修改内置门店示例时，运行 `python scripts/samples.py`，再重新构建。请勿将真实业务表放进示例。

## 合并规则

- `src/zip.js` 和 `src/book.js` 读取 XLSX 包和工作表，未改动的部件直接复用。输出采用底表格式，不搬运回表的样式或链接。
- `src/merge.js` 用编号和表头定位单元格。比较每份回表与初始底表的差异，相同候选值合并来源。文件名和修改时间均不参与取舍。
- `src/app.js` 和 `src/actions.js` 处理文件选择、冲突确认、复核消息和导出。合并表保留底表的其他工作表，包括可能存在的隐藏内容。
- 编号按实际存储值匹配。需要前导零时请使用文本格式。日期和百分比沿用底表的显示格式，程序不负责公式求值。

## 范围

| 项目 | 上限 |
| --- | --- |
| 所选工作表 | 15,000 行、150,000 个单元格，最多 200 个表头字段 |
| 表头 | 前 1,000 行内，单行、字段名唯一 |
| 单个 XML 部件 | 解压后 12 MB |
| 多份回表合计 | 450,000 个单元格、50,000 条有效改动 |

不支持加密文件、宏、签名工作簿或受保护的工作表。复杂透视表、动态数组、外部数据连接和 WPS 专有对象没有做完整兼容性测试。
