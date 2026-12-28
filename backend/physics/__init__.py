"""Physics engines for Classical Lamination Theory and composite mechanics."""

from backend.physics.materials import (
    CompositeMaterial,
    E_GLASS_EPOXY,
    MATERIALS,
    T300_5208,
    create_custom_material,
    get_material,
)

__all__ = [
    "CompositeMaterial",
    "E_GLASS_EPOXY",
    "MATERIALS",
    "T300_5208",
    "create_custom_material",
    "get_material",
]
