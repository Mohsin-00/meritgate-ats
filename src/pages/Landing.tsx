import { ArrowRight, CheckCircle2, ChevronRight, Eye, EyeOff, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { navigate } from '../lib/router.tsx';
import { useApi } from '../lib/useApi.ts';
import type { PublicJob } from '../types/ats.ts';
import { RadialGauge } from '../ui/charts.tsx';
import { AnimatedNumber, RevealSection, SlidingTabs } from '../ui/motion.tsx';
import { PublicLayout } from './PublicLayout.tsx';

const WORKFLOW_STEPS = [
  {
    id: 'vault',
    tab: '01. Blind CV Intake',
    kicker: 'PII Vault Isolation',
    title: 'Screen competencies without identity bias',
    description:
      'Resumes automatically isolate personal details into an HR-only vault while generating an anonymous CAND-XXXX profile scored strictly against Job Specification skills.',
    points: [
      'Redacts name, email, phone, university, and graduation year',
      'Computes transparent Job Specification skill overlap',
      'Prevents affinity bias at the first screening gate',
    ],
  },
  {
    id: 'bars',
    tab: '02. Standardized BARS',
    kicker: 'Independent Panel Evaluation',
    title: 'Anchor every score to observable behavior',
    description:
      'Every interviewer asks identical Job Description prompts in fixed sequence and assigns 1–3–5 Behaviorally Anchored ratings independently before viewing peer scores.',
    points: [
      'Candidates get the same script enforced across every candidate',
      'Peer ratings remain sealed until independent submission',
      'Mandatory behavioral evidence logged per competency',
    ],
  },
  {
    id: 'calibration',
    tab: '03. Bias Calibration',
    kicker: 'Audited Offer Sign-Off',
    title: 'Surface rater drift before final selection',
    description:
      'Statistical calibration detects Central Tendency, Halo/Horn spreads, and Leniency outliers automatically before HR Admin unblinds identity for final sign-off.',
    points: [
      'Highlights divergence across Q1–Q4 on grouped BARS charts',
      'Controlled PII reveal gated behind HR Admin authorization',
      'Written hiring rationale recorded on every decision',
    ],
  },
] as const;

const HERO_PREVIEW_GATES = [
  {
    label: 'Gate 01 · Blind Vault',
    code: 'CAND-8419',
    status: 'PII Isolated',
    metricLabel: 'Skill match',
    metricValue: 92,
    detail: 'TypeScript · React · PostgreSQL · CI/CD',
  },
  {
    label: 'Gate 02 · BARS Panel',
    code: 'CAND-8419',
    status: 'Independent Scores Sealed',
    metricLabel: 'Panel BARS Mean',
    metricValue: 88,
    detail: 'Q1–Q4 anchored against 1–3–5 behavioral rubrics',
  },
  {
    label: 'Gate 03 · HR Calibration',
    code: 'CAND-8419',
    status: 'Panel Scores Aligned',
    metricLabel: 'Panel Agreement',
    metricValue: 96,
    detail: 'Halo & Central Tendency verified before PII reveal',
  },
];

export function Landing() {
  const { data } = useApi<{ jobs: PublicJob[] }>('/public/jobs');
  const jobs = data?.jobs ?? [];
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [heroGateIdx, setHeroGateIdx] = useState(0);
  const [flowNodeIdx, setFlowNodeIdx] = useState(0);
  const [liveMaskActive, setLiveMaskActive] = useState(true);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroGateIdx((prev) => (prev + 1) % HERO_PREVIEW_GATES.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const flowTimer = window.setInterval(() => {
      setFlowNodeIdx((prev) => (prev + 1) % 4);
    }, 2200);
    return () => window.clearInterval(flowTimer);
  }, []);

  const currentStep = WORKFLOW_STEPS[activeStepIdx];
  const currentHeroGate = HERO_PREVIEW_GATES[heroGateIdx];

  return (
    <PublicLayout>
      <main id="top">
        {/* Section 1: Architectural Hero with Interactive Live Gate Showcase */}
        <section className="relative overflow-hidden border-b border-line bg-architectural-grid">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 right-0 w-[540px] h-[540px] rounded-full bg-[#059669]/[0.09] blur-3xl animate-aura-drift"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 -left-16 w-[380px] h-[380px] rounded-full bg-[#D97706]/[0.06] blur-3xl animate-aura-drift"
            style={{ animationDelay: '-5s' }}
          />
          <div className="max-w-[1240px] mx-auto px-6 sm:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center relative">
            <div className="lg:col-span-7 space-y-7">
              <div className="space-y-4">
                <p
                  className="text-xs font-semibold text-brand tracking-wide animate-fade-slide-up"
                  style={{ animationDelay: '40ms' }}
                >
                  Structured selection · Identity hidden until scoring is done
                </p>
                <h1
                  className="font-display font-bold tracking-tight text-ink leading-[1.06] animate-fade-slide-up"
                  style={{
                    fontSize: 'clamp(2.35rem, 4.2vw, 3.65rem)',
                    textWrap: 'balance',
                    animationDelay: '110ms',
                  }}
                >
                  Hire engineering talent by verified skill, not gut feel.
                </h1>
                <p
                  className="text-base text-soft leading-relaxed max-w-xl animate-fade-slide-up"
                  style={{ animationDelay: '180ms' }}
                >
                  MeritGate separates personal identifiers from technical evidence, enforces
                  standardized BARS interviews, and tracks panel scoring alignment before final
                  offer sign-off.
                </p>
              </div>

              <div
                className="flex flex-wrap items-center gap-4 pt-1 animate-fade-slide-up"
                style={{ animationDelay: '240ms' }}
              >
                <button
                  type="button"
                  onClick={() => navigate('/careers')}
                  className="btn-sheen group inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 whitespace-nowrap shadow-sm"
                >
                  Browse Open Roles
                  <ArrowRight
                    className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/resume-checker')}
                  className="px-5 py-3.5 text-sm font-medium text-ink bg-surface border border-line rounded-xl hover:border-mark transition-colors whitespace-nowrap"
                >
                  Check My Resume Free
                </button>
              </div>
            </div>

            {/* Dark Carbon Interactive Gate Preview (Native Dark Radial Gauge + Live Progress Sweep) */}
            <div className="lg:col-span-5 animate-scale-in">
              <div className="bg-[#111113] text-white border border-zinc-800 rounded-3xl p-7 sm:p-8 space-y-6 shadow-2xl animate-subtle-float card-glass-dark">
                <div className="relative flex items-center justify-between gap-2 border-b border-zinc-800 pb-4">
                  <div
                    key={`prog-${heroGateIdx}`}
                    className="absolute bottom-[-1px] left-0 right-0 h-[2px] bg-emerald-700 animate-progress-sweep rounded-full"
                  />
                  <div className="space-y-0.5">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#34D399]">
                      <span className="relative flex h-2 w-2" aria-hidden="true">
                        <span className="animate-signal-pulse absolute inline-flex h-full w-full rounded-full bg-[#34D399]" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-[#34D399]" />
                      </span>
                      Selection Gate Preview
                    </span>
                    <p className="font-mono text-sm font-bold text-white">
                      {currentHeroGate.code}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {HERO_PREVIEW_GATES.map((g, idx) => (
                      <button
                        key={g.label}
                        type="button"
                        aria-label={`Preview ${g.label}`}
                        onClick={() => setHeroGateIdx(idx)}
                        className={`h-2 rounded-full transition-all duration-300 ${
                          heroGateIdx === idx
                            ? 'w-7 bg-[#059669]'
                            : 'w-2 bg-zinc-700 hover:bg-hover0'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div key={heroGateIdx} className="space-y-5 animate-fade-slide-up">
                  <div className="flex items-center justify-between gap-4 bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
                    <div className="space-y-1 min-w-0">
                      <span className="text-xs text-zinc-400 block">
                        {currentHeroGate.label}
                      </span>
                      <p className="font-display text-base font-bold text-white">
                        {currentHeroGate.status}
                      </p>
                      <p className="text-xs text-zinc-400 pt-1 leading-relaxed">
                        {currentHeroGate.detail}
                      </p>
                    </div>
                    <RadialGauge
                      onDark
                      size={64}
                      value={currentHeroGate.metricValue}
                      text={`${currentHeroGate.metricValue}%`}
                      label={currentHeroGate.metricLabel}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                    <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 transition-transform duration-200 hover:-translate-y-0.5 hover:border-zinc-700">
                      <span className="text-zinc-400 block">Name</span>
                      <span className="font-mono text-[#34D399] font-semibold mt-0.5 block">
                        [MASKED]
                      </span>
                    </div>
                    <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 transition-transform duration-200 hover:-translate-y-0.5 hover:border-zinc-700">
                      <span className="text-zinc-400 block">School</span>
                      <span className="font-mono text-[#34D399] font-semibold mt-0.5 block">
                        [MASKED]
                      </span>
                    </div>
                    <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 transition-transform duration-200 hover:-translate-y-0.5 hover:border-zinc-700">
                      <span className="text-zinc-400 block">BARS</span>
                      <span className="font-mono text-amber-400 font-semibold mt-0.5 block">
                        1–3–5
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="max-w-[1240px] mx-auto px-6 sm:px-8 py-16 lg:py-24 space-y-28">
          {/* Section 2: Interactive 3-Step Workflow Switcher */}
          <RevealSection>
            <section id="workflow" className="space-y-10">
              <div className="flex flex-wrap items-end justify-between gap-6">
                <div className="space-y-1.5 max-w-xl">
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                    How MeritGate Works
                  </h2>
                  <p className="text-sm text-soft">
                    Explore each screening stage and test live identity masking interactively.
                  </p>
                </div>

                <SlidingTabs<'vault' | 'bars' | 'calibration'>
                  ariaLabel="Workflow steps"
                  activeKey={currentStep.id}
                  onChange={(stepId) => {
                    const idx = WORKFLOW_STEPS.findIndex((s) => s.id === stepId);
                    if (idx >= 0) setActiveStepIdx(idx);
                  }}
                  items={WORKFLOW_STEPS.map((step) => ({
                    key: step.id,
                    label: step.tab,
                  }))}
                />
              </div>

              {/* Animated 4-Stage Pipeline Flow Connector */}
              <div
                aria-label="Selection pipeline flow"
                className="bg-surface border border-line rounded-2xl px-6 py-5"
              >
                <div className="grid grid-cols-2 lg:grid-cols-[auto_1fr_auto_1fr_auto_1fr_auto] items-center gap-3">
                  {[
                    { code: '01', title: 'Blind Intake', sub: 'PII Isolated' },
                    { code: '02', title: 'Skill Match', sub: 'Required skills' },
                    { code: '03', title: 'BARS Panel', sub: '1–3–5 Script' },
                    { code: '04', title: 'Final Offer', sub: 'Audited Reveal' },
                  ].map((node, idx) => {
                    const isActiveNode = flowNodeIdx === idx;
                    return (
                      <Fragment key={node.code}>
                        <div
                          className={`flex items-center gap-3 min-w-0 rounded-xl px-2.5 py-2 transition-all duration-300 ${
                            isActiveNode ? 'bg-brand-soft translate-y-[-1px]' : ''
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-xl font-mono text-xs font-bold flex items-center justify-center shrink-0 transition-all duration-300 ${
                              isActiveNode
                                ? 'bg-emerald-700 text-white shadow-sm scale-105'
                                : 'bg-brand-soft border border-mark/30 text-brand'
                            }`}
                          >
                            {node.code}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink">
                              {node.title}
                            </p>
                            <p className="text-[11px] text-muted">{node.sub}</p>
                          </div>
                        </div>
                        {idx < 3 && (
                          <div className="hidden lg:flex items-center justify-center" aria-hidden="true">
                            <svg viewBox="0 0 80 12" className="w-full h-3 overflow-visible">
                              <line
                                x1="2"
                                y1="6"
                                x2="78"
                                y2="6"
                                stroke="#059669"
                                strokeWidth="2"
                                strokeLinecap="round"
                                className="animate-flow-dash"
                              />
                            </svg>
                          </div>
                        )}
                      </Fragment>
                    );
                  })}
                </div>
              </div>

              <div
                key={currentStep.id}
                className="bg-surface border border-line rounded-3xl p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center animate-fade-slide-up"
              >
                <div className="lg:col-span-6 space-y-6">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-brand">
                      {currentStep.kicker}
                    </p>
                    <h3 className="font-display text-2xl font-bold text-ink">
                      {currentStep.title}
                    </h3>
                    <p className="text-sm text-soft leading-relaxed">
                      {currentStep.description}
                    </p>
                  </div>

                  <ul className="space-y-3 pt-4 border-t border-line-soft">
                    {currentStep.points.map((point) => (
                      <li
                        key={point}
                        className="flex items-start gap-2.5 text-sm text-ink"
                      >
                        <CheckCircle2
                          className="w-4 h-4 text-brand shrink-0 mt-1"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Clean Interactive Diagram Surface (Zero Nested Box Clutter) */}
                <div className="lg:col-span-6 lg:border-l lg:border-line-soft lg:pl-10 space-y-5">
                  {currentStep.id === 'vault' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                          <EyeOff className="w-4 h-4 text-brand" aria-hidden="true" />
                          Interactive PII Redaction Preview
                        </span>
                        <button
                          type="button"
                          onClick={() => setLiveMaskActive((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand bg-brand-soft border border-mark/30 rounded-lg hover:bg-mark/20 transition-colors whitespace-nowrap"
                        >
                          {liveMaskActive ? (
                            <>
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              Show Raw CV
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                              Apply Blind Mask
                            </>
                          )}
                        </button>
                      </div>

                      <div className="bg-[#111113] text-zinc-100 rounded-2xl p-5 font-mono text-xs space-y-2 leading-relaxed">
                        <div className="flex items-center justify-between text-zinc-400 border-b border-zinc-800 pb-2 mb-2">
                          <span>Candidate Dossier</span>
                          <span
                            key={`badge-${liveMaskActive}`}
                            className={`animate-fade-slide-up ${
                              liveMaskActive ? 'text-[#34D399]' : 'text-amber-400'
                            }`}
                          >
                            {liveMaskActive ? 'Blinded View' : 'Unmasked Raw CV'}
                          </span>
                        </div>
                        <p>
                          <span className="text-zinc-400">Name: </span>
                          <span
                            key={`name-${liveMaskActive}`}
                            className={`inline-block animate-fade-slide-up ${
                              liveMaskActive
                                ? 'text-[#34D399] font-semibold'
                                : 'text-white'
                            }`}
                          >
                            {liveMaskActive ? '[CAND-8419 · MASKED]' : 'Bilal Ahmed'}
                          </span>
                        </p>
                        <p>
                          <span className="text-zinc-400">Contact: </span>
                          <span
                            key={`contact-${liveMaskActive}`}
                            className={`inline-block animate-fade-slide-up ${
                              liveMaskActive
                                ? 'text-[#34D399] font-semibold'
                                : 'text-white'
                            }`}
                          >
                            {liveMaskActive
                              ? '[EMAIL & PHONE ISOLATED]'
                              : 'bilal@example.com · +92-300-5550192'}
                          </span>
                        </p>
                        <p>
                          <span className="text-zinc-400">Education: </span>
                          <span
                            key={`edu-${liveMaskActive}`}
                            className={`inline-block animate-fade-slide-up ${
                              liveMaskActive
                                ? 'text-[#34D399] font-semibold'
                                : 'text-white'
                            }`}
                          >
                            {liveMaskActive
                              ? 'BS Software Engineering ([INSTITUTION MASKED])'
                              : 'BS Software Engineering, FAST-NUCES (2023)'}
                          </span>
                        </p>
                        <p className="pt-1 text-zinc-300">
                          <span className="text-zinc-400">Skills: </span>
                          React · TypeScript · Node.js · PostgreSQL (92% match)
                        </p>
                      </div>
                    </div>
                  )}

                  {currentStep.id === 'bars' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                          <SlidersHorizontal
                            className="w-4 h-4 text-brand"
                            aria-hidden="true"
                          />
                          BARS 1–3–5 Anchored Calibration
                        </span>
                        <span className="font-mono text-warn font-semibold">
                          Fixed Prompt Order
                        </span>
                      </div>
                      <div className="space-y-4">
                        {[
                          { label: 'Q1 · Job Knowledge', width: '92%', score: '4.6 / 5' },
                          { label: 'Q2 · Behavioral', width: '84%', score: '4.2 / 5' },
                          { label: 'Q3 · Situational', width: '88%', score: '4.4 / 5' },
                          { label: 'Q4 · Willingness', width: '90%', score: '4.5 / 5' },
                        ].map((bar, idx) => (
                          <div key={bar.label} className="space-y-1.5">
                            <div className="flex justify-between text-xs">
                              <span className="font-medium text-ink">
                                {bar.label}
                              </span>
                              <span className="font-mono font-semibold text-brand tabular-nums">
                                {bar.score}
                              </span>
                            </div>
                            <div className="h-2 bg-sunken rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-700 rounded-full animate-bar-grow"
                                style={{
                                  width: bar.width,
                                  animationDelay: `${idx * 80}ms`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {currentStep.id === 'calibration' && (
                    <div className="space-y-5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                          <ShieldCheck
                            className="w-4 h-4 text-brand"
                            aria-hidden="true"
                          />
                          Statistical Rater Drift Guardrails
                        </span>
                        <span className="font-mono text-brand font-semibold">
                          Audit Active
                        </span>
                      </div>
                      <div className="divide-y divide-line-soft border-y border-line-soft text-xs">
                        <div className="py-3 flex items-center justify-between">
                          <span className="font-medium text-ink">
                            Halo / Horn Spread Check
                          </span>
                          <span className="font-mono font-semibold text-brand">
                            Flags ≥ 1.25 pt divergence
                          </span>
                        </div>
                        <div className="py-3 flex items-center justify-between">
                          <span className="font-medium text-ink">
                            Central Tendency Detection
                          </span>
                          <span className="font-mono font-semibold text-warn">
                            Flags flat midpoint clustering
                          </span>
                        </div>
                        <div className="py-3 flex items-center justify-between">
                          <span className="font-medium text-ink">
                            Human Offer Justification
                          </span>
                          <span className="font-mono font-semibold text-ink">
                            Mandatory written sign-off
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          </RevealSection>

          {/* Section 3: Graphical Impact Chart + Animated Outcomes */}
          <RevealSection delayMs={60}>
            <section
              id="impact"
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"
            >
              <div className="lg:col-span-7 bg-surface border border-line rounded-2xl p-7 sm:p-8">
                <h3 className="font-display text-lg font-bold text-ink">What the system enforces</h3>
                <dl className="mt-4 divide-y divide-line-soft text-sm">
                  {[
                    ['Blind first review', 'Names, contacts, schools and years are removed on the server before anyone reviews.'],
                    ['Same questions for everyone', 'The interview script locks once the first candidate has been scored.'],
                    ['Sealed scoring', 'Panelists cannot see each other’s ratings until they submit their own.'],
                    ['Explained decisions', 'Offers and rejections need a written reason, kept in a tamper-evident log.'],
                  ].map(([term, detail]) => (
                    <div key={term} className="py-3.5 grid sm:grid-cols-[11rem_1fr] gap-1 sm:gap-4">
                      <dt className="font-semibold text-ink">{term}</dt>
                      <dd className="text-soft">{detail}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="lg:col-span-5 bg-[#111113] text-white border border-zinc-800 rounded-2xl p-7 sm:p-8 flex flex-col justify-between space-y-6 card-interactive">
                <div className="space-y-2.5">
                  <span className="text-xs font-semibold text-[#34D399] block">
                    Fair by design
                  </span>
                  <h3 className="font-display text-xl font-bold text-white">
                    Rules that hold even when people are in a hurry
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    These are not guidelines in a handbook. The server refuses the action when a rule is not met, for every role, every time.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-zinc-800 tabular-nums">
                  <div>
                    <span className="font-mono text-2xl font-bold text-[#34D399] block">
                      <AnimatedNumber value={100} suffix="%" />
                    </span>
                    <span className="text-xs text-zinc-400">
                      Identical question script
                    </span>
                  </div>
                  <div>
                    <span className="font-mono text-2xl font-bold text-amber-400 block">
                      <AnimatedNumber value={5} suffix=" Stages" />
                    </span>
                    <span className="text-xs text-zinc-400">Every move is logged</span>
                  </div>
                </div>
              </div>
            </section>
          </RevealSection>

          {/* Section 4: Interactive Open Roles with Slide-Over JD Preview */}
          <RevealSection delayMs={80}>
            <section id="tracks" className="space-y-6">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
                    Open Engineering Requisitions
                  </h2>
                  <p className="text-sm text-soft mt-1">
                    Transparent duties, skills and pay for every open role
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/careers')}
                  className="text-sm font-semibold text-brand hover:underline whitespace-nowrap"
                >
                  See all roles
                </button>
              </div>

              <div className="bg-surface border border-line rounded-2xl divide-y divide-line-soft overflow-hidden">
                {jobs.slice(0, 5).map((job, idx) => (
                  <div
                    key={job.id}
                    style={{ animationDelay: `${idx * 55}ms` }}
                    className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-hover transition-colors group animate-fade-slide-up"
                  >
                    <div className="min-w-0 space-y-0.5 transition-transform duration-200 group-hover:translate-x-1">
                      <h3 className="font-display text-sm font-bold text-ink group-hover:text-brand transition-colors">
                        {job.title}
                      </h3>
                      <p className="text-xs text-muted">
                        {job.department} · {job.requiredSkills.slice(0, 3).join(' · ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 sm:gap-6">
                      <span className="font-mono text-xs font-semibold text-brand tabular-nums">
                        {job.compensationRange}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/careers/${job.id}`)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-ink bg-canvas border border-line rounded-lg group-hover:border-mark group-hover:text-brand transition-colors whitespace-nowrap"
                      >
                        View Role
                        <ChevronRight
                          className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>
                ))}
                {data && jobs.length === 0 && (
                  <p className="px-6 py-8 text-sm text-muted">No roles are open right now. Please check back soon.</p>
                )}
              </div>
            </section>
          </RevealSection>
        </div>
      </main>

    </PublicLayout>
  );
}
