<a id="要完成什么"></a>

选数据源时，先确认当前账号能调用它，再核对它能否提供这次研究所需的市场、数据集和时间范围。下面的步骤只查看目录。

<a id="前置条件"></a>
<a id="预期结果"></a>

## 在能力中心查看来源状态

1. 登录 Research Web，打开「能力中心 → 连接器 → 全部连接器」。
2. 在「DataHub 数据源」下找到要检查的来源，打开「查看详情」。
3. 查看「当前可调用」和「已登记数据集」。例如，准备研究 A 股历史行情时，要确认对应行情数据集已经适配，且来源覆盖目标市场。查询前再查它支持的日频、日期跨度和复权方式。

| 看到的状态 | 下一步 |
| --- | --- |
| 当前可调用 | 核对数据集和口径，查询后检查实际返回范围。 |
| 待配置或缺少依赖 | 在详情中核对需要的配置与依赖，请管理员或有权限的人补齐。 |
| 尚未获准 | 确认当前账号，核对是否有本次用途所需的授权。 |
| 未检测 | 查看最近健康状态。需要检测时先确认来源是否可能计费。 |

来源状态随账号、配置和依赖变化。完整字段见[数据字段与口径](../../../outputs/research-web-architecture/reference-data.html)。

## 从目录走向查询与快照

按所需数据集和口径选好来源，再提交查询。研究台异步查询会返回 `id`，请保留它以便查询进度。看到 `completed` 后，再检查结果里的 `actual_range`、`missing`、`limitations`、单位和来源。若请求一个月只返回其中两周，记录实际日期和缺口原因。结果会保存为[冻结快照](../../../outputs/research-web-architecture/glossary.html#数据与来源)，便于后来复查。

<a id="最小可运行示例"></a>

## 用 HTTP API 读取同一份目录

登录后可以从客户端调用 `GET /api/research/data/catalog`。如果用浏览器测试，请在 Research Web 主界面的开发者工具 Console 执行。

```javascript
const response = await fetch("/api/research/data/catalog");
if (!response.ok) throw new Error("HTTP " + response.status);
const catalog = await response.json();
console.table(catalog.sources.map(source => ({
  source: source.id,
  name: source.name,
  ...source.readiness
})));
```

每个 `sources` 条目的 `readiness` 包含 `callable`、`allowed` 和 `integration_state`。结合条目的 `limitations` 判断是否适合本次任务。

## 常见错误

- `401` 时回到 Research Web 重新登录。
- 目录有条目但没有已实现的绑定时，查看详情中的已登记数据集。若当前组合尚未适配，改选明确支持所需口径的来源。
- 日期、频率或复权超出范围时，按来源声明的口径调整参数。
- 查询为空时，检查实际范围和缺失原因，保留空结果。见[常见问题排查](../../../outputs/research-web-architecture/troubleshooting.html#空结果缺失与部分覆盖)。

## 相关参考

- [数据源清单](https://github.com/Leon-Huang001208/ResearchWorkbench/blob/master/docs/DATA_SOURCES.md)
- [数据字段与口径](../../../outputs/research-web-architecture/reference-data.html)
- [HTTP API · DataHub 与交接](../../../outputs/research-web-architecture/reference-api-datahub.html)
- [HTTP API · 资产观察](../../../outputs/research-web-architecture/reference-api-assets.html)
