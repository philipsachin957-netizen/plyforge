"""ReportLab PDF Engineering Report generator for PlyForge composite laminates."""

from __future__ import annotations

import io
from datetime import datetime, timezone
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _fmt_matrix_table(title: str, matrix: list[list[float]], unit: str) -> list[Any]:
    """Build a styled ReportLab flowable block for a 3x3 [A], [B], or [D] matrix."""
    styles = getSampleStyleSheet()
    heading = Paragraph(f"<b>{title}</b> ({unit})", styles["Normal"])
    rows = [[f"{val:.4e}" for val in row] for row in matrix]
    tbl = Table(rows, colWidths=[45 * mm, 45 * mm, 45 * mm])
    tbl.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                ("ALIGN", (0, 0), (-1, -1), "RIGHT"),
                ("FONTNAME", (0, 0), (-1, -1), "Courier"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return [heading, Spacer(1, 2 * mm), tbl, Spacer(1, 4 * mm)]


def generate_engineering_pdf(report_data: dict[str, Any]) -> bytes:
    """Generate a downloadable PDF Engineering Report from optimization/CLT results."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title="PlyForge Composite Laminate Engineering Report",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "PlyForgeTitle",
        parent=styles["Heading1"],
        fontSize=17,
        leading=21,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "PlyForgeSubtitle",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=colors.HexColor("#475569"),
        spaceAfter=10,
    )
    section_style = ParagraphStyle(
        "PlyForgeSection",
        parent=styles["Heading2"],
        fontSize=12,
        leading=15,
        textColor=colors.HexColor("#0F172A"),
        spaceBefore=8,
        spaceAfter=5,
    )

    knee = report_data["knee_point"]
    mat = report_data["material"]
    loads = report_data["loads"]
    abd = report_data["abd_matrices"]
    ply_table = report_data["ply_table"]
    baseline = report_data.get("baseline_comparison")
    solver_mode = report_data.get("solver_mode", "exact_clt")
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    story: list[Any] = [
        Paragraph("PLYFORGE — Composite Laminate Engineering Report", title_style),
        Paragraph(
            f"RV College of Engineering — Theme 2: Smart &amp; AI Materials &nbsp;|&nbsp; "
            f"Generated: {generated_at} &nbsp;|&nbsp; Solver: <b>{solver_mode}</b>",
            subtitle_style,
        ),
    ]

    # 1. Design Summary & Load Envelope
    story.append(Paragraph("1. Optimal Laminate Specification &amp; Load Envelope", section_style))
    summary_rows = [
        ["Parameter", "Value", "Parameter", "Value"],
        ["Material System", str(mat["name"]), "Layup Notation", str(knee["layup_notation"])],
        ["Ply Count", f"{knee['num_plies']} plies", "Total Thickness", f"{knee['total_thickness_mm']} mm"],
        ["Areal Density", f"{knee['areal_density_kg_m2']} kg/m²", "Normalized Weight", f"{knee['normalized_weight']}"],
        [
            "Failure Load Capacity",
            f"{knee['failure_load_capacity_kn_m']} kN/m",
            "Max Tsai-Wu Index",
            f"{knee['max_tsai_wu']}",
        ],
        [
            "Reserve Factor (FPF)",
            f"{knee['reserve_factor']}",
            "Effective Ex / Ey / Gxy",
            f"{knee['effective_Ex_gpa']} / {knee['effective_Ey_gpa']} / {knee['effective_Gxy_gpa']} GPa",
        ],
        [
            "In-Plane Loads (Nx, Ny, Nxy)",
            f"{loads['Nx']/1e3:.2f}, {loads['Ny']/1e3:.2f}, {loads['Nxy']/1e3:.2f} kN/m",
            "Moments (Mx, My, Mxy)",
            f"{loads['Mx']:.2f}, {loads['My']:.2f}, {loads['Mxy']:.2f} N·m/m",
        ],
    ]
    summary_tbl = Table(summary_rows, colWidths=[43 * mm, 46 * mm, 43 * mm, 46 * mm])
    summary_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTNAME", (0, 1), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 1), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.extend([summary_tbl, Spacer(1, 3 * mm)])
    story.append(
        Paragraph(
            f"<b>Full Stacking Sequence (bottom → top):</b> {knee['layup']}",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 5 * mm))

    # 2. Quasi-Isotropic Baseline Comparison
    if baseline:
        story.append(Paragraph("2. Quasi-Isotropic Baseline Comparison", section_style))
        comp_rows = [
            ["Metric", "AI Optimal (Knee Point)", "Quasi-Isotropic Baseline", "Delta / Gain"],
            [
                "Stacking Sequence",
                str(knee["layup_notation"]),
                str(baseline["baseline_layup_notation"]),
                f"{knee['num_plies']} vs {baseline['baseline_num_plies']} plies",
            ],
            [
                "Normalized Weight",
                f"{knee['normalized_weight']}",
                f"{baseline['baseline_normalized_weight']}",
                f"{baseline['weight_savings_pct']:+.2f}% savings",
            ],
            [
                "Failure Load Capacity",
                f"{knee['failure_load_capacity_kn_m']} kN/m",
                f"{baseline['baseline_failure_load_capacity_kn_m']} kN/m",
                f"{baseline['failure_load_gain_pct']:+.2f}%",
            ],
            [
                "Load-to-Weight Ratio",
                f"{baseline['knee_load_to_weight_ratio_kn_m_per_kg']} kN·m/kg",
                f"{baseline['baseline_load_to_weight_ratio_kn_m_per_kg']} kN·m/kg",
                f"{baseline['load_to_weight_gain_pct']:+.2f}%",
            ],
        ]
        comp_tbl = Table(comp_rows, colWidths=[42 * mm, 46 * mm, 46 * mm, 44 * mm])
        comp_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.extend([comp_tbl, Spacer(1, 5 * mm)])

    # 3. [A], [B], [D] Stiffness Matrices
    story.append(Paragraph("3. Classical Lamination Theory Stiffness Matrices", section_style))
    story.extend(_fmt_matrix_table("[A] Extensional Stiffness Matrix", abd["A"], "N/m"))
    story.extend(_fmt_matrix_table("[B] Coupling Stiffness Matrix", abd["B"], "N"))
    story.extend(_fmt_matrix_table("[D] Bending Stiffness Matrix", abd["D"], "N·m"))

    # 4. Ply-by-Ply Stress & Tsai-Wu Table
    story.append(Paragraph("4. Ply-by-Ply Local Stress &amp; Tsai-Wu Failure Analysis", section_style))
    ply_rows = [
        ["Ply", "Angle (°)", "z_mid (mm)", "σ₁ (MPa)", "σ₂ (MPa)", "τ₁₂ (MPa)", "Tsai-Wu", "RF", "Status"]
    ]
    for row in ply_table:
        rf_str = f"{row['reserve_factor']:.2f}" if row["reserve_factor"] is not None else "∞"
        ply_rows.append(
            [
                str(row["ply_number"]),
                str(row["angle_deg"]),
                f"{row['z_mid_mm']:.3f}",
                f"{row['sigma_1_mpa']:.2f}",
                f"{row['sigma_2_mpa']:.2f}",
                f"{row['tau_12_mpa']:.2f}",
                f"{row['tsai_wu_index']:.4f}",
                rf_str,
                str(row["status"]),
            ]
        )

    ply_tbl = Table(
        ply_rows,
        colWidths=[12 * mm, 16 * mm, 21 * mm, 22 * mm, 22 * mm, 22 * mm, 22 * mm, 18 * mm, 23 * mm],
        repeatRows=1,
    )
    ply_style = [
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("ALIGN", (0, 0), (-1, -1), "RIGHT"),
        ("ALIGN", (8, 0), (8, -1), "CENTER"),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]
    for idx, row in enumerate(ply_table, start=1):
        if row["status"] == "FAIL":
            ply_style.append(("TEXTCOLOR", (8, idx), (8, idx), colors.HexColor("#DC2626")))
            ply_style.append(("FONTNAME", (8, idx), (8, idx), "Helvetica-Bold"))
        elif row["status"] == "CRITICAL":
            ply_style.append(("TEXTCOLOR", (8, idx), (8, idx), colors.HexColor("#D97706")))
            ply_style.append(("FONTNAME", (8, idx), (8, idx), "Helvetica-Bold"))
        else:
            ply_style.append(("TEXTCOLOR", (8, idx), (8, idx), colors.HexColor("#059669")))
    ply_tbl.setStyle(TableStyle(ply_style))
    story.append(ply_tbl)

    doc.build(story)
    return buffer.getvalue()
