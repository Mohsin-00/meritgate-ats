# MeritGate ATS

An applicant tracking system for fair, structured hiring. Candidates are reviewed under an anonymous ID, every
candidate gets the same interview questions, and each decision leaves a written, audited reason.

One sign-in page serves HR admins, interview panelists and candidates. All data lives in one SQLite database.

## Run it

Needs Node.js 24 or newer.

```bash
npm install
npm run dev      # http://localhost:3000
```

Open the sign-in page. The first time, it asks you to create the first HR account, or to load demo data instead. With
demo data you are signed in as HR straight away; the other demo emails and their password are in `server/seed.ts`.

Everyone uses the same form. The app reads the role from the account and opens the right workspace.

### Who can sign in, and how

| Role | How they get an account |
| --- | --- |
| First HR admin | Created on the sign-in page the first time the app runs |
| Candidates | They choose **Register** on the sign-in page |
| Staff | They choose **Register** too and tick "I work at …". HR approves and picks the role. HR can also send an invitation |

HR can also move a registered person to staff under **Team and access**, as long as they have never applied for a role.
Locked out of the only HR account? Run `npm run reset-password` on the server.

`npm run check` runs the type check, all tests and a production build.

## Features

**Hiring (HR)**

1. Dashboard with a to-do list and recent activity
2. Candidate table with search, filters and sorting
3. Drag-and-drop pipeline board
4. Bulk stage moves
5. Shortlist and tags
6. Side-by-side comparison
7. Internal notes
8. Messages with candidates, with reusable templates
9. Full stage timeline
10. CV intake with automatic form filling
11. OCR for scanned CVs, in the browser
12. Job editor with duplicate, publish and close
13. Openings and closing dates
14. Interview scheduling with overlap checks and reminders
15. Month calendar and calendar (.ics) files
16. Offers with expiry, accept, decline and withdraw
17. Onboarding checklist after a hire
18. Analytics: funnel, time in stage, sources, rater calibration
19. Missing-skill report for open roles
20. CSV export and printable dossiers
21. Global search (Ctrl K) and keyboard shortcuts (press ?)

**Fairness**

22. Identity hidden until panel scoring is complete
23. Names, contacts and schools removed from CV text
24. Fixed interview script that locks after the first score
25. Anchored 1 to 5 scoring with required evidence
26. Panel scores sealed until you submit your own
27. Bias alerts for lenient, flat or divergent scoring
28. Written reason required for decisions
29. Anonymous candidate experience survey

**Candidates**

30. Public job board with similar roles
31. Saved jobs
32. Job alerts for matching new roles
33. Resume checker
34. Reuse of an earlier application
35. Application tracking with feedback
36. Confirm an interview or ask for another time
37. Online offer response
38. Withdraw, download data and delete account

**Accounts and administration**

39. First HR account created in the browser
40. Staff access requests with HR approval
41. Staff invitations and reset links
42. Role and access management
43. Two-factor sign-in with recovery codes
44. Alerts for sign-ins from a new browser
45. Device list with remote sign-out
46. Announcements for everyone, staff or candidates
47. Tamper-evident audit log
48. Data retention and erasure
49. Database backup
50. Notifications, dark mode and mobile layout

## Security

- Passwords are hashed with scrypt; sessions are random tokens stored hashed, in HttpOnly cookies.
- Sign-in is rate limited and does not reveal which emails exist.
- The first HR account can be created only while none exists. A server that others can reach also asks for a one-time code
  printed in its log. Staff accounts always need HR approval.
- Candidate identities are encrypted with AES-256-GCM. Each reveal needs a reason and is logged.
- The server checks every permission, validates every input and uses parameterised SQL.
- State-changing requests are protected against CSRF; production sends a strict Content Security Policy.

## Deploy

Use a Node host with a **persistent disk**. GitHub Pages cannot run this app because it has a server and a database.

1. Set the variables in [.env.example](.env.example). `MERITGATE_KEY` is required; keep a copy somewhere safe.
2. Build with `npm ci && npm run build`, then start with `npm start`.
3. Serve it over HTTPS.
4. Open the sign-in page and create the first HR account with the setup code from the server log.

## Known limits

- The app does not send email. HR shares invitation and reset links by hand, and email addresses are not verified.
- Automatic redaction can miss unusual CV formats, so candidates should check the preview before they submit.
- SQLite suits one server. Running several copies would need a different database.

## License

[MIT](LICENSE)
