import { computeSkillMatch, mentionsSkill, type SkillMatchResult } from './atsLogic.ts';

export interface ResumeCheckItem {
  id: string;
  label: string;
  earned: number;
  points: number;
  advice: string;
}

export interface ResumeCheckResult {
  score: number;
  items: ResumeCheckItem[];
  match: SkillMatchResult | null;
  wordCount: number;
}

const ACTION_VERBS =
  /\b(achieved|automated|built|created|cut|delivered|designed|developed|drove|implemented|improved|increased|launched|led|managed|migrated|optimi[sz]ed|organi[sz]ed|reduced|resolved|shipped|tested|trained|wrote)\b/gi;
const BULLET = /^\s*(?:[-*•▪‣–]|\d+[.)])\s+/;

const heading = (names: string): RegExp => new RegExp(`^\\s*(?:${names})\\s*:?\\s*$|^\\s*(?:${names})\\s*:`, 'im');
const SECTIONS: [string, RegExp][] = [
  ['Experience', heading('(?:work|professional|employment)?\\s*(?:experience|history)|projects|internships?')],
  ['Education', heading('education|qualifications?|academic background')],
  ['Skills', heading('(?:technical|key|core)?\\s*skills|technologies')],
  ['Summary', heading('(?:professional\\s*)?(?:summary|profile|objective)|about me')],
];

/**
 * Scores how readable a resume is to screening software. It checks structure and evidence
 * only, and never judges the person.
 */
export function checkResume(text: string, requiredSkills: string[] = []): ResumeCheckResult {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  const words = text.split(/\s+/).filter(Boolean);
  const bullets = lines.filter((line) => BULLET.test(line)).length;
  const measured = lines.filter((line) =>
    /\d+(?:[.,]\d+)?\s*(?:%|percent|x\b|k\b|\+|users|customers|people|hours|days|minutes|seconds|ms\b|team|projects|clients)|(?:rs\.?|pkr|usd|\$|€|£)\s*\d/i.test(line),
  ).length;
  const verbs = new Set((text.match(ACTION_VERBS) ?? []).map((verb) => verb.toLowerCase())).size;
  const missingSections = SECTIONS.filter(([, pattern]) => !pattern.test(text)).map(([name]) => name);
  const hasEmail = /[\w.+%-]+@[\w-]+\.[\w.-]+/.test(text);
  const hasPhone = (text.match(/\+?\d[\d\s().-]{7,}\d/g) ?? []).some((match) => match.replace(/\D/g, '').length >= 9);
  const oddCharacters = (text.match(/[\uFFFD\uE000-\uF8FF]/g) ?? []).length;
  const match = requiredSkills.length
    ? computeSkillMatch(requiredSkills, requiredSkills.filter((skill) => mentionsSkill(text, skill)))
    : null;

  const share = (value: number, target: number): number => Math.min(1, value / target);
  const item = (id: string, label: string, points: number, fraction: number, advice: string): ResumeCheckItem => ({
    id, label, points, earned: Math.round(points * fraction), advice: fraction >= 1 ? '' : advice,
  });
  const lengthFit = words.length >= 250 && words.length <= 900 ? 1 : words.length < 250 ? share(words.length, 250) : share(900, words.length);

  const items = [
    ...(match
      ? [item('skills', 'Skills for this role', 40, match.score / 100, `Not found: ${match.missing.join(', ')}. Add only the ones you genuinely have.`)]
      : []),
    item('sections', 'Standard section headings', 20, (4 - missingSections.length) / 4, `Add a clear heading for: ${missingSections.join(', ')}.`),
    item('results', 'Measured results', 15, share(measured, 3), 'Give numbers for at least three achievements, such as time saved or users served.'),
    item('verbs', 'Action verbs', 10, share(verbs, 5), 'Start bullet points with verbs such as built, led, reduced or tested.'),
    item('contact', 'Contact details', 10, (Number(hasEmail) + Number(hasPhone)) / 2, `Add ${[!hasEmail && 'an email address', !hasPhone && 'a phone number'].filter(Boolean).join(' and ')}.`),
    item('bullets', 'Bullet points', 10, share(bullets, 5), 'Use short bullet points instead of paragraphs for your experience.'),
    item('length', 'Length', 10, lengthFit, words.length < 250 ? `At ${words.length} words this is short. Aim for 250 to 900.` : `At ${words.length} words this is long. Aim for under 900.`),
    item('format', 'Readable text', 5, oddCharacters === 0 ? 1 : 0, 'Some characters could not be read. Avoid icon fonts and export as a text PDF.'),
  ];
  const earned = items.reduce((sum, entry) => sum + entry.earned, 0);
  const possible = items.reduce((sum, entry) => sum + entry.points, 0);
  return { score: Math.round((earned / possible) * 100), items, match, wordCount: words.length };
}
