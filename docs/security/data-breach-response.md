# Data breach response plan

What the Elite Spaces team does if personal data may have leaked, been changed or been lost. Keep this short
list where everyone on the team can find it. **When in doubt, treat it as a breach and start at step 1.**

## What counts as a breach

Any time personal data of our users (customers, space owners, talent, staff) is seen, copied, changed or deleted
by someone who should not, or is lost. Examples:

- Someone outside the team gets into the server, database, file storage, GitHub, AWS, MSG91 or Razorpay.
- A staff account is used by someone else (lost phone, SIM swap, shared login).
- A file with personal data (CSV export, ID document, screenshot) is sent to the wrong person or posted publicly.
- A bug shows one user's data to another user.
- A laptop or phone with access to admin screens is lost or stolen.

## Who does what

| Role | Who | Job |
|---|---|---|
| Incident lead | Founder (owner of the business) | Decides, informs the Board and users, talks to the press |
| Technical lead | Developer | Stops the leak, finds the cause, keeps evidence, fixes |
| Support lead | Customer care team | Answers users, uses the prepared messages below |

Write each person's **name and mobile number** here before launch, and keep a copy offline.

## Steps

### 1. First hour: stop it

- [ ] Write down **what happened, when it was noticed and by whom** (time in IST). Keep writing a timeline.
- [ ] **Stop the leak:** remove the staff member's access (Admin → Role management → Remove), turn off the exposed
      key (AWS, MSG91, Razorpay, GitHub), change passwords, or take the affected screen/feature offline.
- [ ] If server keys may be known: create new `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in the server `.env` and
      reload the API. This signs everyone out at once.
- [ ] **Keep evidence:** do not delete logs. Save `pm2 logs`, Nginx logs, and the Admin → Audit log export (CSV)
      for the time around the incident. Take a Lightsail snapshot of the server before changing it further.

### 2. Within 6 hours: report cyber incidents to CERT-In

- [ ] If it was an attack or unauthorised access (hacking, account takeover, data theft), report to **CERT-In**
      (incident@cert-in.org.in, cert-in.org.in) within **6 hours** of noticing it, as Indian rules require.

### 3. Without delay, and full details within 72 hours: tell the Data Protection Board and the users

Under India's **DPDP Act and Rules**, when personal data is breached we must:

- [ ] Inform the **Data Protection Board of India** without delay, and send the full report (what happened, what
      data, how many people, what we did, how we will stop it happening again) **within 72 hours**.
- [ ] Inform **each affected user** without delay, in plain words: what happened, what data, what it could mean
      for them, what we did, what they should do, and how to contact us (see the message below).

Ask a lawyer to confirm the current deadlines and forms before launch: the rules can change.

### 4. Fix and learn (within 2 weeks)

- [ ] Fix the cause, and add a test to `apps/api/tests/security.test.ts` so it cannot come back.
- [ ] Check who else could have been affected (Audit log: `property_doc_view`, `talent_media_view`, exports).
- [ ] Write a short summary: cause, impact, what changed. Review this plan if a step did not work.

## What data we hold (to judge the impact quickly)

| Data | Where | How sensitive |
|---|---|---|
| Phone, name, email | MySQL `users` | Personal |
| Bookings, payments (amounts, Razorpay ids; no card numbers) | MySQL | Personal / financial |
| Owner ID and property documents, walkthrough videos | Private Object Storage bucket (`verification/…`) | **Highly sensitive** |
| Talent ID, selfie, audition videos | Private bucket (`talent/…`) | **Highly sensitive** |
| ID details as data | MySQL: ID **type and last 4 digits only** | Limited |
| Support chats, safety reports | MySQL | Sensitive |
| Owner bank details | Kept offline during the pilot (not in the app) | Highly sensitive (offline) |

Card and UPI details never reach our servers (Razorpay handles them).

## Message to affected users (edit before sending)

> **Important: about your Elite Spaces account**
>
> On [date] we found that [what happened, in one sentence]. The information involved was [e.g. your name and phone
> number]. [Your payment details were not affected; we never store card or UPI details.]
>
> We have [what we did, e.g. closed the access and signed everyone out]. To stay safe: [e.g. be careful with calls
> or messages asking for an OTP; we never ask for your OTP].
>
> We are sorry. If you have questions, reply in Help & support in the app or write to [email].
> — Elite Spaces team

## Prevention checklist (review every month)

- [ ] 2-step login on AWS, GitHub, MSG91, Razorpay and team email.
- [ ] Lightsail database **public mode off**; only the server can reach it.
- [ ] Staff have only the roles they need; leavers removed the same day (Admin → Role management).
- [ ] Skim the Audit log for unusual document views or exports.
- [ ] `npm audit` and dependency updates; the test run (including security tests) passes.
- [ ] Backups exist and a restore was tested in the last 3 months.
