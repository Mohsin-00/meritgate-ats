import { AlertCircle, BookOpen, Lock, Users } from 'lucide-react';

export function Methodology() {
  return (
    <div className="space-y-10">
      {/* Clean Selection Methodology Header */}
      <section className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-brand">
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            <span>Selection Methodology &amp; Governance</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-ink mt-1">
            Structured Hiring vs. Manual Screening
          </h2>
        </div>
        <span className="text-xs text-muted">
          Blind PII isolation · Standardized BARS · Human sign-off
        </span>
      </section>

      {/* Spacious Before-and-After Table */}
      <section className="bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-5">
        <div>
          <h3 className="font-display text-lg font-bold text-ink">
            Traditional Manual Hiring vs. MeritGate ATS (Before &amp; After)
          </h3>
          <p className="text-sm text-muted mt-1">
            Direct comparison of process bottlenecks and the bias safeguards enforcing fairness.
          </p>
        </div>

        <div className="overflow-x-auto border border-line rounded-xl">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#111113] text-white text-xs font-semibold">
                <th className="py-3.5 px-5">Selection Stage</th>
                <th className="py-3.5 px-5">Traditional Manual Process</th>
                <th className="py-3.5 px-5">MeritGate ATS</th>
                <th className="py-3.5 px-5">Bias Mitigated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft text-soft">
              <tr className="hover:bg-hover transition-colors animate-fade-slide-up" style={{ animationDelay: '0ms' }}>
                <td className="py-4 px-5 font-semibold text-ink whitespace-nowrap">
                  01. Job Intake
                </td>
                <td className="py-4 px-5 leading-relaxed">
                  Informal email request with vague traits; interviewers improvise criteria.
                </td>
                <td className="py-4 px-5 text-ink leading-relaxed">
                  Duties, required skills and interview questions are written down before a role opens.
                </td>
                <td className="py-4 px-5 text-xs font-semibold text-brand">
                  Lack of Job Knowledge
                </td>
              </tr>
              <tr className="hover:bg-hover transition-colors animate-fade-slide-up" style={{ animationDelay: '55ms' }}>
                <td className="py-4 px-5 font-semibold text-ink whitespace-nowrap">
                  02. CV Screening
                </td>
                <td className="py-4 px-5 leading-relaxed">
                  HR reads PDFs exposing names, photos, graduation years, and university brands.
                </td>
                <td className="py-4 px-5 text-ink leading-relaxed">
                  Automated PII redaction isolates identifiers; screeners evaluate{' '}
                  <span className="font-mono text-xs bg-sunken px-1.5 py-0.5 rounded">CAND-XXXX</span>{' '}
                  by how well their skills match the role.
                </td>
                <td className="py-4 px-5 text-xs font-semibold text-brand">
                  Affinity Bias &amp; Snap Judgment
                </td>
              </tr>
              <tr className="hover:bg-hover transition-colors animate-fade-slide-up" style={{ animationDelay: '110ms' }}>
                <td className="py-4 px-5 font-semibold text-ink whitespace-nowrap">
                  03. Interview Script
                </td>
                <td className="py-4 px-5 leading-relaxed">
                  Unstructured conversation where candidates receive different questions.
                </td>
                <td className="py-4 px-5 text-ink leading-relaxed">
                  Identical Job Knowledge, Behavioral, Situational, and Willingness prompts in fixed order.
                </td>
                <td className="py-4 px-5 text-xs font-semibold text-brand">
                  Variable Questioning
                </td>
              </tr>
              <tr className="hover:bg-hover transition-colors animate-fade-slide-up" style={{ animationDelay: '165ms' }}>
                <td className="py-4 px-5 font-semibold text-ink whitespace-nowrap">
                  04. Candidate Scoring
                </td>
                <td className="py-4 px-5 leading-relaxed">
                  Scorecards completed hours later from memory on ambiguous scales.
                </td>
                <td className="py-4 px-5 text-ink leading-relaxed">
                  Real-time BARS 1–3–5 scoring with mandatory behavioral evidence notes.
                </td>
                <td className="py-4 px-5 text-xs font-semibold text-brand">
                  Halo / Horn Effect &amp; Recency
                </td>
              </tr>
              <tr className="hover:bg-hover transition-colors animate-fade-slide-up" style={{ animationDelay: '220ms' }}>
                <td className="py-4 px-5 font-semibold text-ink whitespace-nowrap">
                  05. Panel Calibration
                </td>
                <td className="py-4 px-5 leading-relaxed">
                  Junior panelists defer to senior impressions during open meetings.
                </td>
                <td className="py-4 px-5 text-ink leading-relaxed">
                  Private ratings sealed prior to debrief; charts highlight divergence &amp; central tendency.
                </td>
                <td className="py-4 px-5 text-xs font-semibold text-brand">
                  Central Tendency &amp; Leniency
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Three Clean Ethical Governance Pillars */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div
          className="bg-surface border border-line rounded-2xl p-6 space-y-2.5 card-interactive animate-fade-slide-up"
          style={{ animationDelay: '0ms' }}
        >
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Lock className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
            <span>01. PII Isolation</span>
          </div>
          <p className="text-xs sm:text-sm text-soft leading-relaxed">
            Full name, email, phone, and university stay in a locked vault; panelists only view
            blinded work evidence and skill overlap.
          </p>
        </div>

        <div
          className="bg-surface border border-line rounded-2xl p-6 space-y-2.5 card-interactive animate-fade-slide-up"
          style={{ animationDelay: '70ms' }}
        >
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <AlertCircle className="w-4 h-4 text-warn shrink-0" aria-hidden="true" />
            <span>02. Advisory Scores</span>
          </div>
          <p className="text-xs sm:text-sm text-soft leading-relaxed">
            Skill-match percentages only flag keyword overlap so transferable experience is never
            auto-rejected by software.
          </p>
        </div>

        <div
          className="bg-surface border border-line rounded-2xl p-6 space-y-2.5 card-interactive animate-fade-slide-up"
          style={{ animationDelay: '140ms' }}
        >
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Users className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
            <span>03. Human Authority</span>
          </div>
          <p className="text-xs sm:text-sm text-soft leading-relaxed">
            Only the authenticated HR Lead may finalize Hire or Decline decisions with a
            mandatory written justification.
          </p>
        </div>
      </section>
    </div>
  );
}
