# RWB 技能分类与投资大师视角

宿主 macOS Mac mini。任务类型为 Web 功能开发。源码验收范围为目录分类、真实原生发现、版本资源读回和文档。

<!-- architecture-review {"group":"capabilities","structure":"unchanged","reason":"投资大师以现有内置种子发布为不可变 Skill 版本，复用目录、版本与会话资源快照。","diagrams":[]} -->
<!-- architecture-review {"group":"runtime","structure":"unchanged","reason":"既有 DSH 技能加载及 macOS 沙箱读取已选 Skill 的会话资源，无新增执行器或工具。","diagrams":[]} -->
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"技能列表和详情共用目录准入状态，复用现有能力中心分类和状态筛选。","diagrams":[]} -->
<!-- architecture-review {"group":"automations","structure":"unchanged","reason":"能力中心显示的技能状态跟随服务端准入，原日程与研究 Bot 执行仍各自重验锁定版本。","diagrams":[]} -->

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"Mac Bootstrap 核验已安装技能文件。Research Web Checks 的现有范围选择器和分片入口运行技能目录及沙箱合同，远端作业和测试调度拓扑不变。","diagrams":[]} -->

投资大师运行包保留原稿方法、案例、引语和直接使用的引用资料。案例中的历史出处供核对，实时事实需要用户材料或当前授权数据。工作台快览区分数据或模型工具未就绪、场景专用和有限可用。

本轮针对目录、Host、固定 DSH、macOS 沙箱及前端执行范围内检查。真实模型推理、常驻服务切换及 Windows／Linux 原生验收单列。

Mac Bootstrap run `46383741966` 的旧候选在实际 Native 取消顺序测试中失败，首次 `otool` 扫描超过 5 秒。模拟 6 秒扫描复现原拒绝，修复把链接扫描上限调整到 15 秒，超过上限继续拒绝。Python 启动探测和脚本执行时限独立。

Research Web Checks `46386863003` 在 45 分钟作业上限被取消，仍在全量 Python 阶段，未取得正常完成的用例清单。技能目录改动沿原分片调度使用精确范围，必须同时命中种子、目录和技能工作区三个源码入口。Python 覆盖完整能力、沙箱、协议和文档合同，混入其他源码或无法读取差异时走原全量。现有 Node、Mac Bootstrap、Project Constraints、runner、依赖和作业时限保持。
