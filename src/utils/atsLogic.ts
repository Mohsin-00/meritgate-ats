import type {
  BarsQuestion,
  BiasAlert,
  InterviewScorecard,
  QuestionRating,
  Recommendation,
} from '../types/ats.ts';

export interface SkillMatchResult {
  score: number;
  matched: string[];
  missing: string[];
}

/** Splits a skill into comparable words: "HTML5" and "html", "REST APIs" and "rest api" are equal. */
function skillWords(skill: string): string[] {
  return skill
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .map((word) => word.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean)
    .map((word) => word.replace(/^(html|css)\d$/, '$1').replace(/^(node|react|vue|angular|express)\.?js$/, '$1').replace(/\.js$/, 'js'))
    .map((word) => (word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word));
}

const containsWords = (outer: string[], inner: string[]): boolean =>
  outer.some((_, start) => inner.every((word, i) => outer[start + i] === word));

/**
 * Compares whole words, so "Java" never counts as "JavaScript". A shorter candidate skill
 * still matches when it covers most of the requirement ("CI/CD" for "CI/CD Pipelines").
 */
export function skillsMatch(required: string, offered: string): boolean {
  const need = skillWords(required);
  const have = skillWords(offered);
  if (need.length === 0 || have.length === 0) return false;
  return containsWords(have, need) || (have.length > need.length / 2 && containsWords(need, have));
}

/** Whether running text mentions the skill as whole words. */
export function mentionsSkill(text: string, skill: string): boolean {
  const words = skillWords(skill);
  return words.length > 0 && containsWords(skillWords(text), words);
}

export function computeSkillMatch(
  requiredSkills: string[],
  candidateSkills: string[],
): SkillMatchResult {
  const cleanRequired = requiredSkills
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (cleanRequired.length === 0) {
    return { score: 0, matched: [], missing: [] };
  }

  const matched = cleanRequired.filter((req) => candidateSkills.some((skill) => skillsMatch(req, skill)));
  const missing = cleanRequired.filter((req) => !matched.includes(req));

  const score = Math.round((matched.length / cleanRequired.length) * 100);
  return { score, matched, missing };
}

export function sanitizeEducationForBlindView(text: string): string {
  return text
    .replace(/\b(19|20)\d{2}\b/g, '[Year Redacted]')
    .trim();
}

export function calculateBarsAverage(ratings: Pick<QuestionRating, 'score'>[]): number {
  if (ratings.length === 0) return 0;
  const total = ratings.reduce((acc, item) => acc + item.score, 0);
  return Math.round((total / ratings.length) * 100) / 100;
}

export function detectPanelBiasAlerts(scorecards: InterviewScorecard[]): BiasAlert[] {
  const alerts: BiasAlert[] = [];
  if (scorecards.length === 0) return alerts;

  for (const card of scorecards) {
    if (card.ratings.length >= 3) {
      const scores = card.ratings.map((r) => r.score);
      const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
      const variance =
        scores.reduce((acc, val) => acc + (val - mean) ** 2, 0) / scores.length;
      const allMid = scores.every((s) => s === 3);
      if (allMid || (mean >= 2.75 && mean <= 3.25 && variance <= 0.2)) {
        alerts.push({
          type: 'central_tendency',
          severity: 'warning',
          title: `Central Tendency Flag (${card.panelistName})`,
          detail: `${card.panelistName} rated all competencies near the middle (avg ${card.averageScore.toFixed(2)}, variance ${variance.toFixed(2)}). Review BARS 1/3/5 behavioral anchors to verify differentiation.`,
          hrmReference: 'Rating Calibration — Central Tendency Mitigation',
        });
      }
    }
  }

  if (scorecards.length >= 2) {
    const averages = scorecards.map((c) => c.averageScore);
    const maxAvg = Math.max(...averages);
    const minAvg = Math.min(...averages);
    const spread = Math.round((maxAvg - minAvg) * 100) / 100;

    if (spread >= 1.25) {
      alerts.push({
        type: 'panel_divergence',
        severity: 'critical',
        title: `Panel Rating Divergence (${spread.toFixed(2)} pt spread)`,
        detail: `Independent panel scores range from ${minAvg.toFixed(2)} to ${maxAvg.toFixed(2)}. Hold a calibration review to check for Halo/Horn Effect or Affinity Bias before unblinding.`,
        hrmReference: 'Diverse Panel Calibration — Inter-Rater Variance & Halo/Horn Control',
      });
    }
  }

  if (scorecards.length >= 3) {
    const panelMean =
      scorecards.reduce((acc, c) => acc + c.averageScore, 0) / scorecards.length;
    for (const card of scorecards) {
      const delta = card.averageScore - panelMean;
      if (Math.abs(delta) >= 1.1) {
        const direction = delta > 0 ? 'Leniency' : 'Severity';
        alerts.push({
          type: 'leniency_severity',
          severity: 'warning',
          title: `${direction} Calibration Outlier (${card.panelistName})`,
          detail: `${card.panelistName} scored ${card.averageScore.toFixed(2)} vs. panel mean ${panelMean.toFixed(2)} (${delta > 0 ? '+' : ''}${delta.toFixed(2)} pts).`,
          hrmReference: 'Rating Calibration — Leniency / Severity Outlier Check',
        });
      }
    }
  }

  return alerts;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateJobInput(input: {
  title: string;
  department: string;
  compensationRange: string;
  educationRequirement: string;
  dutiesText: string;
  skillsText: string;
  questions: BarsQuestion[];
}): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.title.trim().length < 3) {
    errors.title = 'Job title must be at least 3 characters.';
  }
  if (input.department.trim().length < 2) {
    errors.department = 'Department is required.';
  }
  if (input.compensationRange.trim().length < 3) {
    errors.compensationRange = 'Compensation range is required.';
  }
  if (input.educationRequirement.trim().length < 3) {
    errors.educationRequirement = 'Education requirement is required in the Job Specification.';
  }
  const duties = input.dutiesText
    .split('\n')
    .map((d) => d.trim())
    .filter(Boolean);
  if (duties.length < 2) {
    errors.dutiesText = 'Enter at least 2 Job Description (JD) duties (one per line).';
  }
  const skills = input.skillsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (skills.length < 2) {
    errors.skillsText = 'Enter at least 2 Job Specification (JS) skills separated by commas.';
  }
  if (input.questions.length < 2) {
    errors.questions = 'Include at least 2 standardized BARS interview questions.';
  } else {
    const incomplete = input.questions.some(
      (q) =>
        q.prompt.trim().length < 8 ||
        q.anchor1.trim().length < 5 ||
        q.anchor3.trim().length < 5 ||
        q.anchor5.trim().length < 5,
    );
    if (incomplete) {
      errors.questions =
        'Every structured question must include a prompt and BARS 1, 3, and 5 behavioral anchors.';
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateApplicationInput(input: {
  fullName: string;
  email: string;
  phone: string;
  university: string;
  graduationYear: string;
  educationSummary: string;
  yearsExperience: string;
  skillsText: string;
  workSummary: string;
}): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.fullName.trim().length < 2) {
    errors.fullName = 'Full name is required (isolated in PII vault).';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
  if (input.phone.trim().length < 7) {
    errors.phone = 'Enter a valid contact phone number.';
  }
  if (input.university.trim().length < 2) {
    errors.university = 'Institution name is required (hidden from blind screeners).';
  }
  if (!/^(19|20)\d{2}$/.test(input.graduationYear.trim())) {
    errors.graduationYear = 'Enter a 4-digit graduation year (hidden from blind screeners).';
  }
  if (input.educationSummary.trim().length < 4) {
    errors.educationSummary = 'Degree / qualification summary is required.';
  }
  const years = Number(input.yearsExperience);
  if (Number.isNaN(years) || years < 0 || years > 50) {
    errors.yearsExperience = 'Years of experience must be between 0 and 50.';
  }
  const skills = input.skillsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (skills.length < 1) {
    errors.skillsText = 'List at least 1 relevant job skill.';
  }
  if (input.workSummary.trim().length < 20) {
    errors.workSummary = 'Work & project evidence summary must be at least 20 characters.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateScorecardInput(input: {
  panelistName: string;
  ratings: QuestionRating[];
  recommendation: Recommendation | '';
}): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.panelistName.trim().length < 2) {
    errors.panelistName = 'Panelist name is required.';
  }
  if (input.ratings.length === 0) {
    errors.ratings = 'At least one competency rating is required.';
  } else {
    for (const r of input.ratings) {
      if (r.score < 1 || r.score > 5) {
        errors[`rating_${r.questionId}`] = 'Select a BARS score from 1 to 5.';
      }
      if (r.evidenceNote.trim().length < 8) {
        errors[`note_${r.questionId}`] =
          'Enter at least 8 characters of observed behavioral evidence (prevents gut-feeling bias).';
      }
    }
  }
  if (!input.recommendation) {
    errors.recommendation = 'Select an overall hiring recommendation.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}


