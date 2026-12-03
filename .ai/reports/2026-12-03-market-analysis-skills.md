# 股市分析 Skill 架构复核

目录提供八个可独立采用的研究方法。观察记录可在事件推演与盘中更新间传递。模拟案例检查不同方法在同一问题中的分工。

<!-- architecture-review {"group":"runtime","structure":"unchanged","reason":"Each analysis uses the existing selected native instruction and immutable session snapshot. Market data and document reads use existing session grants.","diagrams":[]} -->

<!-- architecture-review {"group":"capabilities","structure":"unchanged","reason":"Eight independent registrations reuse the existing seed loader, package protocol, and published versions. The documentation index uses the existing skill categories.","diagrams":[]} -->
