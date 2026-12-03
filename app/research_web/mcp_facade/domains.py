"""Compatibility re-export; canonical ownership lives in ``app.research_web.datahub.domains``."""

from __future__ import annotations

from ..datahub.domains import (
    DOMAINS,
    AvailabilityStatus,
    BusinessDomain,
    DomainStatus,
    domain,
    domain_availability,
    domain_of,
    domains,
    tools_in,
    validate_domains,
)

__all__ = [
    "DOMAINS",
    "AvailabilityStatus",
    "BusinessDomain",
    "DomainStatus",
    "domain",
    "domain_availability",
    "domain_of",
    "domains",
    "tools_in",
    "validate_domains",
]
