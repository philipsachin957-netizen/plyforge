"use client";

import katex from "katex";
import { useMemo } from "react";
import { MotionItem, MotionStagger } from "@/components/MotionPrimitives";

function MathBlock({ tex, display = true }: { tex: string; display?: boolean }) {
  const html = useMemo(
    () =>
      katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
      }),
    [tex, display]
  );
  return <div dangerouslySetInnerHTML={{ __html: html }} className="overflow-x-auto py-1.5" />;
}

const REFERENCES = [
  {
    cite: "Tsai, S. W., & Wu, E. M. (1971)",
    title: "A General Theory of Strength for Anisotropic Materials",
    venue: "Journal of Composite Materials, 5(1), 58–80",
  },
  {
    cite: "Jones, R. M. (1999)",
    title: "Mechanics of Composite Materials (2nd ed.)",
    venue: "Taylor & Francis, Classical Lamination Theory & [A][B][D] Formulation",
  },
  {
    cite: "Deb, K., Pratap, A., Agarwal, S., & Meyarivan, T. (2002)",
    title: "A Fast and Elitist Multiobjective Genetic Algorithm: NSGA-II",
    venue: "IEEE Transactions on Evolutionary Computation, 6(2), 182–197",
  },
];

const TEAM = [
  { name: "Sachin Philip", role: "CLT Physics & Inverse Architecture" },
  { name: "Shashank Reddy S", role: "PyTorch Surrogate & Optimization" },
  { name: "D Kartikeya", role: "Composite Mechanics & Validation" },
  { name: "Harshith CP", role: "3D Visualization & Systems Integration" },
];

export default function AboutPage() {
  return (
    <div className="relative min-h-screen bg-transparent pt-24 pb-24">
      <MotionStagger className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        <MotionItem>
          <header className="border-b border-slate-900/10 dark:border-white/10 pb-8">
            <h1 className="font-serif text-4xl sm:text-6xl text-slate-950 dark:text-zinc-50 tracking-tight">
              Methodology &amp; Governing Mechanics
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 mt-4 max-w-3xl leading-relaxed">
              PlyForge couples exact Classical Lamination Theory (CLT), the tensor-polynomial
              Tsai-Wu first-ply failure criterion, trigonometric PyTorch surrogate modeling, and
              NSGA-II multi-objective evolutionary search.
            </p>
          </header>
        </MotionItem>

        {/* 1. Classical Lamination Theory */}
        <MotionItem>
          <section className="space-y-4">
            <h2 className="font-serif text-2xl sm:text-3xl text-slate-950 dark:text-zinc-50">
              1. Classical Lamination Theory ([A][B][D] Stiffness)
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed max-w-3xl">
              For an orthotropic lamina with reduced stiffness{" "}
              <span className="font-mono text-slate-900 dark:text-zinc-200">[Q]</span> rotated by ply
              orientation <span className="font-mono text-slate-900 dark:text-zinc-200">θ</span>,
              the transformed stiffness{" "}
              <span className="font-mono text-slate-900 dark:text-zinc-200">[Q̄(θ)]</span>{" "}
              integrates across the laminate thickness{" "}
              <span className="font-mono text-slate-900 dark:text-zinc-200">z ∈ [−H/2, H/2]</span>{" "}
              to couple in-plane force resultants{" "}
              <span className="font-mono text-slate-900 dark:text-zinc-200">N</span> and bending
              moments <span className="font-mono text-slate-900 dark:text-zinc-200">M</span> to
              mid-plane strains{" "}
              <span className="font-mono text-slate-900 dark:text-zinc-200">ε⁰</span> and curvatures{" "}
              <span className="font-mono text-slate-900 dark:text-zinc-200">κ</span>:
            </p>
            <div className="glass-panel rounded-md p-6 sm:p-7 text-slate-900 dark:text-zinc-100 space-y-2">
              <MathBlock
                tex={String.raw`\begin{bmatrix} N \\ M \end{bmatrix} = \begin{bmatrix} A & B \\ B & D \end{bmatrix} \begin{bmatrix} \varepsilon^0 \\ \kappa \end{bmatrix}`}
              />
              <MathBlock
                tex={String.raw`A_{ij} = \sum_{k=1}^{n} (\bar{Q}_{ij})_k (z_k - z_{k-1}), \quad B_{ij} = \frac{1}{2}\sum_{k=1}^{n} (\bar{Q}_{ij})_k (z_k^2 - z_{k-1}^2), \quad D_{ij} = \frac{1}{3}\sum_{k=1}^{n} (\bar{Q}_{ij})_k (z_k^3 - z_{k-1}^3)`}
              />
            </div>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed max-w-3xl">
              Enforcing mid-plane symmetry (
              <span className="font-mono text-slate-900 dark:text-zinc-200">
                θ_k = θ_{"{n+1-k}"}
              </span>
              ) drives <span className="font-mono text-slate-900 dark:text-zinc-200">[B] = 0</span>,
              decoupling membrane extension from out-of-plane bending and eliminating thermal cure
              warping.
            </p>
          </section>
        </MotionItem>

        {/* 2. Tsai-Wu Criterion */}
        <MotionItem>
          <section className="space-y-4">
            <h2 className="font-serif text-2xl sm:text-3xl text-slate-950 dark:text-zinc-50">
              2. Tsai-Wu Tensor Failure Criterion &amp; Reserve Factor
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed max-w-3xl">
              Transforming global ply stresses into material principal axes{" "}
              <span className="font-mono text-slate-900 dark:text-zinc-200">
                (σ₁, σ₂, τ₁₂)
              </span>
              , each ply is evaluated against the quadratic Tsai-Wu failure envelope with Tsai-Hahn
              interaction:
            </p>
            <div className="glass-panel rounded-md p-6 sm:p-7 text-slate-900 dark:text-zinc-100 space-y-2">
              <MathBlock
                tex={String.raw`FI = F_1 \sigma_1 + F_2 \sigma_2 + F_{11} \sigma_1^2 + F_{22} \sigma_2^2 + F_{66} \tau_{12}^2 + 2 F_{12} \sigma_1 \sigma_2 < 1.0`}
              />
              <MathBlock
                tex={String.raw`F_1 = \frac{1}{X_t} - \frac{1}{X_c}, \quad F_{11} = \frac{1}{X_t X_c}, \quad F_2 = \frac{1}{Y_t} - \frac{1}{Y_c}, \quad F_{22} = \frac{1}{Y_t Y_c}, \quad F_{66} = \frac{1}{S^2}, \quad F_{12} = -\frac{1}{2}\sqrt{F_{11}F_{22}}`}
              />
            </div>
          </section>
        </MotionItem>

        {/* 3. Trigonometric Surrogate & NSGA-II */}
        <MotionItem>
          <section className="space-y-4">
            <h2 className="font-serif text-2xl sm:text-3xl text-slate-950 dark:text-zinc-50">
              3. Trigonometric Neural Surrogate &amp; NSGA-II Formulation
            </h2>
            <div className="glass-panel rounded-md p-6 sm:p-7 text-slate-900 dark:text-zinc-100">
              <MathBlock
                tex={String.raw`\phi(\theta_k) = \big(\sin\theta_k,\; \cos\theta_k\big), \qquad \min_{\theta} \; \tilde{W}(\theta), \quad \max_{\theta} \; F_{\text{cap}}(\theta, N) \quad \text{s.t. } \max_k FI_k < 1.0`}
              />
            </div>
          </section>
        </MotionItem>

        {/* 4. Academic References */}
        <MotionItem>
          <section className="space-y-4">
            <h2 className="font-serif text-2xl sm:text-3xl text-slate-950 dark:text-zinc-50">
              References
            </h2>
            <div className="glass-panel rounded-md divide-y divide-slate-900/10 dark:divide-white/10 px-6">
              {REFERENCES.map((r) => (
                <div
                  key={r.cite}
                  className="py-4 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-950 dark:text-zinc-100">
                      {r.title}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                      {r.venue}
                    </div>
                  </div>
                  <div className="font-mono text-xs text-amber-700 dark:text-amber-400 shrink-0">
                    {r.cite}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </MotionItem>

        {/* 5. RVCE Team Credits */}
        <MotionItem>
          <section className="space-y-5">
            <h2 className="font-serif text-2xl sm:text-3xl text-slate-950 dark:text-zinc-50">
              RV College of Engineering &mdash; Theme 2: Smart &amp; AI Materials
            </h2>
            <MotionStagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {TEAM.map((member) => (
                <MotionItem key={member.name} className="glass-panel p-5 rounded-md">
                  <div className="font-medium text-slate-950 dark:text-zinc-100">{member.name}</div>
                  <div className="font-mono text-[11px] text-slate-600 dark:text-zinc-400 mt-1">
                    {member.role}
                  </div>
                </MotionItem>
              ))}
            </MotionStagger>
          </section>
        </MotionItem>
      </MotionStagger>
    </div>
  );
}
