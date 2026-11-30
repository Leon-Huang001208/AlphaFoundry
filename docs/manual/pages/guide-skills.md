## 要完成什么

选择适合研究任务的 Skill，先核对它的输入、版本和依赖，再开始执行。技能目录可发现，不代表该技能已启用或它依赖的数据已可用。

## 前置条件

- 已登录正确的 RWB 账号。
- 执行任务前，确认技能状态为 enabled，并查看 readiness 与所需资料。
- 使用模型、专业来源或文件工具时，另需对应配置与授权。

## 最小可运行示例

在 Research Web 主界面的开发者工具 Console 中查看技能目录：

```javascript
const response = await fetch("/api/research/capabilities?kind=skill");
if (!response.ok) throw new Error("HTTP " + response.status);
const result = await response.json();
console.table(result.items.map(item => ({
  id: item.id, name: item.name, category: item.category,
  status: item.status, readiness: item.readiness?.status
})));
```

选一项返回的 id 查看详情，不要自行编造技能标识：

```javascript
const selected = result.items.find(item =>
  item.category === "投资大师 · 国外" && item.readiness?.admitted === true
);
if (!selected) throw new Error("当前没有就绪的国外投资大师技能，请先查看模型工具配置");
const detailResponse = await fetch(
  "/api/research/capabilities/" + encodeURIComponent(selected.id)
);
if (!detailResponse.ok) throw new Error("HTTP " + detailResponse.status);
const detail = await detailResponse.json();
console.log(detail);
```

## 使用路径

1. 打开「能力中心 → 技能」，选择分类，并将状态筛为「当前可用」。
2. 打开快览，确认版本、所需工具和输入，点击「立即使用」将该版本加入研究草稿。
3. 在研究会话中给出对象、时间范围、已有资料和明确的任务；让运行环境发现并使用相应技能。
4. 确认需要的模型和数据操作后执行。检查实际使用的技能、来源和交付结果。

示例任务：

> 使用 Warren Buffett 视角，按我附上的年报分析护城河与资本配置。结合一两个可核对的历史案例，并列出可能推翻判断的证据。

也可以在「投资大师 · 国内」选择周金涛，给出观察截止日与已有资产数据，要求区分历史周期、当前证据和待验证推演。

## 预期结果

目录返回 items；详情中可检查 draft、checks、版本与 readiness。真正执行后的输出可能是聊天回答或已声明的文件，取决于该技能版本和当前工具环境。

## 常见错误

- draft / invalid / blocked_dependencies / disabled：先解决对应状态，不绕过启用条件。
- 内置技能需要修改：复制后编辑与发布，不覆盖内置版本。
- 没有文件：检查技能的输出约定和当前可用工具，不能只依据请求文字判断已生成。

## 相关参考

- [Skill 参考与开发入口](../../../outputs/research-web-architecture/reference-skills.html)
- [API：能力中心](../../../outputs/research-web-architecture/reference-api-capabilities.html)
- [数据依赖与权限](../../../outputs/research-web-architecture/reference-data.html)
