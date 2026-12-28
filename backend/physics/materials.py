"""Orthotropic composite lamina material definitions and registry.

All primary mechanical properties are stored in consistent SI base units:
- Moduli & strengths (E1, E2, G12, Xt, Xc, Yt, Yc, S): Pascals (Pa)
- Ply thickness: meters (m)
- Density: kg/m^3
- Compressive strengths (Xc, Yc): positive magnitudes (Pa)
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class CompositeMaterial:
    """Orthotropic unidirectional composite lamina properties."""

    name: str
    material_id: int
    E1: float
    E2: float
    G12: float
    nu12: float
    ply_thickness: float
    density: float
    Xt: float
    Xc: float
    Yt: float
    Yc: float
    S: float
    description: str = ""

    def __post_init__(self) -> None:
        positive_fields = {
            "E1": self.E1,
            "E2": self.E2,
            "G12": self.G12,
            "ply_thickness": self.ply_thickness,
            "density": self.density,
            "Xt": self.Xt,
            "Xc": self.Xc,
            "Yt": self.Yt,
            "Yc": self.Yc,
            "S": self.S,
        }
        for field_name, value in positive_fields.items():
            if value <= 0.0:
                raise ValueError(f"Material property '{field_name}' must be > 0, got {value}.")

        if not (-1.0 < self.nu12 < 1.0):
            raise ValueError(f"Major Poisson's ratio nu12 out of physical bounds: {self.nu12}")

        nu21 = self.nu12 * (self.E2 / self.E1)
        if 1.0 - self.nu12 * nu21 <= 0.0:
            raise ValueError(
                f"Material violates positive-definite stiffness stability (1 - nu12*nu21 <= 0): "
                f"nu12={self.nu12}, nu21={nu21}"
            )

    @property
    def nu21(self) -> float:
        """Minor Poisson's ratio computed via orthotropic reciprocity."""
        return self.nu12 * (self.E2 / self.E1)

    @property
    def areal_density(self) -> float:
        """Mass per unit area of a single ply (kg/m^2)."""
        return self.density * self.ply_thickness

    @classmethod
    def from_engineering_units(
        cls,
        *,
        name: str,
        E1_gpa: float,
        E2_gpa: float,
        G12_gpa: float,
        nu12: float,
        ply_thickness_mm: float,
        density_kg_m3: float,
        Xt_mpa: float,
        Xc_mpa: float,
        Yt_mpa: float,
        Yc_mpa: float,
        S_mpa: float,
        material_id: int = -1,
        description: str = "User-defined custom composite material",
    ) -> CompositeMaterial:
        """Construct a CompositeMaterial from common engineering units (GPa, MPa, mm)."""
        return cls(
            name=name,
            material_id=material_id,
            E1=E1_gpa * 1.0e9,
            E2=E2_gpa * 1.0e9,
            G12=G12_gpa * 1.0e9,
            nu12=nu12,
            ply_thickness=ply_thickness_mm * 1.0e-3,
            density=density_kg_m3,
            Xt=Xt_mpa * 1.0e6,
            Xc=Xc_mpa * 1.0e6,
            Yt=Yt_mpa * 1.0e6,
            Yc=Yc_mpa * 1.0e6,
            S=S_mpa * 1.0e6,
            description=description,
        )


# Standard benchmark aerospace Carbon/Epoxy (Tsai & Hahn / Jones)
T300_5208 = CompositeMaterial(
    name="T300/5208 Carbon/Epoxy",
    material_id=0,
    E1=181.0e9,
    E2=10.3e9,
    G12=7.17e9,
    nu12=0.28,
    ply_thickness=0.125e-3,
    density=1600.0,
    Xt=1500.0e6,
    Xc=1500.0e6,
    Yt=40.0e6,
    Yc=246.0e6,
    S=68.0e6,
    description="High-strength aerospace Carbon/Epoxy prepreg (T300/5208).",
)

# Standard industrial E-Glass/Epoxy (Scotchply 1002 / Tsai & Hahn)
E_GLASS_EPOXY = CompositeMaterial(
    name="E-Glass/Epoxy",
    material_id=1,
    E1=38.6e9,
    E2=8.27e9,
    G12=4.14e9,
    nu12=0.26,
    ply_thickness=0.125e-3,
    density=1800.0,
    Xt=1062.0e6,
    Xc=610.0e6,
    Yt=31.0e6,
    Yc=118.0e6,
    S=72.0e6,
    description="Cost-effective structural E-Glass/Epoxy unidirectional prepreg.",
)

MATERIALS: dict[str, CompositeMaterial] = {
    "T300/5208": T300_5208,
    "t300_5208": T300_5208,
    "carbon_epoxy": T300_5208,
    "E-Glass/Epoxy": E_GLASS_EPOXY,
    "e_glass_epoxy": E_GLASS_EPOXY,
    "e_glass": E_GLASS_EPOXY,
}

MATERIALS_BY_ID: dict[int, CompositeMaterial] = {
    T300_5208.material_id: T300_5208,
    E_GLASS_EPOXY.material_id: E_GLASS_EPOXY,
}


def get_material(identifier: str | int) -> CompositeMaterial:
    """Resolve a built-in material by name, alias, or integer material_id."""
    if isinstance(identifier, int):
        if identifier in MATERIALS_BY_ID:
            return MATERIALS_BY_ID[identifier]
        raise KeyError(f"Unknown material_id: {identifier}")

    normalized = identifier.strip()
    if normalized in MATERIALS:
        return MATERIALS[normalized]
    lower_map = {k.lower(): v for k, v in MATERIALS.items()}
    if normalized.lower() in lower_map:
        return lower_map[normalized.lower()]
    raise KeyError(f"Unknown material '{identifier}'. Available: ['T300/5208', 'E-Glass/Epoxy']")


def create_custom_material(
    *,
    name: str,
    E1: float,
    E2: float,
    G12: float,
    nu12: float,
    ply_thickness: float,
    density: float,
    Xt: float,
    Xc: float,
    Yt: float,
    Yc: float,
    S: float,
    material_id: int = -1,
    description: str = "Custom user-defined orthotropic lamina",
) -> CompositeMaterial:
    """Create and validate a custom user-defined CompositeMaterial (in SI units)."""
    return CompositeMaterial(
        name=name,
        material_id=material_id,
        E1=E1,
        E2=E2,
        G12=G12,
        nu12=nu12,
        ply_thickness=ply_thickness,
        density=density,
        Xt=Xt,
        Xc=Xc,
        Yt=Yt,
        Yc=Yc,
        S=S,
        description=description,
    )
