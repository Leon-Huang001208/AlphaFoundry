# RWB 技能分类与投资大师视角

宿主 macOS Mac mini。任务类型为 Web 功能开发。源码验收范围为目录分类、真实原生发现、版本资源读回和文档。

<!-- architecture-review {"group":"capabilities","structure":"unchanged","reason":"投资大师以现有内置种子发布为不可变 Skill 版本，复用目录、版本与会话资源快照。","diagrams":[]} -->
<!-- architecture-review {"group":"runtime","structure":"unchanged","reason":"既有 DSH 技能加载及 macOS 沙箱读取已选 Skill 的会话资源，无新增执行器或工具。","diagrams":[]} -->
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"技能列表和详情共用目录准入状态，复用现有能力中心分类和状态筛选。","diagrams":[]} -->
<!-- architecture-review {"group":"automations","structure":"unchanged","reason":"能力中心显示的技能状态跟随服务端准入，原日程与研究 Bot 执行仍各自重验锁定版本。","diagrams":[]} -->

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"既有 Mac Bootstrap 安装作业在原 wheel 核验步骤检查投资大师资源，并为种子和资源加上准确触发路径。","diagrams":[]} -->

投资大师运行包保留原稿方法、案例、引语和直接使用的引用资料。案例中的历史出处供核对，实时事实需要用户材料或当前授权数据。工作台快览区分数据或模型工具未就绪、场景专用和有限可用。

本轮针对目录、Host、固定 DSH、macOS 沙箱及前端执行范围内检查。真实模型推理、常驻服务切换及 Windows／Linux 原生验收单列。

Mac Bootstrap run `46383741966` 的旧候选在实际 Native 取消顺序测试中失败，首次 `otool` 扫描超过 5 秒。模拟 6 秒扫描复现原拒绝，修复把链接扫描上限调整到 15 秒，超过上限继续拒绝。Python 启动探测和脚本执行时限独立。
