"""Research text classification and CITIC/SW industry tagging via RWB industry snapshots."""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field

from core.observability import get_logger

log = get_logger(__name__)

_CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "company_research": ("财报", "季报", "年报", "归母净利", "营收", "毛利率", "订单", "产能"),
    "industry_research": ("产业链", "景气度", "渗透率", "出货量", "供给", "需求", "装机"),
    "macro_strategy": ("GDP", "CPI", "PMI", "降息", "美联储", "FOMC", "流动性", "汇率", "国债"),
    "meeting_note": ("电话会", "纪要", "调研", "路演", "交流", "Q&A"),
    "quant_factor": ("因子", "回测", "IC", "夏普", "拥挤度", "动量", "波动率"),
}

_INDUSTRY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "电子": ("半导体", "芯片", "晶圆", "存储", "HBM", "光刻", "消费电子"),
    "计算机": ("AI", "大模型", "算力", "软件", "云计算", "服务器"),
    "食品饮料": ("白酒", "茅台", "批价", "乳制品", "啤酒", "饮料"),
    "医药生物": ("创新药", "CXO", "临床", "管线", "医疗器械", "集采"),
    "电力设备及新能源": ("光伏", "锂电", "储能", "风电", "电网", "特高压"),
    "非银行金融": ("券商", "保险", "资管", "两融"),
    "银行": ("息差", "不良率", "城商行", "存款"),
    "有色金属": ("黄金", "铜", "铝", "稀土", "锂矿"),
}

_CODE_RE = re.compile(r"\b([036][0-9]{5}(?:\.(?:SH|SZ))?|0?[0-9]{4}\.HK)\b", re.IGNORECASE)


@dataclass(frozen=True)
class ClassificationResult:
    category: str
    industries: list[str] = field(default_factory=list)
    detected_codes: list[str] = field(default_factory=list)
    wiki_template: str = "source_note"


def classify_research_text(
    text: str,
    *,
    industry_lookup: Callable[[str], str | None] | None = None,
) -> ClassificationResult:
    """Classify research text and map codes to industries using an RWB lookup callback."""
    normalized = text.strip()
    scores = {
        cat: sum(1 for kw in keywords if kw.lower() in normalized.lower())
        for cat, keywords in _CATEGORY_KEYWORDS.items()
    }
    best_cat = max(scores, key=lambda key: scores[key])
    category = best_cat if scores[best_cat] > 0 else "general_research"

    codes = list(dict.fromkeys(_CODE_RE.findall(normalized)))
    industries: list[str] = []
    if industry_lookup is not None:
        for code in codes:
            resolved = industry_lookup(code)
            if resolved and resolved not in industries:
                industries.append(resolved)
    for ind, keywords in _INDUSTRY_KEYWORDS.items():
        if any(kw.lower() in normalized.lower() for kw in keywords) and ind not in industries:
            industries.append(ind)

    template_map = {
        "company_research": "company_onepager",
        "industry_research": "industry_chain",
        "macro_strategy": "pricing_framework",
        "meeting_note": "company_changes_divergence",
    }
    wiki_template = template_map.get(category, "source_note")
    log.info(
        "skill_kb_classify_completed",
        category=category,
        industries=len(industries),
        codes=len(codes),
    )
    return ClassificationResult(
        category=category,
        industries=industries,
        detected_codes=codes,
        wiki_template=wiki_template,
    )
